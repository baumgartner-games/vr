using System;
using System.Collections.Generic;
using System.Linq;
using StardewValley;
using Microsoft.Xna.Framework;
using Rectangle = Microsoft.Xna.Framework.Rectangle;

namespace StardewVrMod;

/// <summary>Was der Mod von einem Ort zuletzt hinausgegeben hat — Boden, Atlas, Aufsteller.</summary>
internal sealed class OrtBild
{
    public string Name = "";
    public GameLocation Loc;
    /// <summary>Lage der linken oberen Ecke in Kacheln, bezogen auf den Ort, in dem die Figur steht.</summary>
    public int Ox, Oy, Ring;
    /// <summary>Halbe Auflösung (Nachbarorte): 8 Pixel je Kachel statt 16.</summary>
    public bool Halb;

    public int BodenSig, AufstellerSig;
    public volatile bool BodenBusy, AufstellerBusy;
    public string BodenUrl = "", AtlasUrl = "", JsonUrl = "";
    public int BodenW, BodenH, BodenPx, AtlasH, AtlasPx;
    public string AufstellerJson = "[]";
    public int Anzahl;
    /// <summary>Wächst mit jeder Änderung an Boden oder Aufstellern dieses Orts.</summary>
    public int V;
    public double MsBoden, MsAtlas;

    /// <summary>Kacheln; auf dem Spielfaden gesetzt, damit der Threadpool die Karte nicht anfasst.</summary>
    public int Breite, Hoehe;
    public bool Draussen;
    /// <summary>Der Teil der Karte, der zur Landschaft gehört (Kacheln), siehe <see cref="Nachbarschaft.Rahmen"/>.</summary>
    public Rectangle Rahmen;

    /// <summary>Steht ein Punkt (Weltpixel des Spiels) im Rahmen?</summary>
    public bool Drin(Vector2 px) =>
        px.X >= this.Rahmen.Left * 64 && px.X < this.Rahmen.Right * 64 && px.Y > this.Rahmen.Top * 64 && px.Y <= this.Rahmen.Bottom * 64;
}


/// <summary>
/// **Die Nachbarschaft** — welche Außenorte um den aktuellen herum liegen und
/// wo. Stardew kennt keine Weltkarte; die Orte hängen nur über **Warps**
/// zusammen (Farm → Bushaltestelle im Osten, Wald im Süden …). Ein Warp sagt:
/// Wer auf Kachel (x, y) dieses Orts tritt, steht danach auf (zx, zy) des
/// Ziels — in einer durchgehenden Landschaft sind das dieselbe Stelle, und
/// damit liegt die Ecke des Ziels bei (x − zx, y − zy).
///
/// Die Karten von 1.6 sind dabei nicht widerspruchsfrei: Die Bushaltestelle
/// ist links und rechts weitergemalt, als man laufen kann (Warps bei x = 9 und
/// x = 44 einer 65 breiten Karte), es gibt je zwei Reihen Warps zur Stadt, die
/// Stadt liegt über die Bushaltestelle 39 Kacheln höher als über den Wald.
/// Darum:
/// <list type="bullet">
/// <item>zählen die Warps **beider** Richtungen, und es gewinnt die Lage, um
/// die sich die meisten sammeln;</item>
/// <item>wird jeder Ort an seinen **Ausgängen beschnitten** (<see cref="Rahmen"/>):
/// Was hinter der innersten Warp-Linie zu einem Nachbarn liegt, ist dessen
/// Land;</item>
/// <item>legt die Breitensuche einen Ort dorthin, wo ihn der erste Weg
/// hinbringt, und lässt ihn weg, wenn er sich dort mit einem schon gelegten
/// deutlich überschnitte.</item>
/// </list>
/// Innenräume (nicht <c>IsOutdoors</c>) fallen heraus.
/// </summary>
internal static class Nachbarschaft
{
    private static int W(GameLocation l) => l.Map.Layers[0].LayerWidth;
    private static int H(GameLocation l) => l.Map.Layers[0].LayerHeight;

    private static bool Draussen(GameLocation l) => l != null && l.IsOutdoors && l.Map != null;

    /// <summary>Ein Hinweis, wo die Ecke des Ziels liegt; <c>Warp</c> nur bei den Warps von hier aus (nicht rückwärts).</summary>
    private readonly record struct Hinweis(int Dx, int Dy, Warp Warp);

    private static IEnumerable<Hinweis> Hinweise(GameLocation von, GameLocation ziel)
    {
        foreach (var w in von.warps)
            if (!w.npcOnly.Value && w.TargetName == ziel.NameOrUniqueName)
                yield return new Hinweis(w.X - w.TargetX, w.Y - w.TargetY, w);
        // Und rückwärts: die Warps des Ziels zurück.
        foreach (var w in ziel.warps)
            if (!w.npcOnly.Value && w.TargetName == von.NameOrUniqueName)
                yield return new Hinweis(w.TargetX - w.X, w.TargetY - w.Y, null);
    }

