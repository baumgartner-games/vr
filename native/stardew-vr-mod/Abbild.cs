using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xna.Framework;
using Microsoft.Xna.Framework.Graphics;
using StardewModdingAPI;
using StardewValley;
using StardewValley.Buildings;
using StardewValley.Objects;
using StardewValley.TerrainFeatures;
using xTile.Dimensions;
using Rectangle = Microsoft.Xna.Framework.Rectangle;

namespace StardewVrMod;

/// <summary>Ein aufgerichtetes Stück der Welt: wo es steht und wie es gezeichnet wird.</summary>
/// <param name="Bounds">Was gezeichnet wird, in Weltpixeln des Spiels (64 je Kachel), Vielfache von 4.</param>
/// <param name="Anchor">Der Punkt am Boden, auf dem es steht (Weltpixel).</param>
/// <param name="Draw">Zeichnet es mit dem Spiel selbst — so, wie es im Spiel aussieht.</param>
/// <param name="Signature">Ändert sich, sobald es anders aussieht.</param>
/// <param name="Tiefe">Wo es in der Tiefe steht (Weltpixel, y), wenn das nicht der Fuß ist — Gebäude, auf deren Veranda man läuft.</param>
internal sealed record Aufsteller(string Art, Rectangle Bounds, Vector2 Anchor, Action<SpriteBatch> Draw, int Signature, float? Tiefe = null);

/// <summary>Wo ein Aufsteller im Atlas liegt (Atlaspixel = Spielpixel, 16 je Kachel).</summary>
internal readonly record struct Platz(Aufsteller Stueck, int U, int V, int W, int H);

/// <summary>
/// **Das Abbild** — zeichnet die Teile der Welt mit dem Spiel selbst in
/// eigene RenderTargets, in Spielpixeln (eine Kachel = 16 Pixel, ein Viertel
/// der Bildschirmgröße).
///
/// Der Kniff dabei: Jede Zeichenroutine des Spiels rechnet ihre Lage über
/// <c>Game1.GlobalToLocal(Game1.viewport, …)</c>. Setzt man den Viewport für
/// einen Augenblick genau auf das Rechteck um ein Ding, landet das Ding
/// in der linken oberen Ecke — und eine Matrix im SpriteBatch schiebt es in
/// seine Zelle im Atlas. So kommt jeder Baum, jede Figur und jedes Werkzeug in
/// genau dem Aussehen heraus, das das Spiel ihm gibt (Jahreszeit,
/// Wachstumsstufe, Animation), ohne dass hier ein einziges Quellrechteck
/// nachgebaut wird.
///
/// Läuft im Update des Spielfadens: Dort ist kein SpriteBatch offen, und
/// MonoGame zeichnet auf demselben Faden.
/// </summary>
internal sealed class Abbild : IDisposable
{
    /// <summary>Eine Zelle im Figuren-Atlas, in Spielpixeln.</summary>
    public const int FigurW = 64, FigurH = 80;
    /// <summary>Wo in der Zelle die Füße stehen.</summary>
    public const int FigurAx = 32, FigurAy = 72;
    public const int FigurSpalten = 8, FigurZeilen = 4;
    /// <summary>Der Atlas für die Figuren der Nachbarorte: mehr Zellen, seltener.</summary>
    public const int FernSpalten = 16, FernZeilen = 6;
    public const int AtlasBreite = 2048, AtlasMaxHoehe = 4096;

    private readonly IMonitor monitor;
    private SpriteBatch batch;
    private RenderTarget2D figuren, fern, atlas, boden;
    private readonly RasterizerState scissor = new() { ScissorTestEnable = true, CullMode = CullMode.None };
    private readonly HashSet<string> reported = new();

    public Abbild(IMonitor monitor) => this.monitor = monitor;

    private GraphicsDevice Device => Game1.graphics.GraphicsDevice;

    // --- Boden --------------------------------------------------------------

    /// <summary>Was sich am Boden ändern kann: Kachel-Ebenen nicht, bestellte Erde und Wege schon.</summary>
    public static int BodenSignatur(GameLocation loc)
    {
        var hash = new HashCode();
        hash.Add(loc.NameOrUniqueName);
        hash.Add(loc.GetSeason());
        hash.Add(loc.Map.Layers[0].LayerWidth);
        foreach (var (tile, feature) in loc.terrainFeatures.Pairs)
        {
            if (feature is HoeDirt dirt)
            {
                hash.Add(tile); hash.Add(dirt.state.Value); hash.Add(dirt.fertilizer.Value);
            }
            else if (feature is Flooring floor)
            {
                hash.Add(tile); hash.Add(floor.whichFloor.Value);
            }
        }
        foreach (var building in loc.buildings)
        {
            hash.Add(building.buildingType.Value); hash.Add(building.tileX.Value); hash.Add(building.tileY.Value);
        }
        foreach (var furniture in loc.furniture)
            if (furniture.furniture_type.Value == Furniture.rug)
            {
                hash.Add(furniture.TileLocation); hash.Add(furniture.QualifiedItemId); hash.Add(furniture.currentRotation.Value);
            }
        return hash.ToHashCode();
    }

