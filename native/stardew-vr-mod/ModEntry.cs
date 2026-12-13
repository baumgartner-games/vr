using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Xna.Framework;
using System.Text.Json;
using StardewModdingAPI;
using StardewModdingAPI.Events;
using StardewValley;
using StardewValley.Menus;

namespace StardewVrMod;

/// <summary>Die Einstellungen in <c>Mods/StardewVrMod/config.json</c>.</summary>
public sealed class ModConfig
{
    /// <summary>Port des Servers. Die VR-Seite fragt ihn über den Vite-Proxy <c>/sdv</c> oder direkt.</summary>
    public int Port { get; set; } = 8615;

    /// <summary>Nur auf <c>localhost</c> lauschen (USB-Kabel + <c>adb reverse</c>). Aus = im ganzen WLAN.</summary>
    public bool NurLokal { get; set; } = true;

    /// <summary>So oft je Sekunde gehen Figuren und Spielerposition hinaus.</summary>
    public int FigurenJeSekunde { get; set; } = 20;
}

/// <summary>Was die VR-Seite gerade drückt (die letzte Eingabe-Nachricht).</summary>
internal sealed class Eingabe
{
    public float X, Y;
    public bool Werkzeug, Aktion, Menue, Links, Rechts;
    public DateTime Zeit;
}

/// <summary>
/// **Stardew VR Diorama** — der Mod, der das laufende Spiel als Diorama an die
/// VR-Seite <c>stardew.html</c> des Repositorys gibt.
///
/// Drei Dinge gehen hinaus, jedes so oft, wie es sich ändert:
/// <list type="bullet">
/// <item><b>Der Boden</b> — die Karte von oben als ein Bild (Kachel-Ebenen,
/// Wasser, Wege, bestellte Erde). Neu, wenn sich am Boden etwas ändert.</item>
/// <item><b>Die Aufsteller</b> — Bäume, Gebäude, Steine, Pflanzen, Möbel als
/// Zellen eines Atlas, mit ihrem Fußpunkt. Neu, wenn sich eines ändert.</item>
/// <item><b>Die Figuren</b> — Spieler, Leute, Tiere, jedes Bild ein kleiner
/// Atlas samt Position (WebSocket, Binär).</item>
/// </list>
/// Herein kommt der Controller: Stick als WASD, Knöpfe als C, X, E — so, als
/// hätte jemand die Tastatur gedrückt (SMAPIs eigener Weg, Tasten zu setzen).
/// </summary>
public sealed class ModEntry : Mod
{
    private ModConfig config;
    private Server server;
    private Abbild abbild;
    private readonly ConcurrentQueue<Action> aufgaben = new();
    private volatile Eingabe eingabe = new();
    private Eingabe vorher = new();

    private int kartenVersion;
    private string ort = "";
    private int bodenSig, aufstellerSig;
    private bool bodenBusy, aufstellerBusy, figurenBusy;
    private string bodenUrl = "", atlasUrl = "";
    private int bodenW, bodenH, bodenPx, atlasH;
    private string aufstellerJson = "[]";
    private int tick;
    /// <summary>Was der Spielfaden je Stufe zuletzt gebraucht hat (ms, inklusive Auslesen der Grafikkarte).</summary>
    private double msBoden, msAtlas, msFiguren;
    private int anzahlAufsteller;

    public override void Entry(IModHelper helper)
    {
        this.config = helper.ReadConfig<ModConfig>();
        this.abbild = new Abbild(this.Monitor);
        this.server = new Server(this.config.Port, this.config.NurLokal, this.Monitor)
        {
            OnMessage = this.Empfange,
            OnCommand = this.Befehl,
        };
        try
        {
            this.server.Start();
            this.Monitor.Log($"Diorama-Server läuft auf Port {this.config.Port} ({(this.config.NurLokal ? "nur localhost" : "ganzes Netz")}).", LogLevel.Info);
        }
        catch (Exception ex)
        {
            this.Monitor.Log($"Server startet nicht: {ex.Message}", LogLevel.Error);
        }
        this.PublishKarte();
        helper.Events.GameLoop.UpdateTicking += this.OnUpdateTicking;
        helper.Events.GameLoop.UpdateTicked += this.OnUpdateTicked;
        helper.Events.GameLoop.ReturnedToTitle += (_, _) => { this.ort = ""; this.PublishKarte(); };
    }

