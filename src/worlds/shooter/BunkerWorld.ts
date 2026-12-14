import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { playTone } from '../../core/Audio';
import type { WorldContext } from '../../core/types';
import type { Handedness } from '../../core/XRInput';
import type { MenuEntry } from '../../ui/menu';
import { LAYER_HUD } from '../../ui/ScoreHud';
import { TextPlane } from '../../ui/TextPlane';
import type { ElementSpot } from '../elements/elementPlace';
import { spotTiles } from '../elements/elementPlace';
import { FurnishedWorld } from '../grid/FurnishedWorld';
import type { GridPlan } from '../grid/gridPlan';
import type { PlanSolid, PlanSolidKind } from '../grid/solids';
import { damageFor } from '../npc/npcHit';
import { shelfKind } from '../npc/npcKinds';
import type { PlateTile } from '../shared/plateField';
import { ShooterBots, type Bot } from './ShooterBots';
import {
  GROUND,
  GUARD_ROUTES,
  OBJECTIVE,
  OPEN,
  PLAYER_SPAWN,
  SPOTS,
  bunkerPlan,
  inExit,
  isTall,
  mapWalls,
  plateAt,
  roofed,
  walkableTiles,
} from './bunkerMap';
import { STOREY, type TilePoint } from './orbitwerkMap';
import {
  BOT_SPEED,
  PLAYER_HEALTH,
  SKILLS,
  canSee,
  clockText,
  type SightGrid,
  type Skill,
} from './shooterRules';

/** Sekunden am Anfang, in denen sich noch niemand rührt. */
const BRIEF_TIME = 3;
/** So lange zieht man die Daten am Hauptrechner, ohne wegzugehen. */
const DOWNLOAD_TIME = 4;
/** Wie nah man am Hauptrechner stehen muss, in Metern. */
const DOWNLOAD_REACH = 2.2;
/** Wer so nah an einer Wache ist, die Alarm schlägt, kommt mit. */
const ALARM_RANGE = 22;
/** Wie nah eine Kugel an einer Wache vorbeifliegen darf, bevor sie es merkt. */
const NEAR_MISS = 1.4;
/** Die Pause nach einem Ende, bevor der Einsatz von vorn beginnt. */
const OVER_TIME = 8;

/**
 * **Bunker Kobalt** — ein Einsatz-Shooter in einer geheimen Anlage im Berg
 * (`bunkerMap.ts`), im Stil der Shooter aus den Neunzigern.
 *
 * Gewünscht: _„Könnten wir die golden eye map oder so haben? Ggf mit bots
 * und Schwierigkeit bei dem Shooter?"_ Keine Nachbildung einer fremden
 * Karte, sondern eine eigene Anlage derselben Art. Der Einsatz:
 *
 * 1. **Einstieg** (`BRIEF_TIME`): Man steht im Lastenaufzug, die Wachen
 *    gehen ihre Runden (`ShooterBots.setPatrol`).
 * 2. **Hinein**: Durch die Flure, durch die Tankhalle oder durch den
 *    Lüftungskanal zum Serverraum. Sieht eine Wache den Spieler, gibt es
 *    **Alarm**: Wer in der Nähe ist, läuft dorthin, wo er zuletzt gesehen
 *    wurde, und **verfolgt** ihn. Unter Beschuss gehen Wachen **in Deckung**
 *    (`findCover`) und kommen danach wieder heraus.
 * 3. **Daten ziehen**: Am Hauptrechner `A` (am Schirm `E`), vier Sekunden
 *    dableiben. Das hören die Wachen in der Nähe.
 * 4. **Hinaus**: Mit den Daten zurück in den Lastenaufzug, dann ist der
 *    Einsatz geschafft. Wer fällt, fängt nach `OVER_TIME` von vorn an.
 *
 * **Schwierigkeit** (`shooterRules.SKILLS`, Menü → Bunker): leicht, normal,
 * schwer, Elite. Sie bestimmt, wie gut die Wachen zielen, wie schnell sie
 * reagieren und schießen, wie viel sie aushalten, wie oft sie Deckung
 * suchen und wie viele es sind (6, 9, 12, 14).
 *
 * Aussehen und Bildrate wie im Orbitwerk: Wände, Böden und Möbel aus dem
 * Regal, Leuchtstreifen unter den Decken in einem Netz ohne Licht, die Zahl
 * der Lichter ändert sich nie (`performance.md`).
 */