    /// <summary>
    /// Der Boden als **ein** Bild von oben: Kachel-Ebenen (Back, Buildings,
    /// Front), Wasser, Wege, Teppiche, bestellte Erde — alles, was flach
    /// liegt, und nichts, was steht.
    /// </summary>
    public (byte[] Rgba, int W, int H, int PxProKachel) RenderBoden(GameLocation loc, bool halb)
    {
        int tilesW = loc.Map.Layers[0].LayerWidth, tilesH = loc.Map.Layers[0].LayerHeight;
        // Eine Kachel = 16 Pixel, solange das Bild unter 4096 bleibt; sonst halb so
        // fein — und Nachbarorte (halb) immer halb so fein.
        int px = !halb && Math.Max(tilesW, tilesH) * 16 <= 4096 ? 16 : 8;
        int w = tilesW * px, h = tilesH * px;
        Ensure(ref this.boden, w, h);
        var world = new Rectangle(0, 0, tilesW * 64, tilesH * 64);
        float scale = px / 64f;

        this.WithTarget(this.boden, () =>
        {
            this.WithView(world, Matrix.CreateScale(scale), null, b =>
            {
                Game1.mapDisplayDevice.BeginScene(b);
                End(b);
                Begin(b, SpriteSortMode.Deferred, Matrix.CreateScale(scale), null);
                this.Try("Hintergrund", () => loc.drawBackground(b));
                End(b);
                foreach (var layer in loc.backgroundLayers)
                {
                    Begin(b, SpriteSortMode.Texture, Matrix.CreateScale(scale), null);
                    this.Try("Kacheln", () => layer.Key.Draw(Game1.mapDisplayDevice, Game1.viewport, Location.Origin, false, 4, -1f));
                    End(b);
                }
                Begin(b, SpriteSortMode.Deferred, Matrix.CreateScale(scale), null);
                this.Try("Wasser", () => loc.drawWater(b));
                End(b);
                Begin(b, SpriteSortMode.FrontToBack, Matrix.CreateScale(scale), null);
                this.Try("Bodenschmuck", () => loc.drawFloorDecorations(b));
                foreach (var feature in loc.terrainFeatures.Values)
                    if (feature is HoeDirt dirt)
                        this.Try("Erde", () => dirt.DrawOptimized(b, b, null));
                End(b);
                Begin(b, SpriteSortMode.FrontToBack, Matrix.CreateScale(scale), null);
                foreach (var layer in loc.buildingLayers)
                    this.Try("Kacheln", () => layer.Key.Draw(Game1.mapDisplayDevice, Game1.viewport, Location.Origin, false, 4, 0f));
                End(b);
                Begin(b, SpriteSortMode.FrontToBack, Matrix.CreateScale(scale), null);
                foreach (var layer in loc.frontLayers)
                    this.Try("Kacheln", () => layer.Key.Draw(Game1.mapDisplayDevice, Game1.viewport, Location.Origin, false, 4, 0.5f));
                // WithView beendet den letzten Begin.
            });
            Game1.mapDisplayDevice.BeginScene(Game1.spriteBatch);
        }, Color.Transparent);

        var data = new byte[w * h * 4];
        this.boden.GetData(data);
        return (data, w, h, px);
    }

    // --- Aufsteller ---------------------------------------------------------