    // --- Herein ------------------------------------------------------------

    private void Empfange(string text)
    {
        try
        {
            using var doc = JsonDocument.Parse(text);
            var msg = doc.RootElement;
            if (!msg.TryGetProperty("t", out var t) || t.GetString() != "eingabe") return;
            float Num(string key) => msg.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetSingle() : 0f;
            bool Flag(string key) => msg.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.True;
            this.eingabe = new Eingabe
            {
                X = Num("x"),
                Y = Num("y"),
                Werkzeug = Flag("werkzeug"),
                Aktion = Flag("aktion"),
                Menue = Flag("menue"),
                Links = Flag("links"),
                Rechts = Flag("rechts"),
                Zeit = DateTime.UtcNow,
            };
        }
        catch (Exception ex)
        {
            this.Monitor.Log($"Eingabe unlesbar: {ex.Message}", LogLevel.Trace);
        }
    }

    /// <summary>
    /// <c>POST /befehl/neues-spiel</c> legt vom Titelbild aus einen **neuen**
    /// Spielstand an (Standardfarm, ohne Vorspann) — zum Testen, damit kein
    /// vorhandener Spielstand angefasst wird.
    /// </summary>
    private string Befehl(string name)
    {
        if (name.StartsWith("neues-spiel"))
        {
            this.aufgaben.Enqueue(() =>
            {
                if (Game1.activeClickableMenu is not TitleMenu title)
                {
                    this.Monitor.Log("Neues Spiel geht nur vom Titelbild aus.", LogLevel.Warn);
                    return;
                }
                Game1.resetPlayer();
                Game1.player.Name = "Diorama";
                Game1.player.displayName = "Diorama";
                Game1.player.farmName.Value = "VR";
                Game1.player.favoriteThing.Value = "Dioramen";
                Game1.player.isCustomized.Value = true;
                Game1.player.ConvertClothingOverrideToClothesItems();
                Game1.whichFarm = 0;
                title.createdNewCharacter(skipIntro: true);
                this.Monitor.Log("Neuer Spielstand „Diorama“ angelegt.", LogLevel.Info);
            });
            return "ok";
        }
        if (name.StartsWith("laden"))
        {
            // Nur die eigenen Test-Spielstände (Farm „VR“): die echten des Besitzers bleiben unberührt.
            string slot = System.Web.HttpUtility.ParseQueryString(name.Substring(name.IndexOf('?') + 1))["name"] ?? "";
            if (!slot.StartsWith("VR_")) return "nur Test-Spielstände (VR_…)";
            this.aufgaben.Enqueue(() =>
            {
                if (Game1.activeClickableMenu is not TitleMenu) return;
                SaveGame.Load(slot);
                Game1.exitActiveMenu();
                this.Monitor.Log($"Test-Spielstand {slot} geladen.", LogLevel.Info);
            });
            return "ok";
        }
        return "unbekannt: " + name;
    }