export class BunkerWorld extends FurnishedWorld {
  private bots: ShooterBots | null = null;
  private hud: TextPlane | null = null;
  private hudCamera: THREE.Camera | null = null;
  private strips: THREE.Mesh | null = null;
  private ceilingMaterial: THREE.MeshStandardMaterial | null = null;
  /** Begehbare Kacheln auf Etage 0 — für die Suche nach Deckung. */
  private readonly walkable = walkableTiles(new Set(SPOTS.flatMap((spot) => spotTiles(spot))));

  private phase: 'brief' | 'live' | 'over' = 'brief';
  private clock = BRIEF_TIME;
  private elapsed = 0;
  private started = false;
  private skill: Skill = 'normal';
  private health = PLAYER_HEALTH;
  private readonly lastFeet = new THREE.Vector3();
  private moving = false;
  private download = 0;
  private hasData = false;
  private alarm = false;
  private alarmCall = 0;
  private guards = 0;
  private result = '';
  private readonly record = { won: 0, lost: 0, best: Infinity };

  protected override worldId(): string {
    return 'bunker';
  }

  protected override editorTitle(): string {
    return 'Bunker Kobalt';
  }

  protected override layout(): GridPlan {
    return bunkerPlan();
  }

  protected override navFromPlan(): boolean {
    return true;
  }

  protected override floorPlate(tile: PlateTile): string | null {
    return plateAt(tile.col, tile.row, tile.level);
  }

  /** Beton und Stahl: Decken grau, die Treppe im Ton der Türen. */
  protected override tint(): Partial<Record<PlanSolidKind, number>> {
    return { floor: 0x4d524f, wall: 0x8d918a, wood: 0x5a5e55, door: 0x6b705f };
  }

  /** Die Decken leuchten ein wenig selbst, sonst wären die Flure schwarze Gräben. */
  protected override solidMaterial(solid: PlanSolid): THREE.Material {
    if (solid.kind !== 'floor' || (solid.level ?? 0) < 1) return super.solidMaterial(solid);
    this.ceilingMaterial ??= new THREE.MeshStandardMaterial({
      color: 0x6c706a,
      emissive: 0x2c2f2a,
      roughness: 0.9,
      metalness: 0.1,
    });
    return this.ceilingMaterial;
  }

  /** Draußen ist Fels: fast schwarz, kein Horizont. */
  protected override skyColor(): number {
    return 0x0c0e10;
  }

  protected override horizonColor(): number | null {
    return null;
  }

  protected override welcome(): string {
    return 'Bunker Kobalt · Pistole am Gürtel · Daten im Serverraum holen und zurück zum Aufzug · Menü → Bunker';
  }

  protected override beltLoadout(): ReadonlyArray<readonly [string, Handedness]> {
    return [['pistol', 'right']];
  }

  protected override spawnPoint(): THREE.Vector3 {
    return tileCentre(PLAYER_SPAWN);
  }

  /** Nach Norden, aus dem Aufzug in den Westkorridor. */
  protected override spawnYaw(): number {
    return 0;
  }

  protected override spots(): readonly ElementSpot[] {
    return SPOTS;
  }

  protected override onGround(tx: number, tz: number): boolean {
    const g = GROUND;
    return tx >= g.x && tx < g.x + g.w && tz >= g.z && tz < g.z + g.d;
  }

  protected override buildEnvironment(): void {
    super.buildEnvironment();
    this.buildLightStrips();
  }