    /// <summary>Alles, was in der Karte steht: Bäume, Büsche, Gras, Steine, Gebäude, Möbel, Pflanzen.</summary>
    public static List<Aufsteller> Sammle(GameLocation loc)
    {
        var list = new List<Aufsteller>();
        foreach (var (tile, feature) in loc.terrainFeatures.Pairs)
        {
            var foot = new Vector2(tile.X * 64 + 32, tile.Y * 64 + 64);
            switch (feature)
            {
                case Flooring:
                    break;
                case HoeDirt dirt when dirt.crop != null:
                    var crop = dirt.crop;
                    list.Add(new Aufsteller("Pflanze", Box(tile.X * 64 - 32, tile.Y * 64 - 128, 128, 192), foot,
                        b => crop.draw(b, tile, Color.White, 0f),
                        HashCode.Combine(tile, crop.currentPhase.Value, crop.dayOfCurrentPhase.Value, crop.fullyGrown.Value, crop.dead.Value, crop.indexOfHarvest.Value)));
                    break;
                case HoeDirt:
                    break;
                case Tree tree:
                    list.Add(new Aufsteller("Baum", Grow(tree.getRenderBounds(), 32), foot, tree.draw,
                        HashCode.Combine(tile, tree.growthStage.Value, tree.stump.Value, tree.falling.Value, tree.health.Value, tree.shakeTimer > 0, tree.hasSeed.Value, tree.treeType.Value)));
                    break;
                case FruitTree fruit:
                    list.Add(new Aufsteller("Obstbaum", Box(tile.X * 64 - 96, tile.Y * 64 - 352, 256, 448), foot, fruit.draw,
                        HashCode.Combine(tile, fruit.growthStage.Value, fruit.stump.Value, fruit.falling.Value, fruit.fruit.Count, fruit.health.Value, fruit.struckByLightningCountdown.Value)));
                    break;
                case Grass grass:
                    list.Add(new Aufsteller("Gras", Grow(grass.getRenderBounds(), 16), foot, grass.draw,
                        HashCode.Combine(tile, grass.numberOfWeeds.Value, grass.grassType.Value)));
                    break;
                default:
                    list.Add(new Aufsteller(feature.GetType().Name, Grow(feature.getRenderBounds(), 32), foot, feature.draw,
                        HashCode.Combine(tile, feature.GetType().Name)));
                    break;
            }
        }
        foreach (var feature in loc.largeTerrainFeatures)
        {
            var r = feature.getRenderBounds();
            var sig = feature is Bush bush ? HashCode.Combine(bush.size.Value, bush.tileSheetOffset.Value, bush.inBloom()) : 0;
            list.Add(new Aufsteller("Busch", Grow(r, 32), new Vector2(r.Center.X, feature.Tile.Y * 64 + 64), feature.draw,
                HashCode.Combine(feature.Tile, sig)));
        }
        foreach (var clump in loc.resourceClumps)
        {
            var t = clump.Tile;
            int w = clump.width.Value * 64, h = clump.height.Value * 64;
            list.Add(new Aufsteller("Brocken", Box(t.X * 64 - 32, t.Y * 64 - 64, w + 64, h + 96),
                new Vector2(t.X * 64 + w / 2f, t.Y * 64 + h), clump.draw,
                HashCode.Combine(t, clump.parentSheetIndex.Value, clump.health.Value)));
        }
        foreach (var (tile, obj) in loc.objects.Pairs)
        {
            int x = (int)tile.X, y = (int)tile.Y;
            list.Add(new Aufsteller("Ding", Box(tile.X * 64 - 32, tile.Y * 64 - 160, 128, 256),
                new Vector2(tile.X * 64 + 32, tile.Y * 64 + 64), b => obj.draw(b, x, y),
                HashCode.Combine(tile, obj.QualifiedItemId, obj.readyForHarvest.Value, obj.heldObject.Value?.QualifiedItemId, obj.showNextIndex.Value, obj.MinutesUntilReady > 0, obj.IsOn)));
        }
        foreach (var furniture in loc.furniture)
        {
            if (furniture.furniture_type.Value == Furniture.rug) continue;
            var bb = furniture.boundingBox.Value;
            var sr = furniture.sourceRect.Value;
            int w = Math.Max(bb.Width, sr.Width * 4), h = sr.Height * 4;
            list.Add(new Aufsteller("Möbel", Box(bb.Center.X - w / 2f - 32, bb.Bottom - h - 32, w + 64, h + 64),
                new Vector2(bb.Center.X, bb.Bottom),
                b => { Furniture.isDrawingLocationFurniture = true; furniture.draw(b, -1, -1); Furniture.isDrawingLocationFurniture = false; },
                HashCode.Combine(bb, sr, furniture.QualifiedItemId, furniture.heldObject.Value?.QualifiedItemId, furniture.IsOn)));
        }
        foreach (var building in loc.buildings)
        {
            var sr = building.getSourceRect();
            int bottom = (building.tileY.Value + building.tilesHigh.Value) * 64;
            int w = Math.Max(building.tilesWide.Value * 64, sr.Width * 4);
            // Das Spiel sortiert ein Gebäude nicht nach seiner Unterkante, sondern
            // um `SortTileOffset` Kacheln weiter hinten — sonst verschwände, wer
            // auf der Veranda steht, hinter der Fassade. Hier genauso.
            float sortOffset = building.GetData()?.SortTileOffset ?? 0f;
            list.Add(new Aufsteller("Gebäude", Box(building.tileX.Value * 64 - 64, bottom - sr.Height * 4 - 64, w + 128, sr.Height * 4 + 128),
                new Vector2(building.tileX.Value * 64 + building.tilesWide.Value * 32, bottom), building.draw,
                HashCode.Combine(building.buildingType.Value, building.tileX.Value, building.tileY.Value, building.daysOfConstructionLeft.Value, building.daysUntilUpgrade.Value, building.skinId.Value, sr),
                sortOffset != 0 ? bottom - sortOffset * 64 : null));
        }
        return list;
    }

