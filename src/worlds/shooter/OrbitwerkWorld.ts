import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { playTone } from '../../core/Audio';
import { kaykitModel } from '../../core/kaykitModel';
import { kaykitFitHeight } from '../../core/kaykitHeight';
import type { WorldContext } from '../../core/types';
import type { Handedness } from '../../core/XRInput';
import type { MenuEntry } from '../../ui/menu';
import { LAYER_HUD } from '../../ui/ScoreHud';
import { TextPlane } from '../../ui/TextPlane';
import { Burst } from '../effects/Burst';
import { findEffect, scaleEffect } from '../effects/effectKinds';
import type { ElementSpot } from '../elements/elementPlace';
import { FurnishedWorld } from '../grid/FurnishedWorld';
import type { GridPlan } from '../grid/gridPlan';
import type { PlanSolid, PlanSolidKind } from '../grid/solids';
import { damageFor } from '../npc/npcHit';
import { shelfKind } from '../npc/npcKinds';
import { buildStarDome, SPACE_COLOR } from '../haunting/world3d/spaceBackdrop';
import type { PlateTile } from '../shared/plateField';
import { ShooterBots, type Bot } from './ShooterBots';
import {
  BOMB_TIME,
  BOT_SPEED,
  DEFUSE_TIME,
  FREEZE_TIME,
  OVER_TIME,
  PLANT_TIME,
  PLAYER_HEALTH,
  ROUND_TIME,
  SKILLS,
  clockText,
  type Skill,
} from './shooterRules';
import {
  DEFENDER_POSTS,
  GROUND,
  OPEN,
  PLANT_SPOTS,
  SPAWNS,
  SPOTS,
  STOREY,
  isTall,
  mapWalls,
  orbitwerkPlan,
  plateAt,
  roofed,
  siteAt,
  siteCentre,
  type SiteId,
  type Team,
  type TilePoint,
} from './orbitwerkMap';

/**
 * **Orbitwerk** — ein taktischer Shooter auf einer eigenen Raumstation
 * (`orbitwerkMap.ts`), Nachfolger des _Wüstenhofs_.
 *
 * Gewünscht: _„Ich würde gerne zudem ein shooting spiel haben wollen wie bei
 * de dust 2"_ — dasselbe Genre, nicht dieselbe Karte — und danach _„statt
 * Wüste ein Weltraum-Shooter"_. Der Spieler greift mit zwei Bots an, fünf
 * Bots verteidigen. Eine Runde:
 *
 * 1. **Aufstellen** (`FREEZE_TIME`): alle im Lager, niemand läuft. Die
 *    Mitspieler sagen, welcher Platz der Plan ist (A oder B).
 * 2. **Kampf** (`ROUND_TIME`): Die Verteidiger beziehen ihre Posten — zwei je
 *    Platz, einer oben auf der Galerie — und rücken nach, wo ein Angreifer
 *    gesehen wird. Auf einem Sprengplatz legt `A` (am Schirm `E`) die
 *    Sprengladung, drei Sekunden lang ohne den Platz zu verlassen; ein
 *    Mitspieler, der ungestört auf dem Platz steht, legt sie auch.
 * 3. **Ladung liegt** (`BOMB_TIME`): Alle Verteidiger laufen hin; wer fünf
 *    Sekunden ungestört daneben steht, entschärft sie.
 * 4. **Entschieden**: Angreifer gewinnen mit dem Knall oder wenn alle
 *    Verteidiger liegen; Verteidiger, wenn alle Angreifer liegen, die Zeit
 *    ohne Ladung abläuft oder entschärft ist. Nach `OVER_TIME` geht es weiter.
 *
 * **Anzeige**: eine Tafel am Blick (Leben, Uhr, Gegner — an der Kamera wie
 * die Treffer-Zeilen des Schießstands, `ui/ScoreHud.LAYER_HUD`), Meldungen
 * über `announce`, und die Seite _Orbitwerk_ im einen Menü (Runde neu,
 * Schwierigkeit, Mitspieler, Spielstand). Die Pistole hängt am Gürtel wie im
 * Schießstand; Kopf zählt vierfach (`npc/npcHit.ts`).
 *
 * **Aussehen**: die Stationswände aus _Haunting_, Fenster ins All mit
 * Sternen und einem Planeten (`buildSpace`), Leuchtstreifen unter den Decken
 * (`buildLightStrips`, ein Zeichenaufruf, kein Licht). Die Zahl der Lichter
 * bleibt die der Welt und ändert sich zur Laufzeit nie (`performance.md`).
 */