    private void OnUpdateTicking(object sender, UpdateTickingEventArgs e)
    {
        while (this.aufgaben.TryDequeue(out var aufgabe))
        {
            try { aufgabe(); }
            catch (Exception ex) { this.Monitor.Log($"Aufgabe: {ex}", LogLevel.Error); }
        }

        // Die Brille hat den Fokus, nicht das Spielfenster: ohne das hielte das Spiel an.
        if (Game1.options != null && Game1.options.pauseWhenOutOfFocus)
            Game1.options.pauseWhenOutOfFocus = false;

        var now = this.eingabe;
        if ((DateTime.UtcNow - now.Zeit).TotalMilliseconds > 500) now = new Eingabe(); // Seite weg: alles los
        this.simulator.Jetzt = now;
        // Escape im Spielfenster nimmt den Simulator heraus — dann eben wieder hinein.
        if (Context.IsWorldReady && SimulatorFeld?.GetValue(null) != this.simulator)
            SimulatorFeld?.SetValue(null, this.simulator);

        // Menüs laufen ohne Fokus nicht über die Tastatur: direkt auf- und zumachen.
        if (Context.IsWorldReady && now.Menue && !this.vorher.Menue)
        {
            if (Game1.activeClickableMenu != null)
            {
                if (Game1.activeClickableMenu.readyToClose()) Game1.activeClickableMenu.exitThisMenu();
            }
            else if (Context.IsPlayerFree)
                Game1.activeClickableMenu = new GameMenu();
        }
        // Ein Gespräch weiterklicken: Aktion oder Werkzeug.
        if (Game1.activeClickableMenu is DialogueBox box && ((now.Aktion && !this.vorher.Aktion) || (now.Werkzeug && !this.vorher.Werkzeug)))
            box.receiveLeftClick(Game1.getOldMouseX(), Game1.getOldMouseY());
        if (Context.IsPlayerFree)
        {
            if (now.Links && !this.vorher.Links) Game1.player.CurrentToolIndex = (Game1.player.CurrentToolIndex + 11) % 12;
            if (now.Rechts && !this.vorher.Rechts) Game1.player.CurrentToolIndex = (Game1.player.CurrentToolIndex + 1) % 12;
        }
        this.vorher = now;
    }

    /// <summary>
    /// <c>Game1.inputSimulator</c> — der Eingang, den das Spiel selbst für
    /// nachgemachte Eingaben hat. Er wirkt **auch ohne Fokus** (das Fenster am
    /// Mac hat ihn nicht, die Brille schon); Tasten über SMAPI zu setzen
    /// ginge dagegen ins Leere, weil das Spiel ohne Fokus die Steuerung gar
    /// nicht erst liest.
    /// </summary>
    private static readonly FieldInfo SimulatorFeld = typeof(Game1).GetField("inputSimulator", BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public);
    private readonly Simulator simulator = new();

    // --- Hinaus ------------------------------------------------------------

    private void OnUpdateTicked(object sender, UpdateTickedEventArgs e)
    {
        this.tick++;
        if (this.server.ClientCount == 0) return;
        if (!Context.IsWorldReady || Game1.currentLocation == null)
        {
            if (this.tick % 30 == 0) this.server.BroadcastText(this.StatusJson(null));
            return;
        }
        var loc = Game1.currentLocation;
        if (loc.NameOrUniqueName != this.ort)
        {
            this.ort = loc.NameOrUniqueName;
            this.bodenSig = this.aufstellerSig = 0;
        }

        if (this.tick % 30 == 0 && !this.bodenBusy)
        {
            int sig = Abbild.BodenSignatur(loc);
            if (sig != this.bodenSig)
            {
                this.bodenSig = sig;
                var uhr = System.Diagnostics.Stopwatch.StartNew();
                var (rgba, w, h, px) = this.abbild.RenderBoden(loc);
                this.msBoden = uhr.Elapsed.TotalMilliseconds;
                this.bodenBusy = true;
                string name = this.ort;
                Task.Run(() =>
                {
                    var png = Png.Encode(rgba, w, h);
                    lock (this.server)
                    {
                        int v = ++this.kartenVersion;
                        this.bodenUrl = $"/bild/boden-{v}.png";
                        this.server.Publish(this.bodenUrl, png, "image/png");
                        (this.bodenW, this.bodenH, this.bodenPx) = (w, h, px);
                        this.PublishKarte();
                    }
                    this.bodenBusy = false;
                });
            }
        }

        if (this.tick % 10 == 5 && !this.aufstellerBusy)
        {
            var list = Abbild.Sammle(loc);
            int sig = Abbild.Signatur(list);
            if (sig != this.aufstellerSig)
            {
                this.aufstellerSig = sig;
                var (plaetze, hoehe) = Abbild.Packe(list);
                var uhr = System.Diagnostics.Stopwatch.StartNew();
                var rgba = this.abbild.RenderAtlas(plaetze, hoehe);
                this.msAtlas = uhr.Elapsed.TotalMilliseconds;
                this.anzahlAufsteller = plaetze.Count;
                var json = AufstellerJson(plaetze);
                this.aufstellerBusy = true;
                Task.Run(() =>
                {
                    var png = Png.Encode(rgba, Abbild.AtlasBreite, hoehe);
                    lock (this.server)
                    {
                        int v = ++this.kartenVersion;
                        this.atlasUrl = $"/bild/aufsteller-{v}.png";
                        this.server.Publish(this.atlasUrl, png, "image/png");
                        this.atlasH = hoehe;
                        this.aufstellerJson = json;
                        this.PublishKarte();
                    }
                    this.aufstellerBusy = false;
                });
            }
        }

        int every = Math.Max(1, 60 / Math.Max(1, this.config.FigurenJeSekunde));
        if (this.tick % every == 0 && !this.figurenBusy)
        {
            var figuren = Abbild.Figuren(loc);
            var uhr = System.Diagnostics.Stopwatch.StartNew();
            var rgba = this.abbild.RenderFiguren(figuren);
            this.msFiguren = this.msFiguren * 0.9 + uhr.Elapsed.TotalMilliseconds * 0.1;
            var head = Encoding.UTF8.GetBytes(this.StatusJson(figuren));
            this.figurenBusy = true;
            Task.Run(() =>
            {
                var png = Png.Encode(rgba, Abbild.FigurW * Abbild.FigurSpalten, Abbild.FigurH * Abbild.FigurZeilen);
                // [1][Länge des Kopfes, 4 Byte][Kopf JSON][PNG]
                var msg = new byte[5 + head.Length + png.Length];
                msg[0] = 1;
                BitConverter.GetBytes(head.Length).CopyTo(msg, 1);
                head.CopyTo(msg, 5);
                png.CopyTo(msg, 5 + head.Length);
                this.server.Broadcast(msg, binary: true);
                this.figurenBusy = false;
            });
        }
    }