    public static int Signatur(List<Aufsteller> list)
    {
        var hash = new HashCode();
        hash.Add(Game1.currentSeason);
        foreach (var a in list)
        {
            hash.Add(a.Art); hash.Add(a.Bounds); hash.Add(a.Signature);
        }
        return hash.ToHashCode();
    }

    /// <summary>
    /// Regalbrett-Packen: nach Höhe sortiert, Reihe für Reihe, 2048 Pixel breit.
    /// <paramref name="teiler"/> 4 = Spielpixel (16 je Kachel), 8 = halb so fein (Nachbarorte).
    /// </summary>
    public static (List<Platz> Plaetze, int Hoehe) Packe(List<Aufsteller> list, int teiler)
    {
        var result = new List<Platz>();
        int x = 0, y = 0, row = 0;
        foreach (var a in list.OrderByDescending(a => a.Bounds.Height).ThenBy(a => a.Bounds.Width))
        {
            int w = (a.Bounds.Width + teiler - 1) / teiler, h = (a.Bounds.Height + teiler - 1) / teiler;
            if (x + w > AtlasBreite)
            {
                x = 0; y += row; row = 0;
            }
            if (y + h > AtlasMaxHoehe) break; // mehr passt nicht — selten, steht in den Grenzen
            result.Add(new Platz(a, x, y, w, h));
            x += w; row = Math.Max(row, h);
        }
        return (result, Math.Max(16, (y + row + 15) / 16 * 16));
    }

    public byte[] RenderAtlas(List<Platz> plaetze, int hoehe, int teiler)
    {
        Ensure(ref this.atlas, AtlasBreite, hoehe);
        this.WithTarget(this.atlas, () =>
        {
            foreach (var p in plaetze)
                this.DrawCell(p.Stueck.Bounds, new Rectangle(p.U, p.V, p.W, p.H), p.Stueck.Art, p.Stueck.Draw, 1f / teiler);
        }, Color.Transparent);
        var data = new byte[AtlasBreite * hoehe * 4];
        this.atlas.GetData(data);
        return data;
    }

    // --- Figuren ------------------------------------------------------------

    /// <summary>Wer sich bewegt: Spieler, Leute, Tiere. Jede Figur eine Zelle, jedes Bild neu.</summary>
    public static List<(Character Wer, Vector2 Fuss)> Figuren(GameLocation loc, int max = FigurSpalten * FigurZeilen, List<(Character Wer, Vector2 Fuss)> list = null)
    {
        list ??= new List<(Character, Vector2)>();
        void Add(Character c)
        {
            if (list.Count >= max) return;
            var bb = c.GetBoundingBox();
            list.Add((c, new Vector2(bb.Center.X, bb.Bottom)));
        }
        foreach (var farmer in loc.farmers) Add(farmer);
        foreach (var npc in loc.characters) if (!npc.IsInvisible) Add(npc);
        foreach (var animal in loc.animals.Values) Add(animal);
        return list;
    }

    /// <summary>Die Figuren in ihren Atlas: <paramref name="nah"/> = der eigene Ort (8 × 4), sonst die Nachbarorte (16 × 6).</summary>
    public byte[] RenderFiguren(List<(Character Wer, Vector2 Fuss)> list, bool nah = true)
    {
        int spalten = nah ? FigurSpalten : FernSpalten, zeilen = nah ? FigurZeilen : FernZeilen;
        int w = FigurW * spalten, h = FigurH * zeilen;
        var target = nah ? this.figuren : this.fern;
        Ensure(ref target, w, h);
        if (nah) this.figuren = target; else this.fern = target;
        this.WithTarget(target, () =>
        {
            for (int i = 0; i < list.Count; i++)
            {
                var (c, foot) = list[i];
                var cell = new Rectangle(i % spalten * FigurW, i / spalten * FigurH, FigurW, FigurH);
                var bounds = new Rectangle((int)foot.X - FigurAx * 4, (int)foot.Y - FigurAy * 4, FigurW * 4, FigurH * 4);
                this.DrawCell(bounds, cell, "Figur", b =>
                {
                    c.draw(b);
                    if (c is Farmer f && f.UsingTool && f.CurrentTool != null && f.ActiveObject == null)
                        Game1.drawTool(f);
                });
            }
        }, Color.Transparent);
        var data = new byte[w * h * 4];
        target.GetData(data);
        return data;
    }