    /// <summary>
    /// Die Nachbarn eines Orts: Zielort, wo dessen linke obere Ecke liegt
    /// (Kacheln, relativ) und die Warps von hier aus, die dazu passen.
    /// </summary>
    public static List<(GameLocation Ziel, int Dx, int Dy, List<Warp> Warps)> Kanten(GameLocation loc)
    {
        var result = new List<(GameLocation, int, int, List<Warp>)>();
        var ziele = loc.warps
            .Where(w => !w.npcOnly.Value)
            .Select(w => Game1.getLocationFromName(w.TargetName))
            .Where(z => Draussen(z) && z != loc)
            .Distinct();
        foreach (var ziel in ziele)
        {
            var h = Hinweise(loc, ziel).ToList();
            // Der dichteste Haufen: je Hinweis, wie viele höchstens 2 Kacheln daneben liegen.
            var haufen = h
                .Select(c => h.Where(o => Math.Abs(o.Dx - c.Dx) <= 2 && Math.Abs(o.Dy - c.Dy) <= 2).ToList())
                .OrderByDescending(g => g.Count)
                .First();
            var dx = haufen.Select(c => c.Dx).OrderBy(v => v).ToList();
            var dy = haufen.Select(c => c.Dy).OrderBy(v => v).ToList();
            result.Add((ziel, dx[dx.Count / 2], dy[dy.Count / 2], haufen.Where(c => c.Warp != null).Select(c => c.Warp).ToList()));
        }
        return result;
    }

    private static readonly Dictionary<string, Rectangle> rahmen = new();

    /// <summary>
    /// Der Teil eines Orts, der zur Landschaft gehört (Kacheln): die Karte,
    /// an jeder Seite beschnitten an der innersten Warp-Linie zu einem
    /// Nachbarn (die Bushaltestelle also auf x 10 … 43). Liegen mehrere
    /// Ausgänge an einer Seite, gilt der äußerste — es wird nur so viel
    /// weggenommen, wie alle hergeben. Nie mehr als ein Drittel je Richtung.
    /// </summary>
    public static Rectangle Rahmen(GameLocation l)
    {
        string key = l.NameOrUniqueName + "@" + W(l) + "x" + H(l);
        if (rahmen.TryGetValue(key, out var fertig)) return fertig;
        int w = W(l), h = H(l);
        // Je Seite der Vorschlag, der am wenigsten wegnimmt.
        int west = int.MaxValue, ost = int.MinValue, nord = int.MaxValue, sued = int.MinValue;
        foreach (var (ziel, dx, dy, warps) in Kanten(l))
        {
            if (warps.Count == 0) continue;
            int sx = warps.Max(v => v.X) - warps.Min(v => v.X);
            int sy = warps.Max(v => v.Y) - warps.Min(v => v.Y);
            // Wo der Nachbar liegt: seine Mitte gegen die eigene.
            float mx = dx + W(ziel) / 2f - w / 2f, my = dy + H(ziel) / 2f - h / 2f;
            bool senkrecht = sx != sy ? sx < sy : Math.Abs(mx) / (w + W(ziel)) > Math.Abs(my) / (h + H(ziel));
            if (senkrecht && mx < 0) west = Math.Min(west, warps.Max(v => v.X) + 1);
            else if (senkrecht) ost = Math.Max(ost, warps.Min(v => v.X));
            else if (my < 0) nord = Math.Min(nord, warps.Max(v => v.Y) + 1);
            else sued = Math.Max(sued, warps.Min(v => v.Y));
        }
        int x0 = west == int.MaxValue ? 0 : Math.Clamp(west, 0, w / 3);
        int x1 = ost == int.MinValue ? w : Math.Clamp(ost, w - w / 3, w);
        int y0 = nord == int.MaxValue ? 0 : Math.Clamp(nord, 0, h / 3);
        int y1 = sued == int.MinValue ? h : Math.Clamp(sued, h - h / 3, h);
        return rahmen[key] = new Rectangle(x0, y0, x1 - x0, y1 - y0);
    }

    /// <summary>
    /// Breitensuche vom aktuellen Ort aus, <paramref name="ringe"/> Ringe weit.
    /// Was sich mit einem schon gelegten Ort deutlich überschnitte (mehr als
    /// drei Kacheln in beide Richtungen, gemessen am <see cref="Rahmen"/>),
    /// bleibt an dieser Stelle weg — so löst sich ein Kreis (Farm → Wald →
    /// Stadt → Bushaltestelle → Farm) ohne Doppel auf. Ein Innenraum hat
    /// keine Nachbarn.
    /// </summary>
    public static List<(GameLocation Loc, int Ox, int Oy, int Ring)> Lege(GameLocation start, int ringe, List<string> weg = null)
    {
        var result = new List<(GameLocation, int, int, int)> { (start, 0, 0, 0) };
        if (!start.IsOutdoors || ringe <= 0) return result;
        var gesehen = new HashSet<string> { start.NameOrUniqueName };
        var flaechen = new List<Rectangle> { Rahmen(start) };
        for (int i = 0; i < result.Count; i++)
        {
            var (loc, ox, oy, ring) = result[i];
            if (ring >= ringe) continue;
            foreach (var (ziel, dx, dy, _) in Kanten(loc))
            {
                if (gesehen.Contains(ziel.NameOrUniqueName)) continue;
                var rahmen = Rahmen(ziel);
                var r = new Rectangle(ox + dx + rahmen.X, oy + dy + rahmen.Y, rahmen.Width, rahmen.Height);
                bool stoesst = flaechen.Any(q =>
                {
                    var s = Rectangle.Intersect(q, r);
                    return s.Width > 3 && s.Height > 3;
                });
                if (stoesst)
                {
                    weg?.Add($"{ziel.NameOrUniqueName}@{ox + dx},{oy + dy}");
                    continue;
                }
                gesehen.Add(ziel.NameOrUniqueName);
                flaechen.Add(r);
                result.Add((ziel, ox + dx, oy + dy, ring + 1));
            }
        }
        return result;
    }
}