    private static string F(float v) => v.ToString("0.###", CultureInfo.InvariantCulture);

    private static string AufstellerJson(List<Platz> plaetze)
    {
        var sb = new StringBuilder("[");
        foreach (var p in plaetze)
        {
            var a = p.Stueck;
            if (sb.Length > 1) sb.Append(',');
            // Fußpunkt in Kacheln, Zelle im Atlas, Fußpunkt in der Zelle (Pixel), wahlweise die Tiefe in Kacheln.
            sb.Append('[')
                .Append(F(a.Anchor.X / 64f)).Append(',').Append(F(a.Anchor.Y / 64f)).Append(',')
                .Append(p.U).Append(',').Append(p.V).Append(',').Append(p.W).Append(',').Append(p.H).Append(',')
                .Append(F((a.Anchor.X - a.Bounds.X) / 4f)).Append(',').Append(F((a.Anchor.Y - a.Bounds.Y) / 4f));
            if (a.Tiefe is float tiefe) sb.Append(',').Append(F(tiefe / 64f));
            sb.Append(']');
        }
        return sb.Append(']').ToString();
    }

    private void PublishKarte()
    {
        var loc = Game1.currentLocation;
        var karte = new
        {
            v = this.kartenVersion,
            ort = this.ort,
            breite = loc?.Map.Layers[0].LayerWidth ?? 0,
            hoehe = loc?.Map.Layers[0].LayerHeight ?? 0,
            draussen = loc?.IsOutdoors ?? true,
            boden = new { url = this.bodenUrl, w = this.bodenW, h = this.bodenH, pxProKachel = this.bodenPx },
            atlas = new { url = this.atlasUrl, w = Abbild.AtlasBreite, h = this.atlasH },
        };
        string json = JsonSerializer.Serialize(karte);
        json = json.Substring(0, json.Length - 1) + ",\"aufsteller\":" + this.aufstellerJson + "}";
        this.server.Publish("/karte.json", Encoding.UTF8.GetBytes(json), "application/json");
    }