    // --- Zeichnen -----------------------------------------------------------

    private void DrawCell(Rectangle bounds, Rectangle cell, string art, Action<SpriteBatch> draw, float scale = 0.25f)
    {
        var matrix = Matrix.CreateScale(scale) * Matrix.CreateTranslation(cell.X, cell.Y, 0);
        this.Device.ScissorRectangle = cell;
        this.WithView(bounds, matrix, this.scissor, b => this.Try(art, () => draw(b)));
    }

    /// <summary>
    /// Viewport auf <paramref name="bounds"/>, eigener SpriteBatch als
    /// <c>Game1.spriteBatch</c> (manche Zeichenroutinen, etwa das Werkzeug in
    /// der Hand, greifen direkt darauf zu) — und hinterher alles zurück.
    /// </summary>
    private void WithView(Rectangle bounds, Matrix matrix, RasterizerState raster, Action<SpriteBatch> draw)
    {
        this.batch ??= new SpriteBatch(this.Device);
        var oldView = Game1.viewport;
        var oldBatch = Game1.spriteBatch;
        Game1.viewport = new xTile.Dimensions.Rectangle(bounds.X, bounds.Y, bounds.Width, bounds.Height);
        Game1.spriteBatch = this.batch;
        try
        {
            Begin(this.batch, SpriteSortMode.FrontToBack, matrix, raster);
            draw(this.batch);
        }
        finally
        {
            End(this.batch);
            Game1.viewport = oldView;
            Game1.spriteBatch = oldBatch;
        }
    }

    private void WithTarget(RenderTarget2D target, Action draw, Color clear)
    {
        var device = this.Device;
        var oldTargets = device.GetRenderTargets();
        var oldViewport = device.Viewport;
        var oldScissor = device.ScissorRectangle;
        device.SetRenderTarget(target);
        device.Clear(clear);
        try
        {
            draw();
        }
        finally
        {
            device.SetRenderTargets(oldTargets);
            device.Viewport = oldViewport;
            device.ScissorRectangle = oldScissor;
        }
    }

    private static void Begin(SpriteBatch b, SpriteSortMode mode, Matrix matrix, RasterizerState raster)
    {
        b.Begin(mode, BlendState.AlphaBlend, SamplerState.PointClamp, null, raster, null, matrix);
        open.Add(b);
    }

    private static readonly HashSet<SpriteBatch> open = new();

    private static void End(SpriteBatch b)
    {
        if (open.Remove(b)) b.End();
    }

    /// <summary>Ein Ding, das sich nicht zeichnen lässt, kostet nur sich selbst — und steht einmal im Protokoll.</summary>
    private void Try(string art, Action draw)
    {
        try
        {
            draw();
        }
        catch (Exception ex)
        {
            if (this.reported.Add(art + ex.GetType().Name))
                this.monitor.Log($"Zeichnen ({art}) ging nicht: {ex.Message}", LogLevel.Trace);
        }
    }

    private static Rectangle Box(float x, float y, float w, float h)
    {
        int ix = (int)Math.Floor(x / 4) * 4, iy = (int)Math.Floor(y / 4) * 4;
        int iw = (int)Math.Ceiling(w / 4) * 4, ih = (int)Math.Ceiling(h / 4) * 4;
        return new Rectangle(ix, iy, iw, ih);
    }

    private static Rectangle Grow(Rectangle r, int by) => Box(r.X - by, r.Y - by, r.Width + 2 * by, r.Height + by);

    private void Ensure(ref RenderTarget2D target, int w, int h)
    {
        if (target != null && target.Width == w && target.Height == h) return;
        target?.Dispose();
        target = new RenderTarget2D(this.Device, w, h, false, SurfaceFormat.Color, DepthFormat.None, 0, RenderTargetUsage.PreserveContents);
    }

    public void Dispose()
    {
        this.batch?.Dispose();
        this.figuren?.Dispose();
        this.fern?.Dispose();
        this.atlas?.Dispose();
        this.boden?.Dispose();
    }
}