  /**
   * **Neonröhren unter den Decken** — je Raum eine längs der längeren Seite,
   * in breiten Räumen zwei. Alle in einem Netz, ohne Licht: ein Zeichenaufruf.
   */
  private buildLightStrips(): void {
    const parts: THREE.BufferGeometry[] = [];
    for (const rect of OPEN) {
      if (rect.w < 2 || rect.d < 2) continue;
      const y = (isTall(rect.x, rect.z) ? 2 * STOREY : STOREY) - 0.33;
      const alongX = rect.w >= rect.d;
      const length = (alongX ? rect.w : rect.d) - 0.8;
      const lanes = (alongX ? rect.d : rect.w) >= 6 ? [-0.25, 0.25] : [0];
      for (const lane of lanes) {
        const strip = new THREE.BoxGeometry(alongX ? length : 0.12, 0.05, alongX ? 0.12 : length);
        const across = (alongX ? rect.d : rect.w) * lane;
        strip.translate(
          rect.x + rect.w / 2 + (alongX ? 0 : across),
          y,
          rect.z + rect.d / 2 + (alongX ? across : 0),
        );
        parts.push(strip);
      }
    }
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!merged) return;
    const strips = new THREE.Mesh(
      merged,
      new THREE.MeshBasicMaterial({ color: 0xf4f1d8, toneMapped: false }),
    );
    strips.name = 'bunker-light-strips';
    strips.updateMatrixWorld(true);
    strips.matrixAutoUpdate = false;
    this.root.add(strips);
    this.strips = strips;
  }

  protected override buildProps(): void {
    this.furnishSpots();
    const ctx = this.context;
    if (!ctx) return;
    for (const wall of mapWalls())
      void this.placeModel(wall.path, new THREE.Vector3(wall.x, wall.y, wall.z), wall.yaw);
    this.bots = new ShooterBots(
      {
        grid: () => this.sightGrid(),
        player: (target) => (this.health > 0 ? this.playerFeet(target) : null),
        playerMoving: () => this.moving,
        hurtPlayer: (amount) => this.hurtPlayer(amount),
        fallen: (bot) => this.guardDown(bot),
        spotted: (bot, at) => this.spotted(bot, at),
        ear: (target) => (this.context ? this.context.camera.getWorldPosition(target) : null),
        cover: (bot, threat, out) => this.findCover(bot, threat, out),
      },
      this.root,
    );
    this.mountHud(ctx);
  }

  private sightGrid(): SightGrid | null {
    const cells = this.cellGrid();
    return cells
      ? {
          edgeOpen: (tx, tz, dir, level) => cells.edgeOpen(tx, tz, dir, level),
          cellSolid: (ix, iz, level) => cells.cellSolid(ix, iz, level),
          roofed,
        }
      : null;
  }

  // --- der Ablauf ------------------------------------------------------------

  override update(dt: number, ctx: WorldContext): void {
    super.update(dt, ctx);
    const bots = this.bots;
    if (!bots) return;
    // Der erste Einsatz beginnt im ersten Bild: Beim Aufbau gibt es den
    // Regisseur der NPCs noch nicht.
    if (!this.started) {
      if (!this.director) return;
      this.startMission(false);
    }
    const feet = this.playerFeet(_feet);
    if (feet) {
      this.moving = feet.distanceTo(this.lastFeet) / Math.max(dt, 1e-3) > 1;
      this.lastFeet.copy(feet);
    }
    bots.update(dt, this.phase !== 'live');
    this.clock -= dt;
    this.alarmCall = Math.max(0, this.alarmCall - dt);
    switch (this.phase) {
      case 'brief':
        if (this.clock <= 0) {
          this.phase = 'live';
          this.announce('Los! Hol die Daten aus dem Serverraum im Nordosten');
          playTone({ type: 'triangle', from: 520, to: 780, duration: 0.25, gain: 0.05 });
        }
        break;
      case 'live':
        this.elapsed += dt;
        this.stepDownload(dt, feet);
        if (this.hasData && feet && inExit(feet.x, feet.z) && feet.y < 1) this.finish(true);
        break;
      case 'over':
        if (this.clock <= 0) this.startMission(true);
        break;
    }
    if (this.canDownloadHere(feet)) ctx.rig.useCandidate = true;
    this.drawHud();
    if (this.strips) this.strips.visible = !ctx.topDown;
  }

  private canDownloadHere(feet: THREE.Vector3 | null): boolean {
    if (this.phase !== 'live' || this.hasData || this.health <= 0 || !feet) return false;
    return (
      feet.y < 1 &&
      Math.hypot(feet.x - (OBJECTIVE.x + 0.5), feet.z - (OBJECTIVE.z - 0.2)) < DOWNLOAD_REACH
    );
  }

  /** **`A` zieht die Daten** am Hauptrechner — sonst gilt, was `A` überall tut. */
  protected override useForward(ctx: WorldContext): boolean {
    const feet = this.playerFeet(_feet);
    if (this.canDownloadHere(feet)) {
      if (this.download <= 0) {
        this.download = 0.0001;
        this.announce(`Daten werden gezogen … ${DOWNLOAD_TIME} s am Rechner bleiben`);
        playTone({ type: 'square', from: 660, to: 990, duration: 0.2, gain: 0.04 });
        // Der Rechner piept, und das hören die Wachen in der Nähe.
        this.raiseAlarm(feet!, 14, false);
      }
      return true;
    }
    return super.useForward(ctx);
  }

  private stepDownload(dt: number, feet: THREE.Vector3 | null): void {
    if (this.download <= 0) return;
    if (!this.canDownloadHere(feet)) {
      this.download = 0;
      this.announce('Abgebrochen. Zurück an den Rechner und nochmal A');
      return;
    }
    this.download += dt;
    if (this.download < DOWNLOAD_TIME) return;
    this.download = 0;
    this.hasData = true;
    this.announce('Daten gesichert! Zurück zum Lastenaufzug im Südwesten');
    playTone({ type: 'triangle', from: 600, to: 1200, duration: 0.4, gain: 0.05 });
    this.context?.refreshWorldMenu();
  }

  /** **Alarm**: Wachen in der Nähe laufen dorthin, wo der Spieler zuletzt war. */
  private raiseAlarm(at: THREE.Vector3, range: number, loud: boolean): void {
    if (!this.bots) return;
    for (const guard of this.bots.alive('defend')) {
      if (guard.target) continue;
      if (guard.npc.feet(_probe).distanceTo(at) > range) continue;
      guard.lastSeen = (guard.lastSeen ?? new THREE.Vector3()).copy(at);
      guard.lastSeenAge = 0;
    }
    if (!loud || this.alarm) return;
    this.alarm = true;
    this.announce('Alarm! Die Wachen wissen, wo du bist');
    // Die Sirene: zweimal auf und ab.
    playTone({ type: 'sawtooth', from: 440, to: 880, duration: 0.45, gain: 0.04 });
    setTimeout(
      () => playTone({ type: 'sawtooth', from: 880, to: 440, duration: 0.45, gain: 0.04 }),
      450,
    );
  }

  /** Eine Wache sieht den Spieler: Alarm, und die Nachbarn kommen mit (höchstens jede Sekunde). */
  private spotted(_bot: Bot, at: THREE.Vector3): void {
    if (this.phase !== 'live' || this.alarmCall > 0) return;
    this.alarmCall = 1;
    this.raiseAlarm(at, ALARM_RANGE, true);
  }

  /**
   * **Deckung suchen** — die nächste begehbare Kachel im Umkreis von sechs
   * Metern, von der aus man den Schützen nicht sieht (in Hockhöhe, also
   * hinter Kisten, Tanks und Ecken), und nicht direkt vor seiner Nase. Nur
   * auf Etage 0: Oben auf Galerie und Leitstand bleibt man stehen.
   */
  private findCover(bot: Bot, threat: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 | null {
    const grid = this.sightGrid();
    if (!grid) return null;
    const at = bot.npc.feet(_probe);
    if (at.y > 1) return null;
    const tx = Math.floor(at.x);
    const tz = Math.floor(at.z);
    const chest = { x: threat.x, y: threat.y + 1.1, z: threat.z };
    let best: [number, number] | null = null;
    let bestRange = Infinity;
    for (let dz = -6; dz <= 6; dz++)
      for (let dx = -6; dx <= 6; dx++) {
        const x = tx + dx;
        const z = tz + dz;
        const range = Math.hypot(dx, dz);
        if (range > 6 || range >= bestRange || !this.walkable.has(`${x},${z}`)) continue;
        if (Math.hypot(x + 0.5 - threat.x, z + 0.5 - threat.z) < 4) continue;
        if (canSee(grid, { x: x + 0.5, y: 1.1, z: z + 0.5 }, chest)) continue;
        best = [x, z];
        bestRange = range;
      }
    return best ? out.set(best[0] + 0.5, 0, best[1] + 0.5) : null;
  }

  private finish(won: boolean): void {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.clock = OVER_TIME;
    this.download = 0;
    if (won) {
      this.record.won++;
      this.record.best = Math.min(this.record.best, this.elapsed);
      this.result = `Einsatz geschafft in ${clockText(this.elapsed)}`;
      playTone({ type: 'triangle', from: 440, to: 880, duration: 0.6, gain: 0.05 });
    } else {
      this.record.lost++;
      this.result = 'Du bist gefallen. Einsatz gescheitert';
      playTone({ type: 'triangle', from: 440, to: 160, duration: 0.7, gain: 0.05 });
    }
    this.announce(`${this.result} · neuer Versuch in ${OVER_TIME} s`);
    this.context?.refreshWorldMenu();
  }

  /** **Ein neuer Einsatz**: Wachen neu auf ihre Runden, Spieler in den Aufzug. */
  private startMission(movePlayer: boolean): void {
    const ctx = this.context;
    const bots = this.bots;
    const director = this.director;
    if (!ctx || !bots || !director) return;
    this.started = true;
    this.phase = 'brief';
    this.clock = BRIEF_TIME;
    this.elapsed = 0;
    this.health = PLAYER_HEALTH;
    this.download = 0;
    this.hasData = false;
    this.alarm = false;
    this.result = '';
    bots.clear();
    director.clear();
    bots.skill = this.skill;
    const level = SKILLS[this.skill];
    const routes = GUARD_ROUTES.slice(0, level.guards);
    routes.forEach((route, index) => {
      const start = route[0]!;
      const npc = director.spawn({
        kind: shelfKind(GUARD_FIGURE),
        brain: 'errand',
        at: tileCentre(start),
        yaw: Math.random() * Math.PI * 2,
        speed: BOT_SPEED * 0.8,
        health: level.health,
      });
      if (!npc) return;
      const bot = bots.add(npc, 'defend', `Wache ${index + 1}`, null);
      bots.setPatrol(bot, route);
    });
    this.guards = routes.length;
    if (movePlayer) this.movePlayerTo(ctx, this.spawnPoint(), this.spawnYaw());
    this.announce(
      `Einsatz · ${routes.length} Wachen (${level.label}) · Daten im Serverraum holen, dann zurück zum Aufzug`,
    );
    ctx.refreshWorldMenu();
  }

  // --- Treffer ---------------------------------------------------------------

  private hurtPlayer(amount: number): void {
    if (this.health <= 0 || this.phase !== 'live') return;
    this.health = Math.max(0, this.health - amount);
    for (const side of ['left', 'right'] as const) this.context?.input.get(side)?.pulse(0.7, 70);
    playTone({ type: 'sawtooth', from: 240, to: 110, duration: 0.12, gain: 0.05 });
    if (this.health <= 0) this.finish(false);
  }

  private guardDown(bot: Bot): void {
    bot.npc.unbody(this.physics ?? undefined);
    const left = this.bots?.alive('defend').length ?? 0;
    this.announce(left > 0 ? `${bot.name} liegt · noch ${left}` : 'Alle Wachen liegen');
  }

  /**
   * **Die Kugel des Spielers**: Trifft sie eine Wache, zieht sie ab (Kopf
   * vierfach, `npc/npcHit.ts`); wer nicht fällt, geht vielleicht in Deckung.
   * Fliegt sie knapp vorbei, merkt die Wache es auch.
   */
  protected override bulletTravelled(
    from: THREE.Vector3,
    to: THREE.Vector3,
    damage?: number,
  ): boolean {
    const bots = this.bots;
    if (!bots) return super.bulletTravelled(from, to, damage);
    for (const bot of bots.list) {
      if (!bot.npc.alive) continue;
      const zone = bot.npc.zoneOf(from, to);
      if (!zone) continue;
      const shooter = this.playerFeet(_feet) ?? from;
      if (bot.npc.damage(damageFor(zone, damage))) this.guardDown(bot);
      else bots.underFire(bot, shooter);
      // Der Knall: Wer in der Nähe ist, weiß jetzt, wo geschossen wird.
      this.raiseAlarm(shooter, 12, this.phase === 'live');
      return true;
    }
    _segment.set(from, to);
    for (const bot of bots.list) {
      if (!bot.npc.alive) continue;
      const chest = bot.npc.feet(_probe);
      chest.y += 1.2;
      _segment.closestPointToPoint(chest, true, _closest);
      if (_closest.distanceToSquared(chest) < NEAR_MISS * NEAR_MISS)
        bots.underFire(bot, this.playerFeet(_feet) ?? from);
    }
    return false;
  }

  protected override worldReset(): void {
    this.startMission(true);
  }

  // --- die Tafel am Blick ------------------------------------------------------

  private mountHud(ctx: WorldContext): void {
    const hud = new TextPlane({
      width: 0.34,
      height: 0.075,
      title: '',
      body: '',
      accent: ACCENT,
      background: 'rgba(14, 16, 12, 0.6)',
      align: 'center',
    });
    hud.name = 'bunker-hud';
    hud.position.set(0, -0.3, -1);
    hud.material.depthTest = false;
    hud.material.depthWrite = false;
    hud.renderOrder = 60;
    hud.frustumCulled = false;
    hud.layers.set(LAYER_HUD);
    ctx.camera.add(hud);
    ctx.camera.layers.enable(LAYER_HUD);
    this.hud = hud;
    this.hudCamera = ctx.camera;
  }

  private drawHud(): void {
    const hud = this.hud;
    if (!hud || !this.bots) return;
    const left = this.bots.alive('defend').length;
    const title =
      this.phase === 'over'
        ? this.result
        : `♥ ${Math.ceil(this.health)}   Wachen ${left}/${this.guards}   ${clockText(this.elapsed)}`;
    let body: string;
    if (this.phase === 'brief')
      body = `Einstieg · ${SKILLS[this.skill].label} · gleich geht es los`;
    else if (this.phase === 'over') body = `Neuer Versuch in ${Math.ceil(this.clock)} s`;
    else if (this.download > 0)
      body = `Daten werden gezogen … ${(DOWNLOAD_TIME - this.download).toFixed(1)} s`;
    else if (this.hasData) body = 'Daten gesichert · zurück zum Lastenaufzug';
    else body = 'Ziel: Hauptrechner im Serverraum';
    if (this.alarm && this.phase === 'live') body += ' · ALARM';
    const accent =
      this.health <= 40 && this.phase === 'live'
        ? 0xff5a4a
        : this.alarm && this.phase === 'live'
          ? 0xffa53c
          : ACCENT;
    hud.setText(title, body, accent);
  }

  // --- das Menü -----------------------------------------------------------------

  override menu(): MenuEntry[] {
    return [this.gameMenu(), ...super.menu()];
  }

  private gameMenu(): MenuEntry {
    const ctx = this.context;
    const close = (): void => ctx?.menu.toggle(false);
    const order: Skill[] = ['easy', 'normal', 'hard', 'elite'];
    const best = Number.isFinite(this.record.best)
      ? ` · Bestzeit ${clockText(this.record.best)}`
      : '';
    return {
      id: 'bunker',
      label: 'Bunker',
      sub: `Geschafft ${this.record.won} · gescheitert ${this.record.lost}${best}`,
      icon: 'pistol',
      accent: ACCENT,
      children: [
        {
          id: 'bunker:restart',
          label: 'Einsatz neu starten',
          sub: 'Zurück in den Aufzug, volle Leben, alle Wachen auf ihren Runden',
          icon: 'reset',
          accent: ACCENT,
          run: () => {
            this.startMission(true);
            close();
          },
        },
        {
          id: 'bunker:skill',
          label: `Schwierigkeit: ${SKILLS[this.skill].label}`,
          sub: `${SKILLS[this.skill].guards} Wachen. Zielen, Reaktion, Leben und Deckung steigen mit der Stufe. Gilt ab dem nächsten Einsatz`,
          icon: 'npc',
          accent: ACCENT,
          run: () => {
            this.skill = order[(order.indexOf(this.skill) + 1) % order.length]!;
            ctx?.refreshWorldMenu();
          },
        },
        {
          id: 'bunker:help',
          label: 'So wird gespielt',
          sub:
            'Du startest im Lastenaufzug im Südwesten. Hol die Daten vom Hauptrechner im Serverraum im Nordosten: davorstellen, A bzw. E drücken und vier Sekunden bleiben. Dann zurück in den Aufzug. ' +
            'Wege: der Südkorridor, die Tankhalle mit Galerie und Leitstand oben, oder leise durch den Lüftungskanal hinter der Wachstube. ' +
            'Die Wachen gehen Streife. Sieht dich eine, gibt es Alarm und die anderen in der Nähe kommen. Unter Beschuss gehen sie in Deckung. ' +
            'Kopftreffer zählen vierfach. B/Y startet den Einsatz neu.',
          icon: 'sign',
          accent: ACCENT,
          run: close,
        },
      ],
    };
  }

  override dispose(ctx: WorldContext): void {
    this.bots?.dispose();
    this.bots = null;
    if (this.hud) {
      this.hud.removeFromParent();
      this.hud.dispose();
      this.hudCamera?.layers.disable(LAYER_HUD);
    }
    this.hud = null;
    this.hudCamera = null;
    this.strips?.geometry.dispose();
    (this.strips?.material as THREE.Material | undefined)?.dispose();
    this.strips = null;
    super.dispose(ctx);
    this.ceilingMaterial?.dispose();
    this.ceilingMaterial = null;
  }
}

const ACCENT = 0xc9d36a;
/** Die Wachen: der Schütze aus _Mystery Monthly_ 6. */
const GUARD_FIGURE = 'mystery-monthly-6/10-april-2026-marksman/characters/Marksman.glb';

const _feet = new THREE.Vector3();
const _probe = new THREE.Vector3();
const _segment = new THREE.Line3();
const _closest = new THREE.Vector3();

function tileCentre(at: TilePoint): THREE.Vector3 {
  return new THREE.Vector3(at.x + 0.5, (at.level ?? 0) * STOREY, at.z + 0.5);
}