export class OrbitwerkWorld extends FurnishedWorld {
  private bots: ShooterBots | null = null;
  private hud: TextPlane | null = null;
  private hudCamera: THREE.Camera | null = null;

  private phase: 'freeze' | 'live' | 'planted' | 'over' = 'freeze';
  private clock = FREEZE_TIME;
  private round = 0;
  private readonly score = { attack: 0, defend: 0 };
  private plan: SiteId = 'A';
  private result = '';
  private skill: Skill = 'normal';
  private allies = true;

  private health = PLAYER_HEALTH;
  private readonly lastFeet = new THREE.Vector3();
  private moving = false;
  private plant = 0;
  private plantSite: SiteId | null = null;
  private bombAt: THREE.Vector3 | null = null;
  private bombSite: SiteId | null = null;
  private bombView: THREE.Object3D | null = null;
  private bombBeep = 0;
  private defuse = 0;
  private defuseTold = false;
  private rotatedTo: SiteId | null = null;
  private blasts: Burst[] = [];
  /** Wie lange ein Mitspieler schon ungestört auf einem Platz steht. */
  private allyPlant = 0;
  private strips: THREE.Mesh | null = null;
  private ceilingMaterial: THREE.MeshStandardMaterial | null = null;

  protected override worldId(): string {
    return 'orbitwerk';
  }

  protected override editorTitle(): string {
    return 'Orbitwerk';
  }

  protected override layout(): GridPlan {
    return orbitwerkPlan();
  }

  /** Hier steht nichts außerhalb des Plans — die Bots planen auf ihm. */
  protected override navFromPlan(): boolean {
    return true;
  }

  protected override floorPlate(tile: PlateTile): string | null {
    return plateAt(tile.col, tile.row, tile.level);
  }

  /**
   * **Die Töne der Station aus _Haunting_** — vor allem der Boden: Die
   * Decken und der Boden von Galerie und Oberem Gang sind Bodenquader des
   * Plans (`orbitwerkMap.plateAt`), dunkles Stahlblau; die Läufe im Ton der
   * Türen.
   */
  protected override tint(): Partial<Record<PlanSolidKind, number>> {
    return { floor: 0x3a4b58, wall: 0x8b9099, wood: 0x4c6370, door: 0x536d7b };
  }

  /**
   * **Die Decken leuchten ein wenig selbst.** Ihre Unterseite sieht kein
   * Richtungslicht, nur den dunklen Boden der Halbkugel — sie wäre schwarz
   * wie das All dahinter, und ein Gang sähe aus wie ein Graben. Ein eigenes
   * Material mit etwas Eigenleuchten, kein Licht mehr in der Szene.
   */
  protected override solidMaterial(solid: PlanSolid): THREE.Material {
    if (solid.kind !== 'floor' || (solid.level ?? 0) < 1) return super.solidMaterial(solid);
    this.ceilingMaterial ??= new THREE.MeshStandardMaterial({
      color: 0x5d6976,
      emissive: 0x2a323c,
      roughness: 0.85,
      metalness: 0.2,
    });
    return this.ceilingMaterial;
  }

  /** Das All hinter den Fenstern — dasselbe Nachtblau wie in _Haunting_. */
  protected override skyColor(): number {
    return SPACE_COLOR;
  }

  /** Kein Horizont: Draußen ist nichts. */
  protected override horizonColor(): number | null {
    return null;
  }

  protected override welcome(): string {
    return 'Orbitwerk · Pistole am Gürtel · auf Platz A oder B legt A die Sprengladung · Menü → Orbitwerk';
  }

  protected override beltLoadout(): ReadonlyArray<readonly [string, Handedness]> {
    return [['pistol', 'right']];
  }

  protected override spawnPoint(): THREE.Vector3 {
    return tileCentre(SPAWNS.attack[0]!);
  }