    private string StatusJson(List<(Character Wer, Vector2 Fuss)> figuren)
    {
        if (figuren == null)
            return JsonSerializer.Serialize(new { t = "titel", menue = Game1.activeClickableMenu?.GetType().Name });
        var player = Game1.player;
        var list = figuren.Select((f, i) => new
        {
            x = MathF.Round(f.Fuss.X / 64f, 3),
            y = MathF.Round(f.Fuss.Y / 64f, 3),
            z = i,
            ich = f.Wer == player,
            name = f.Wer.Name,
        });
        return JsonSerializer.Serialize(new
        {
            t = "zustand",
            kv = this.kartenVersion,
            ort = this.ort,
            zeit = Game1.timeOfDay,
            tag = Game1.dayOfMonth,
            saison = Game1.currentSeason,
            richtung = player.FacingDirection,
            werkzeug = player.CurrentItem?.DisplayName,
            ms = new { boden = Math.Round(this.msBoden, 1), atlas = Math.Round(this.msAtlas, 1), figuren = Math.Round(this.msFiguren, 2), aufsteller = this.anzahlAufsteller },
            menue = Game1.activeClickableMenu?.GetType().Name,
            zelle = new { w = Abbild.FigurW, h = Abbild.FigurH, ax = Abbild.FigurAx, ay = Abbild.FigurAy, spalten = Abbild.FigurSpalten },
            figuren = list,
        });
    }
}

/// <summary>Der Controller der Brille als <see cref="StardewValley.Util.IInputSimulator"/>.</summary>
internal sealed class Simulator : StardewValley.Util.IInputSimulator
{
    public Eingabe Jetzt = new();
    private Eingabe vorher = new();
    private bool hoch, rechts, links, runter;

    public void SimulateInput(ref bool actionButtonPressed, ref bool switchToolButtonPressed, ref bool useToolButtonPressed, ref bool useToolButtonReleased, ref bool addItemToInventoryButtonPressed, ref bool cancelButtonPressed, ref bool moveUpPressed, ref bool moveRightPressed, ref bool moveLeftPressed, ref bool moveDownPressed, ref bool moveUpReleased, ref bool moveRightReleased, ref bool moveLeftReleased, ref bool moveDownReleased, ref bool moveUpHeld, ref bool moveRightHeld, ref bool moveLeftHeld, ref bool moveDownHeld)
    {
        var now = this.Jetzt;
        // Laufen: der Stick in Kartenrichtung (x Osten, y Süden), auf acht Richtungen gerundet.
        bool h = false, r = false, l = false, d = false;
        if (MathF.Sqrt(now.X * now.X + now.Y * now.Y) > 0.3f)
        {
            int dir = (int)MathF.Round(MathF.Atan2(now.Y, now.X) / (MathF.PI / 4));
            dir = ((dir % 8) + 8) % 8; // 0 Osten, 2 Süden, 4 Westen, 6 Norden
            r = dir is 7 or 0 or 1;
            d = dir is 1 or 2 or 3;
            l = dir is 3 or 4 or 5;
            h = dir is 5 or 6 or 7;
        }
        Kante(h, ref this.hoch, ref moveUpPressed, ref moveUpReleased, ref moveUpHeld);
        Kante(r, ref this.rechts, ref moveRightPressed, ref moveRightReleased, ref moveRightHeld);
        Kante(l, ref this.links, ref moveLeftPressed, ref moveLeftReleased, ref moveLeftHeld);
        Kante(d, ref this.runter, ref moveDownPressed, ref moveDownReleased, ref moveDownHeld);
        if (now.Aktion && !this.vorher.Aktion) actionButtonPressed = true;
        if (now.Werkzeug && !this.vorher.Werkzeug) useToolButtonPressed = true;
        if (!now.Werkzeug && this.vorher.Werkzeug) useToolButtonReleased = true;
        this.vorher = now;
    }

    private static void Kante(bool jetzt, ref bool war, ref bool pressed, ref bool released, ref bool held)
    {
        if (jetzt && !war) pressed = true;
        if (!jetzt && war) released = true;
        if (jetzt) held = true;
        war = jetzt;
    }
}
