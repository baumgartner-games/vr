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

    /// <summary>Wie viele Ringe Nachbarorte (über die Warps am Kartenrand) mitgezeigt werden. 0 = nur der eigene Ort.</summary>
    public int NachbarRinge { get; set; } = 3;

    /// <summary>Nachbarorte mit halber Auflösung (8 statt 16 Pixel je Kachel) — ein Viertel des Texturspeichers.</summary>
    public bool NachbarnHalb { get; set; } = true;

    /// <summary>So oft je Sekunde gehen die Figuren der Nachbarorte hinaus.</summary>
    public int FernFigurenJeSekunde { get; set; } = 5;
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
/// Drei Dinge gehen hinaus, jedes so oft, wie es sich ändert — für den Ort
/// der Figur und für die Außenorte rings um ihn (<see cref="Nachbarschaft"/>):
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
    private bool figurenBusy, fernBusy;
    private int tick;
    /// <summary>Alle Orte, die gerade gezeigt werden: der eigene zuerst, dann die Nachbarn.</summary>
    private List<OrtBild> orte = new();
    private readonly Dictionary<string, OrtBild> bilder = new();
    private int naechsterNachbar;
    /// <summary>Was der Spielfaden je Stufe zuletzt gebraucht hat (ms, inklusive Auslesen der Grafikkarte).</summary>
    private double msFiguren, msFern;
    private string layoutJson = "";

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
        helper.Events.GameLoop.ReturnedToTitle += (_, _) =>
        {
            this.ort = "";
            this.layoutJson = "";
            lock (this.server)
            {
                foreach (var b in this.bilder.Values) this.Vergiss(b);
                this.bilder.Clear();
                this.orte = new List<OrtBild>();
                this.PublishKarte();
            }
        };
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
        if (name.StartsWith("hin"))
        {
            // Zum Testen: die Figur an einen Ort stellen — nur in den Test-Spielständen.
            var q = System.Web.HttpUtility.ParseQueryString(name.Substring(name.IndexOf('?') + 1));
            if (Constants.SaveFolderName?.StartsWith("VR_") != true) return "nur in Test-Spielständen (VR_…)";
            string wo = q["ort"] ?? "Farm";
            int.TryParse(q["x"], out int x);
            int.TryParse(q["y"], out int y);
            this.aufgaben.Enqueue(() =>
            {
                if (Context.IsPlayerFree) Game1.warpFarmer(wo, x, y, false);
            });
            return "ok";
        }
        if (name.StartsWith("warps"))
        {
            // Zum Nachsehen, wie die Orte aneinanderhängen: alle Warps eines Orts.
            string wo = System.Web.HttpUtility.ParseQueryString(name.Substring(name.IndexOf('?') + 1))["ort"] ?? "";
            var loc = Game1.getLocationFromName(wo);
            if (loc == null) return "kein Ort " + wo;
            var sb = new StringBuilder($"{wo} {loc.Map.Layers[0].LayerWidth}×{loc.Map.Layers[0].LayerHeight}, Rahmen {Nachbarschaft.Rahmen(loc)}\n");
            foreach (var w in loc.warps) sb.Append($"{w.X},{w.Y} → {w.TargetName} {w.TargetX},{w.TargetY}{(w.npcOnly.Value ? " (nur Leute)" : "")}\n");
            return sb.ToString();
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
        // Neue Nachbarschaft, sobald die Figur den Ort wechselt — und ab und zu
        // zur Sicherheit (Warps ändern sich fast nie).
        if (loc.NameOrUniqueName != this.ort || this.orte.Count == 0 || this.tick % 600 == 0)
        {
            this.ort = loc.NameOrUniqueName;
            this.Lege(loc);
        }

        // Der eigene Ort wie bisher; die Nachbarn reihum, einer alle vier Ticks
        // (abwechselnd Boden und Aufsteller) und nie im selben Tick wie ein
        // neues Bild des eigenen Orts — so verteilt sich das Zeichnen.
        var ich = this.orte[0];
        bool gezeichnet = false;
        if (this.tick % 30 == 0) gezeichnet |= this.PruefeBoden(ich);
        if (this.tick % 10 == 5) gezeichnet |= this.PruefeAufsteller(ich);
        if (!gezeichnet && this.orte.Count > 1 && this.tick % 4 == 2)
        {
            int k = this.naechsterNachbar++;
            var b = this.orte[1 + (k / 2) % (this.orte.Count - 1)];
            if (k % 2 == 0) this.PruefeBoden(b);
            else this.PruefeAufsteller(b);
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
                this.server.Broadcast(Nachricht(1, head, Png.Encode(rgba, Abbild.FigurW * Abbild.FigurSpalten, Abbild.FigurH * Abbild.FigurZeilen)), binary: true);
                this.figurenBusy = false;
            });
        }

        // Die Leute auf den Nachbarorten: seltener, ein eigener, größerer Atlas.
        int fernEvery = Math.Max(1, 60 / Math.Max(1, this.config.FernFigurenJeSekunde));
        if (this.orte.Count > 1 && this.tick % fernEvery == fernEvery / 2 + 1 && !this.fernBusy)
        {
            var figuren = new List<(Character Wer, Vector2 Fuss)>();
            var wo = new List<string>();
            int max = Abbild.FernSpalten * Abbild.FernZeilen;
            foreach (var b in this.orte.Skip(1))
            {
                int vorher = figuren.Count;
                Abbild.Figuren(b.Loc, max, figuren);
                for (int i = figuren.Count - 1; i >= vorher; i--)
                    if (!b.Drin(figuren[i].Fuss)) figuren.RemoveAt(i);
                for (int i = vorher; i < figuren.Count; i++) wo.Add(b.Name);
            }
            var uhr = System.Diagnostics.Stopwatch.StartNew();
            var rgba = this.abbild.RenderFiguren(figuren, nah: false);
            this.msFern = this.msFern * 0.8 + uhr.Elapsed.TotalMilliseconds * 0.2;
            var head = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new
            {
                t = "fern",
                zelle = new { w = Abbild.FigurW, h = Abbild.FigurH, ax = Abbild.FigurAx, ay = Abbild.FigurAy, spalten = Abbild.FernSpalten, zeilen = Abbild.FernZeilen },
                figuren = figuren.Select((f, i) => new
                {
                    x = MathF.Round(f.Fuss.X / 64f, 3),
                    y = MathF.Round(f.Fuss.Y / 64f, 3),
                    z = i,
                    o = wo[i],
                    name = f.Wer.Name,
                }),
            }));
            this.fernBusy = true;
            Task.Run(() =>
            {
                this.server.Broadcast(Nachricht(2, head, Png.Encode(rgba, Abbild.FigurW * Abbild.FernSpalten, Abbild.FigurH * Abbild.FernZeilen)), binary: true);
                this.fernBusy = false;
            });
        }
    }

    /// <summary>[Art][Länge des Kopfes, 4 Byte][Kopf JSON][PNG]</summary>
    private static byte[] Nachricht(byte art, byte[] head, byte[] png)
    {
        var msg = new byte[5 + head.Length + png.Length];
        msg[0] = art;
        BitConverter.GetBytes(head.Length).CopyTo(msg, 1);
        head.CopyTo(msg, 5);
        png.CopyTo(msg, 5 + head.Length);
        return msg;
    }

    /// <summary>Die Orte um <paramref name="loc"/> neu legen; was nicht mehr dazugehört, wird vergessen.</summary>
    private void Lege(GameLocation loc)
    {
        var weg = new List<string>();
        var lage = Nachbarschaft.Lege(loc, this.config.NachbarRinge, weg);
        var neu = new List<OrtBild>();
        foreach (var (l, ox, oy, ring) in lage)
        {
            string name = l.NameOrUniqueName;
            if (!this.bilder.TryGetValue(name, out var b)) this.bilder[name] = b = new OrtBild { Name = name };
            b.Loc = l;
            (b.Ox, b.Oy, b.Ring) = (ox, oy, ring);
            b.Halb = ring > 0 && this.config.NachbarnHalb;
            b.Breite = l.Map.Layers[0].LayerWidth;
            b.Hoehe = l.Map.Layers[0].LayerHeight;
            b.Draussen = l.IsOutdoors;
            b.Rahmen = Nachbarschaft.Rahmen(l);
            neu.Add(b);
        }
        string layout = string.Join(" ", neu.Select(b => $"{b.Name}@{b.Ox},{b.Oy}" + (b.Rahmen.Width < b.Breite || b.Rahmen.Height < b.Hoehe ? $"[{b.Rahmen.X},{b.Rahmen.Y} {b.Rahmen.Width}×{b.Rahmen.Height}]" : "")));
        if (layout == this.layoutJson) return;
        this.layoutJson = layout;
        this.Monitor.Log($"Nachbarschaft: {layout}{(weg.Count > 0 ? " — überschnitten, weggelassen: " + string.Join(" ", weg) : "")}", LogLevel.Info);
        lock (this.server)
        {
            foreach (var b in this.bilder.Values.Where(b => !neu.Contains(b)).ToList())
            {
                this.Vergiss(b);
                this.bilder.Remove(b.Name);
            }
            this.orte = neu;
            this.kartenVersion++;
            this.PublishKarte();
        }
    }

    /// <summary>Was ein Ort hinterlegt hat, aus dem Server nehmen.</summary>
    private void Vergiss(OrtBild b)
    {
        this.server.Remove(b.BodenUrl);
        this.server.Remove(b.AtlasUrl);
        this.server.Remove(b.JsonUrl);
    }

    /// <summary>Den Boden eines Orts neu zeichnen, wenn er sich geändert hat. true = gezeichnet.</summary>
    private bool PruefeBoden(OrtBild b)
    {
        if (b.BodenBusy) return false;
        int sig = HashCode.Combine(Abbild.BodenSignatur(b.Loc), b.Halb);
        if (sig == b.BodenSig) return false;
        b.BodenSig = sig;
        var uhr = System.Diagnostics.Stopwatch.StartNew();
        var (rgba, w, h, px) = this.abbild.RenderBoden(b.Loc, b.Halb);
        b.MsBoden = uhr.Elapsed.TotalMilliseconds;
        b.BodenBusy = true;
        Task.Run(() =>
        {
            try
            {
                var png = Png.Encode(rgba, w, h);
                lock (this.server)
                {
                    int v = ++this.kartenVersion;
                    this.server.Remove(b.BodenUrl);
                    b.BodenUrl = $"/bild/boden-{v}.png";
                    this.server.Publish(b.BodenUrl, png, "image/png");
                    (b.BodenW, b.BodenH, b.BodenPx) = (w, h, px);
                    this.PublishOrt(b);
                }
            }
            finally { b.BodenBusy = false; }
        });
        return true;
    }

    /// <summary>Den Aufsteller-Atlas eines Orts neu zeichnen, wenn sich ein Stück geändert hat. true = gezeichnet.</summary>
    private bool PruefeAufsteller(OrtBild b)
    {
        if (b.AufstellerBusy) return false;
        // Was hinter einem Ausgang steht, gehört dem Nachbarn.
        var list = Abbild.Sammle(b.Loc).Where(a => b.Drin(a.Anchor)).ToList();
        int sig = HashCode.Combine(Abbild.Signatur(list), b.Halb);
        if (sig == b.AufstellerSig) return false;
        b.AufstellerSig = sig;
        int teiler = b.Halb ? 8 : 4;
        var (plaetze, hoehe) = Abbild.Packe(list, teiler);
        var uhr = System.Diagnostics.Stopwatch.StartNew();
        var rgba = this.abbild.RenderAtlas(plaetze, hoehe, teiler);
        b.MsAtlas = uhr.Elapsed.TotalMilliseconds;
        b.Anzahl = plaetze.Count;
        var json = AufstellerJson(plaetze, teiler);
        b.AufstellerBusy = true;
        Task.Run(() =>
        {
            try
            {
                var png = Png.Encode(rgba, Abbild.AtlasBreite, hoehe);
                lock (this.server)
                {
                    int v = ++this.kartenVersion;
                    this.server.Remove(b.AtlasUrl);
                    b.AtlasUrl = $"/bild/aufsteller-{v}.png";
                    this.server.Publish(b.AtlasUrl, png, "image/png");
                    (b.AtlasH, b.AtlasPx) = (hoehe, 64 / teiler);
                    b.AufstellerJson = json;
                    this.PublishOrt(b);
                }
            }
            finally { b.AufstellerBusy = false; }
        });
        return true;
    }

    private static string F(float v) => v.ToString("0.###", CultureInfo.InvariantCulture);

    private static string AufstellerJson(List<Platz> plaetze, int teiler)
    {
        var sb = new StringBuilder("[");
        foreach (var p in plaetze)
        {
            var a = p.Stueck;
            if (sb.Length > 1) sb.Append(',');
            // Fußpunkt in Kacheln, Zelle im Atlas, Fußpunkt in der Zelle (Atlaspixel), wahlweise die Tiefe in Kacheln.
            sb.Append('[')
                .Append(F(a.Anchor.X / 64f)).Append(',').Append(F(a.Anchor.Y / 64f)).Append(',')
                .Append(p.U).Append(',').Append(p.V).Append(',').Append(p.W).Append(',').Append(p.H).Append(',')
                .Append(F((a.Anchor.X - a.Bounds.X) / teiler)).Append(',').Append(F((a.Anchor.Y - a.Bounds.Y) / teiler));
            if (a.Tiefe is float tiefe) sb.Append(',').Append(F(tiefe / 64f));
            sb.Append(']');
        }
        return sb.Append(']').ToString();
    }

    /// <summary>
    /// <c>/ort/&lt;v&gt;.json</c> — ein Ort: Boden, Atlas, Aufsteller. Erst, wenn
    /// beides da ist; dann neue Version der Karte. Unter <c>lock (server)</c>.
    /// </summary>
    private void PublishOrt(OrtBild b)
    {
        if (b.BodenUrl == "" || b.AtlasUrl == "") return;
        b.V = this.kartenVersion;
        var head = JsonSerializer.Serialize(new
        {
            name = b.Name,
            breite = b.Breite,
            hoehe = b.Hoehe,
            draussen = b.Draussen,
            rahmen = new[] { b.Rahmen.X, b.Rahmen.Y, b.Rahmen.Width, b.Rahmen.Height },
            boden = new { url = b.BodenUrl, w = b.BodenW, h = b.BodenH, pxProKachel = b.BodenPx },
            atlas = new { url = b.AtlasUrl, w = Abbild.AtlasBreite, h = b.AtlasH, pxProKachel = b.AtlasPx },
        });
        string json = head.Substring(0, head.Length - 1) + ",\"aufsteller\":" + b.AufstellerJson + "}";
        this.server.Remove(b.JsonUrl);
        b.JsonUrl = $"/ort/{b.V}.json";
        this.server.Publish(b.JsonUrl, Encoding.UTF8.GetBytes(json), "application/json");
        this.PublishKarte();
    }

    /// <summary>
    /// <c>/karte.json</c> — welche Orte gezeigt werden und wo sie liegen
    /// (Kacheln, bezogen auf den Ort der Figur). Unter <c>lock (server)</c>.
    /// </summary>
    private void PublishKarte()
    {
        var karte = new
        {
            v = this.kartenVersion,
            ort = this.ort,
            orte = this.orte.Select(b => new
            {
                name = b.Name,
                ox = b.Ox,
                oy = b.Oy,
                breite = b.Breite,
                hoehe = b.Hoehe,
                draussen = b.Draussen,
                rahmen = new[] { b.Rahmen.X, b.Rahmen.Y, b.Rahmen.Width, b.Rahmen.Height },
                v = b.V,
                url = b.JsonUrl,
            }),
        };
        this.server.Publish("/karte.json", Encoding.UTF8.GetBytes(JsonSerializer.Serialize(karte)), "application/json");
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
            o = this.ort,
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
            ms = new
            {
                boden = Math.Round(this.orte[0].MsBoden, 1),
                atlas = Math.Round(this.orte[0].MsAtlas, 1),
                figuren = Math.Round(this.msFiguren, 2),
                fern = Math.Round(this.msFern, 2),
                aufsteller = this.orte[0].Anzahl,
                orte = this.orte.Count,
                // Boden + Atlas aller Nachbarn, je einmal gezeichnet (nur bei Änderung).
                nachbarn = Math.Round(this.orte.Skip(1).Sum(b => b.MsBoden + b.MsAtlas), 1),
                aufstellerAlle = this.orte.Sum(b => b.Anzahl),
            },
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