  /** Nach Norden, aus dem Hangar in die Station. */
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
    this.buildSpace();
    this.buildLightStrips();
  }

  /**
   * **Das All um die Station** — die Sternenkugel aus _Haunting_
   * (`buildStarDome`) und ein Planet im Südwesten, den man aus dem
   * Fernsichtgang, der Reaktorhalle und dem Hangar sieht. Der Planet ist eine
   * Kugel mit fest eingerechneter Beleuchtung (Eckfarben, kein Licht) und
   * einem Dunstring — zusammen zwei Zeichenaufrufe mehr als die Sterne.
   */
  private buildSpace(): void {
    const g = GROUND;
    const space = buildStarDome(g.x + g.w / 2, g.z + g.d / 2, 7);
    space.name = 'orbitwerk-space';
    const planet = new THREE.SphereGeometry(70, 48, 24);
    const sun = new THREE.Vector3(0.8, 0.35, 0.5).normalize();
    const day = new THREE.Color(0x5fa0d8);
    const dusk = new THREE.Color(0x2c4a7a);
    const night = new THREE.Color(0x070d1c);
    const band = new THREE.Color(0xd7e7f5);
    const colors: number[] = [];
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    const normals = planet.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) {
      n.fromBufferAttribute(normals, i);
      const light = n.dot(sun);
      if (light > 0.15) c.copy(dusk).lerp(day, Math.min(1, (light - 0.15) / 0.6));
      else c.copy(night).lerp(dusk, Math.max(0, (light + 0.25) / 0.4));
      // Wolkenbänder: ein paar helle Streifen nach Breite, nur auf der Tagseite.
      const cloud = Math.max(0, Math.sin(n.y * 9 + Math.sin(n.x * 4) * 1.5));
      c.lerp(band, cloud * cloud * 0.35 * Math.max(0, light));
      colors.push(c.r, c.g, c.b);
    }
    planet.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const ball = new THREE.Mesh(
      planet,
      new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }),
    );
    ball.name = 'orbitwerk-planet';
    // Von der Mitte der Station aus im Südwesten, etwas unter dem Horizont.
    ball.position.set(-170, -25, 150);
    ball.renderOrder = 3;
    const haze = new THREE.Mesh(
      new THREE.SphereGeometry(74, 48, 24),
      new THREE.MeshBasicMaterial({
        color: 0x6fb6ff,
        transparent: true,
        opacity: 0.16,
        side: THREE.BackSide,
        fog: false,
        toneMapped: false,
        depthWrite: false,
      }),
    );
    haze.name = 'orbitwerk-haze';
    haze.position.copy(ball.position);
    haze.renderOrder = 4;
    space.add(ball, haze);
    space.updateMatrixWorld(true);
    space.matrixAutoUpdate = false;
    for (const child of space.children) child.matrixAutoUpdate = false;
    this.root.add(space);
  }

  /**
   * **Leuchtstreifen unter den Decken** — je Raum einer längs seiner
   * längeren Seite (in breiten Räumen zwei), knapp unter der Decke, in den
   * hohen Räumen unter der hohen. Alle in **einem** Netz mit einem
   * unbeleuchteten Material: ein Zeichenaufruf, und kein Licht mehr in der
   * Szene.
   */
  private buildLightStrips(): void {
    const parts: THREE.BufferGeometry[] = [];
    for (const rect of OPEN) {
      if (rect.w < 2 || rect.d < 2) continue;
      const tall = isTall(rect.x, rect.z);
      // Unter der Decke: Ihr Quader ist 0,30 m dick und endet oben auf der Etage.
      const y = (tall ? 2 * STOREY : STOREY) - 0.33;
      const alongX = rect.w >= rect.d;
      const length = (alongX ? rect.w : rect.d) - 0.8;
      const lanes = (alongX ? rect.d : rect.w) >= 6 ? [-0.25, 0.25] : [0];
      for (const lane of lanes) {
        const strip = new THREE.BoxGeometry(alongX ? length : 0.14, 0.04, alongX ? 0.14 : length);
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
      new THREE.MeshBasicMaterial({ color: 0xc8f4ff, toneMapped: false }),
    );
    strips.name = 'orbitwerk-light-strips';
    strips.updateMatrixWorld(true);
    strips.matrixAutoUpdate = false;
    this.root.add(strips);
    this.strips = strips;
  }

  /** Die Möbel, die Wände aus dem Regal, die Bots — und die erste Runde. */
  protected override buildProps(): void {
    this.furnishSpots();
    const ctx = this.context;
    if (!ctx) return;
    for (const wall of mapWalls())
      void this.placeModel(wall.path, new THREE.Vector3(wall.x, wall.y, wall.z), wall.yaw);
    this.bots = new ShooterBots(
      {
        grid: () => {
          const cells = this.cellGrid();
          return cells
            ? {
                edgeOpen: (tx, tz, dir, level) => cells.edgeOpen(tx, tz, dir, level),
                cellSolid: (ix, iz, level) => cells.cellSolid(ix, iz, level),
                roofed,
              }
            : null;
        },
        player: (target) => (this.health > 0 ? this.playerFeet(target) : null),
        playerMoving: () => this.moving,
        hurtPlayer: (amount) => this.hurtPlayer(amount),
        fallen: (bot, by) => this.botFallen(bot, by),
        spotted: (_bot, at) => this.spotted(at),
        ear: (target) => (this.context ? this.context.camera.getWorldPosition(target) : null),
      },
      this.root,
    );
    this.mountHud(ctx);
  }

  // --- der Ablauf ------------------------------------------------------------

  override update(dt: number, ctx: WorldContext): void {
    super.update(dt, ctx);
    const bots = this.bots;
    if (!bots) return;
    // **Die erste Runde beginnt im ersten Bild** — beim Aufbau gibt es den
    // Regisseur der NPCs noch nicht, und eine Runde ohne Verteidiger wäre
    // sofort gewonnen.
    if (this.round === 0) {
      if (!this.director) return;
      this.startRound(false);
    }
    const feet = this.playerFeet(_feet);
    if (feet) {
      this.moving = feet.distanceTo(this.lastFeet) / Math.max(dt, 1e-3) > 1;
      this.lastFeet.copy(feet);
    }
    bots.update(dt, this.phase === 'freeze' || this.phase === 'over');
    this.clock -= dt;
    this.stepPhase(dt, feet);
    this.stepBlasts(dt);
    // **`A` gehört dem Legen**, solange man auf einem Platz steht — sonst
    // spränge man (`PlayerRig.useCandidate`).
    if (this.canPlantHere(feet)) ctx.rig.useCandidate = true;
    if (this.phase === 'live' && this.plant <= 0) this.stepAllyPlant(dt);
    this.drawHud();
    // Von oben ist die Decke aufgeschnitten (`core/cutaway.ts`) — dann
    // hingen die Leuchtstreifen frei im Bild.
    if (this.strips) this.strips.visible = !ctx.topDown;
  }

  private stepPhase(dt: number, feet: THREE.Vector3 | null): void {
    const bots = this.bots!;
    switch (this.phase) {
      case 'freeze':
        if (this.clock <= 0) {
          this.phase = 'live';
          this.clock = ROUND_TIME;
          this.announce(`Los! Plan: Platz ${this.plan}`);
          playTone({ type: 'triangle', from: 520, to: 780, duration: 0.25, gain: 0.05 });
        }
        return;
      case 'live':
        this.stepPlant(dt, feet);
        if (this.phase !== 'live') return;
        if (bots.alive('defend').length === 0) this.end('attack', 'Alle Verteidiger liegen');
        else if (this.health <= 0 && bots.alive('attack').length === 0)
          this.end('defend', 'Alle Angreifer liegen');
        else if (this.clock <= 0) this.end('defend', 'Die Zeit ist um');
        return;
      case 'planted':
        this.stepBomb(dt);
        return;
      case 'over':
        if (this.clock <= 0) this.startRound(true);
        return;
    }
  }

  /** Ob `A` hier die Sprengladung legen würde. */
  private canPlantHere(feet: THREE.Vector3 | null): boolean {
    return this.phase === 'live' && this.health > 0 && !!feet && siteAt(feet.x, feet.z) !== null;
  }

  /**
   * **`A` legt** — auf einem Platz, in der Kampfphase. Sonst gilt, was `A`
   * überall tut.
   */
  protected override useForward(ctx: WorldContext): boolean {
    const feet = this.playerFeet(_feet);
    if (this.canPlantHere(feet)) {
      if (this.plant <= 0) {
        this.plant = 0.0001;
        this.plantSite = siteAt(feet!.x, feet!.z);
        this.announce(
          `Sprengladung wird gelegt … ${PLANT_TIME} s auf Platz ${this.plantSite} bleiben`,
        );
      }
      return true;
    }
    return super.useForward(ctx);
  }

  /** Das Legen läuft, solange man auf demselben Platz bleibt. */
  private stepPlant(dt: number, feet: THREE.Vector3 | null): void {
    if (this.plant <= 0) return;
    const here = feet ? siteAt(feet.x, feet.z) : null;
    if (this.health <= 0 || here !== this.plantSite) {
      this.plant = 0;
      this.announce('Legen abgebrochen — zurück auf den Platz und nochmal A');
      return;
    }
    this.plant += dt;
    if (this.plant < PLANT_TIME || !feet) return;
    this.plant = 0;
    this.placeBomb(feet.clone(), here!);
  }

  /**
   * **Ein Mitspieler legt** — wer ungestört (kein Gegner im Visier) unten auf
   * einem Platz steht, legt die Ladung nach derselben Zeit wie der Spieler.
   * Damit ist die Runde nicht verloren, nur weil der Spieler gefallen ist.
   */
  private stepAllyPlant(dt: number): void {
    const planter = this.bots!.alive('attack').find((bot) => {
      if (bot.target) return false;
      const at = bot.npc.feet(_probe);
      return at.y < 0.5 && siteAt(at.x, at.z) !== null;
    });
    if (!planter) {
      this.allyPlant = 0;
      return;
    }
    if (this.allyPlant === 0) this.announce(`${planter.name} legt die Sprengladung …`);
    this.allyPlant += dt;
    if (this.allyPlant < PLANT_TIME) return;
    this.allyPlant = 0;
    const at = planter.npc.feet(new THREE.Vector3()).setY(0);
    this.placeBomb(at, siteAt(at.x, at.z)!);
  }

  private placeBomb(at: THREE.Vector3, site: SiteId): void {
    this.phase = 'planted';
    this.clock = BOMB_TIME;
    this.bombAt = at;
    this.bombSite = site;
    this.bombBeep = 0;
    this.defuse = 0;
    this.defuseTold = false;
    this.announce(`Sprengladung liegt am ${SITE_NAME[site]} — ${BOMB_TIME} s halten!`);
    playTone({ type: 'square', from: 900, to: 900, duration: 0.15, gain: 0.05 });
    // Alle Verteidiger zur Ladung, die Mitspieler daneben in Deckung.
    for (const bot of this.bots!.list) {
      bot.goal = at.clone();
      bot.reach = bot.team === 'defend' ? 0.9 : 3;
    }
    void this.showBomb(at);
  }

  /** Das Bild der Ladung — ein Rohmodell nur zum Ansehen, ohne Körper. */
  private async showBomb(at: THREE.Vector3): Promise<void> {
    const round = this.round;
    const model = await kaykitModel(BOMB_MODEL);
    if (!model || round !== this.round || !this.bombAt) return;
    const view = kaykitFitHeight(model, 0.35);
    view.position.copy(at);
    this.root.add(view);
    this.bombView = view;
  }

  /** Piepen, Entschärfen, Knall. */
  private stepBomb(dt: number): void {
    const bomb = this.bombAt!;
    this.bombBeep -= dt;
    if (this.bombBeep <= 0) {
      this.bombBeep = this.clock > 10 ? 1 : this.clock > 4 ? 0.5 : 0.25;
      playTone({ type: 'sine', from: 1400, to: 1400, duration: 0.06, gain: 0.03 });
    }
    // Wer ungestört neben der Ladung steht, entschärft — einer reicht.
    const defuser = this.bots!.alive('defend').find(
      (bot) => !bot.target && bot.npc.feet(_probe).distanceTo(bomb) < 1.5,
    );
    if (defuser) {
      if (!this.defuseTold) this.announce(`${defuser.name} entschärft die Sprengladung!`);
      this.defuseTold = true;
      this.defuse += dt;
      if (this.defuse >= DEFUSE_TIME) {
        this.end('defend', 'Die Sprengladung ist entschärft');
        return;
      }
    } else this.defuse = 0;
    if (this.clock <= 0) this.explode(bomb);
  }

  private explode(at: THREE.Vector3): void {
    // **Ohne Blitzlicht** (`flash: 0`): Ein Licht mehr übersetzte alle Shader
    // neu (`performance.md`, Fallen).
    const kind = { ...scaleEffect(findEffect('blast'), 3), flash: 0 };
    const burst = new Burst(kind, at.clone().setY(0.5), 0);
    this.root.add(burst);
    this.blasts.push(burst);
    playTone({ type: 'sawtooth', from: 120, to: 30, duration: 0.9, gain: 0.09 });
    // Wer zu nah steht, fällt mit.
    for (const bot of this.bots!.list)
      if (bot.npc.alive && bot.npc.feet(_probe).distanceTo(at) < 6)
        if (bot.npc.damage(500)) bot.npc.unbody();
    const feet = this.playerFeet(_feet);
    if (feet && feet.distanceTo(at) < 6) this.health = 0;
    this.end('attack', `Der ${SITE_NAME[this.bombSite ?? 'A']} ist hochgegangen`);
  }

  private stepBlasts(dt: number): void {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const burst = this.blasts[i]!;
      if (burst.update(dt)) continue;
      burst.removeFromParent();
      burst.dispose();
      this.blasts.splice(i, 1);
    }
  }

  /** Die Runde ist entschieden. */
  private end(winner: Team, why: string): void {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.clock = OVER_TIME;
    this.plant = 0;
    this.score[winner]++;
    const side = winner === 'attack' ? 'Angreifer' : 'Verteidiger';
    this.result = `${why} — ${side} gewinnen`;
    this.announce(
      `${this.result} · ${this.score.attack} : ${this.score.defend} · nächste Runde in ${OVER_TIME} s`,
    );
    playTone(
      winner === 'attack'
        ? { type: 'triangle', from: 440, to: 880, duration: 0.5, gain: 0.05 }
        : { type: 'triangle', from: 440, to: 180, duration: 0.6, gain: 0.05 },
    );
    this.context?.refreshWorldMenu();
  }

  /**
   * **Eine neue Runde** — alle Bots weg und neu, der Spieler zurück ins
   * Lager, volle Leben, ein neuer Plan.
   */
  private startRound(movePlayer: boolean): void {
    const ctx = this.context;
    const bots = this.bots;
    const director = this.director;
    if (!ctx || !bots || !director) return;
    this.round++;
    this.phase = 'freeze';
    this.clock = FREEZE_TIME;
    this.result = '';
    this.health = PLAYER_HEALTH;
    this.plant = 0;
    this.allyPlant = 0;
    this.bombAt = null;
    this.bombSite = null;
    this.defuse = 0;
    this.rotatedTo = null;
    this.bombView?.removeFromParent();
    this.bombView = null;
    this.plan = Math.random() < 0.5 ? 'A' : 'B';
    bots.clear();
    director.clear();
    bots.skill = this.skill;

    DEFENDER_POSTS.forEach((post, index) => {
      const at = SPAWNS.defend[index]!;
      const npc = director.spawn({
        kind: shelfKind(DEFENDER_FIGURE),
        brain: 'errand',
        at: tileCentre(at),
        yaw: Math.PI,
        speed: BOT_SPEED,
      });
      if (npc) bots.add(npc, 'defend', `Wache ${index + 1}`, post);
    });
    if (this.allies) {
      const spots = PLANT_SPOTS[this.plan];
      [1, 2].forEach((slot, index) => {
        const npc = director.spawn({
          kind: shelfKind(ALLY_FIGURE),
          brain: 'errand',
          at: tileCentre(SPAWNS.attack[slot]!),
          yaw: 0,
          speed: BOT_SPEED,
        });
        if (!npc) return;
        const bot = bots.add(npc, 'attack', `Mitspieler ${index + 1}`, null);
        bot.goal = tileCentre(spots[index % spots.length]!);
        bot.reach = 1.2;
      });
    }
    if (movePlayer) this.movePlayerTo(ctx, this.spawnPoint(), this.spawnYaw());
    this.announce(
      `Runde ${this.round} · ${this.score.attack} : ${this.score.defend} · Plan: Platz ${this.plan}` +
        (this.allies ? ' · zwei Mitspieler kommen mit' : ''),
    );
    ctx.refreshWorldMenu();
  }

  // --- Treffer ---------------------------------------------------------------

  private hurtPlayer(amount: number): void {
    if (this.health <= 0 || this.phase === 'over') return;
    this.health = Math.max(0, this.health - amount);
    const ctx = this.context;
    for (const side of ['left', 'right'] as const) ctx?.input.get(side)?.pulse(0.7, 70);
    playTone({ type: 'sawtooth', from: 240, to: 110, duration: 0.12, gain: 0.05 });
    if (this.health > 0) return;
    // Leben die Mitspieler noch, geht die Runde ohne den Spieler weiter.
    if (this.bots && this.bots.alive('attack').length > 0)
      this.announce('Du bist gefallen — die Mitspieler machen weiter');
    else this.end('defend', 'Du bist gefallen');
  }

  private botFallen(bot: Bot, by: Bot): void {
    bot.npc.unbody(this.physics ?? undefined);
    this.announce(`${by.name} hat ${bot.name} ausgeschaltet`);
  }

  /**
   * **Die Verteidiger rücken nach**: Wird ein Angreifer nahe einem Platz
   * gesehen, laufen der Posten der Mitte und einer vom anderen Platz dorthin
   * — einmal je Runde und Platz.
   */
  private spotted(at: THREE.Vector3): void {
    if (this.phase !== 'live' || !this.bots) return;
    const site = (['A', 'B'] as const).find((id) => {
      const c = siteCentre(id);
      return Math.hypot(c.x - at.x, c.z - at.z) < 14;
    });
    if (!site || this.rotatedTo === site) return;
    this.rotatedTo = site;
    const other: SiteId = site === 'A' ? 'B' : 'A';
    const centre = siteCentre(site);
    const helpers = this.bots
      .alive('defend')
      .filter((bot) => {
        const post = DEFENDER_POSTS[Number(bot.name.slice(-1)) - 1];
        return post?.site === 'mid' || post?.site === other;
      })
      .slice(0, 2);
    helpers.forEach((bot, index) => {
      bot.goal = new THREE.Vector3(centre.x + (index ? 1 : -1), 0, centre.z + 1);
      bot.reach = 1.2;
    });
  }

  /**
   * **Die Kugel des Spielers** — trifft nur Verteidiger. Die Mitspieler
   * lässt sie durch: Wer in der Brille an einem Mitspieler vorbeischießt,
   * soll ihn nicht umlegen.
   */
  protected override bulletTravelled(
    from: THREE.Vector3,
    to: THREE.Vector3,
    damage?: number,
  ): boolean {
    const bots = this.bots;
    if (!bots) return super.bulletTravelled(from, to, damage);
    for (const bot of bots.list) {
      if (bot.team !== 'defend') continue;
      const zone = bot.npc.zoneOf(from, to);
      if (!zone) continue;
      if (bot.npc.damage(damageFor(zone, damage))) {
        bot.npc.unbody(this.physics ?? undefined);
        this.announce(zone === 'head' ? `${bot.name}: Kopftreffer` : `${bot.name} liegt`);
      } else {
        // Getroffen, aber nicht gefallen: Er weiß jetzt, woher es kam.
        bot.lastSeen = from.clone().setY(0);
        bot.lastSeenAge = 0;
      }
      return true;
    }
    return false;
  }

  /** `B`/`Y`: die Runde von vorn. */
  protected override worldReset(): void {
    this.startRound(true);
  }

  // --- die Tafel am Blick ------------------------------------------------------

  private mountHud(ctx: WorldContext): void {
    const hud = new TextPlane({
      width: 0.34,
      height: 0.075,
      title: '',
      body: '',
      accent: 0x7fe3ff,
      background: 'rgba(6, 14, 28, 0.6)',
      align: 'center',
    });
    hud.name = 'orbitwerk-hud';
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
    const foes = this.bots.alive('defend').length;
    const friends = this.bots.alive('attack').length + (this.health > 0 ? 1 : 0);
    const title =
      this.phase === 'over'
        ? `${this.score.attack} : ${this.score.defend}`
        : `♥ ${Math.ceil(this.health)}   ${clockText(this.clock)}`;
    let body: string;
    if (this.phase === 'freeze')
      body = `Runde ${this.round} · Plan: Platz ${this.plan} · gleich geht's los`;
    else if (this.phase === 'over') body = this.result;
    else if (this.plant > 0)
      body = `Ladung wird gelegt … ${(PLANT_TIME - this.plant).toFixed(1)} s`;
    else if (this.allyPlant > 0)
      body = `Mitspieler legt … ${(PLANT_TIME - this.allyPlant).toFixed(1)} s`;
    else if (this.phase === 'planted')
      body = `Ladung auf ${this.bombSite}${this.defuse > 0 ? ' · wird entschärft!' : ''} · Gegner ${foes} · ihr ${friends}`;
    else body = `Plan ${this.plan} · Gegner ${foes}/5 · ihr ${friends}`;
    const accent =
      this.health <= 40 && this.phase !== 'over'
        ? 0xff5a4a
        : this.phase === 'planted'
          ? 0xff9a3c
          : 0x7fe3ff;
    hud.setText(title, body, accent);
  }

  // --- das Menü -----------------------------------------------------------------

  override menu(): MenuEntry[] {
    return [this.gameMenu(), ...super.menu()];
  }

  /** **Die Seite _Orbitwerk_** im einen Menü — Runde, Schwierigkeit, Mitspieler. */
  private gameMenu(): MenuEntry {
    const ctx = this.context;
    const close = (): void => ctx?.menu.toggle(false);
    const refresh = (): void => ctx?.refreshWorldMenu();
    const order: Skill[] = ['easy', 'normal', 'hard'];
    return {
      id: 'orbitwerk',
      label: 'Orbitwerk',
      sub: `Runde ${this.round} · Angreifer ${this.score.attack} : ${this.score.defend} Verteidiger`,
      icon: 'pistol',
      accent: ACCENT,
      children: [
        {
          id: 'orbitwerk:restart',
          label: 'Runde neu starten',
          sub: 'Alle zurück ins Lager, volle Leben, neuer Plan',
          icon: 'reset',
          accent: ACCENT,
          run: () => {
            this.startRound(true);
            close();
          },
        },
        {
          id: 'orbitwerk:skill',
          label: `Gegner: ${SKILLS[this.skill].label}`,
          sub: 'Wie gut die Bots zielen und wie schnell sie reagieren',
          icon: 'npc',
          accent: ACCENT,
          run: () => {
            this.skill = order[(order.indexOf(this.skill) + 1) % order.length]!;
            if (this.bots) this.bots.skill = this.skill;
            refresh();
          },
        },
        {
          id: 'orbitwerk:allies',
          label: 'Zwei Mitspieler',
          sub: 'Ab der nächsten Runde — ohne sie greifst du allein an',
          icon: 'npc',
          accent: ACCENT,
          checked: this.allies,
          run: () => {
            this.allies = !this.allies;
            refresh();
          },
        },
        {
          id: 'orbitwerk:score',
          label: 'Spielstand auf 0 : 0',
          sub: `Jetzt ${this.score.attack} : ${this.score.defend}`,
          icon: 'stopwatch',
          accent: ACCENT,
          run: () => {
            this.score.attack = 0;
            this.score.defend = 0;
            this.round = 0;
            this.startRound(true);
            close();
          },
        },
        {
          id: 'orbitwerk:help',
          label: 'So wird gespielt',
          sub:
            'Du greifst vom Hangar aus an. In der Reaktorhalle (A) oder im Rechenkern (B) legt A bzw. E die Sprengladung — 3 s auf dem Platz bleiben; deine Mitspieler legen auch. ' +
            'Gewonnen: die Ladung geht hoch oder alle fünf Verteidiger liegen. Verloren: alle Angreifer liegen, die Zeit läuft ab oder sie entschärfen. ' +
            'Wege: im Westen der Fernsichtgang an den Fenstern entlang nach A, durch das Schott der Mitte in die Zentralhalle, die Rampe hinauf auf die Galerie und durch den Oberen Gang nach A, im Osten die Wartungsschächte nach B. ' +
            'Kopftreffer zählen vierfach. B/Y startet die Runde neu.',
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
    for (const burst of this.blasts) burst.dispose();
    this.blasts = [];
    this.bombView = null;
    this.strips?.geometry.dispose();
    (this.strips?.material as THREE.Material | undefined)?.dispose();
    this.strips = null;
    super.dispose(ctx);
    this.ceilingMaterial?.dispose();
    this.ceilingMaterial = null;
  }
}

const ACCENT = 0x65c8e5;
/** Die Verteidiger: der Roboter aus _Mystery Monthly_ 4 (in _Haunting_ das Monster). */
const DEFENDER_FIGURE = 'mystery-monthly-4/12-june-2024-robot/characters/Robot_Two.glb';
/** Die Mitspieler: der Space Ranger aus demselben Paket (in _Haunting_ der Techniker). */
const ALLY_FIGURE = 'mystery-monthly-4/7-january-2024-space-ranger/character/SpaceRanger.glb';
/** Die Sprengladung: das Dynamit aus _Block Bits_. */
const BOMB_MODEL = 'block-bits/dynamite.glb';
/** Wie die Plätze in den Meldungen heißen. */
const SITE_NAME: Readonly<Record<SiteId, string>> = { A: 'Reaktor (A)', B: 'Rechenkern (B)' };

const _feet = new THREE.Vector3();
const _probe = new THREE.Vector3();

/** Die Mitte einer Kachel, auf ihrer Etage (Galerie: 2,80 m). */
function tileCentre(at: TilePoint): THREE.Vector3 {
  return new THREE.Vector3(at.x + 0.5, (at.level ?? 0) * STOREY, at.z + 0.5);
}
