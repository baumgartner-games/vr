import * as THREE from 'three';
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
import { damageFor } from '../npc/npcHit';
import { shelfKind } from '../npc/npcKinds';
import { createSky } from '../shared/environment';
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
  SPAWNS,
  SPOTS,
  mapWalls,
  plateAt,
  roofed,
  siteAt,
  siteCentre,
  type SiteId,
  type Team,
  type TilePoint,
  wuestenhofPlan,
} from './wuestenhofMap';

/**
 * **Wüstenhof** — ein taktischer Shooter in einer eigenen kleinen
 * Wüstenstadt (`wuestenhofMap.ts`).
 *
 * Gewünscht: _„Ich würde gerne zudem ein shooting spiel haben wollen wie bei
 * de dust 2"_ — dasselbe Genre, nicht dieselbe Karte. Der Spieler greift mit
 * zwei Bots an, fünf Bots verteidigen. Eine Runde:
 *
 * 1. **Aufstellen** (`FREEZE_TIME`): alle im Lager, niemand läuft. Die
 *    Mitspieler sagen, welcher Platz der Plan ist (A oder B).
 * 2. **Kampf** (`ROUND_TIME`): Die Verteidiger beziehen ihre Posten — zwei je
 *    Platz, einer am Torplatz — und rücken nach, wo ein Angreifer
 *    gesehen wird. Auf einem Sprengplatz legt `A` (am Schirm `E`) die Bombe,
 *    drei Sekunden lang ohne den Platz zu verlassen.
 * 3. **Bombe liegt** (`BOMB_TIME`): Alle Verteidiger laufen zur Bombe; wer
 *    fünf Sekunden ungestört daneben steht, entschärft sie.
 * 4. **Entschieden**: Angreifer gewinnen mit dem Knall oder wenn alle
 *    Verteidiger liegen; Verteidiger, wenn der Spieler fällt, die Zeit ohne
 *    Bombe abläuft oder entschärft ist. Nach `OVER_TIME` geht es weiter.
 *
 * **Anzeige**: eine Tafel am Blick (Leben, Uhr, Gegner — an der Kamera wie
 * die Treffer-Zeilen des Schießstands, `ui/ScoreHud.LAYER_HUD`), Meldungen
 * über `announce`, und die Seite _Wüstenhof_ im einen Menü (Runde neu,
 * Schwierigkeit, Mitspieler, Spielstand). Die Pistole hängt am Gürtel wie im
 * Schießstand; Kopf zählt vierfach (`npc/npcHit.ts`).
 */
export class WuestenhofWorld extends FurnishedWorld {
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

  protected override worldId(): string {
    return 'wuestenhof';
  }

  protected override editorTitle(): string {
    return 'Wüstenhof';
  }

  protected override layout(): GridPlan {
    return wuestenhofPlan();
  }

  /** Hier steht nichts außerhalb des Plans — die Bots planen auf ihm. */
  protected override navFromPlan(): boolean {
    return true;
  }

  protected override floorPlate(tile: PlateTile): string | null {
    return plateAt(tile.col, tile.row, tile.level);
  }

  protected override skyColor(): number {
    return 0xf3dcb0;
  }

  protected override welcome(): string {
    return 'Wüstenhof · Pistole am Gürtel · auf Platz A oder B legt A die Bombe · Menü → Wüstenhof';
  }

  protected override beltLoadout(): ReadonlyArray<readonly [string, Handedness]> {
    return [['pistol', 'right']];
  }

  protected override spawnPoint(): THREE.Vector3 {
    return tileCentre(SPAWNS.attack[0]!);
  }

  /** Nach Norden, zur Stadt. */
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
    this.root.add(createSky(0xe7b77a, 0xfbeed2));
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
    this.drawHud();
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

  /** Ob `A` hier die Bombe legen würde. */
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
        this.announce(`Bombe wird gelegt … ${PLANT_TIME} s auf Platz ${this.plantSite} bleiben`);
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

  private placeBomb(at: THREE.Vector3, site: SiteId): void {
    this.phase = 'planted';
    this.clock = BOMB_TIME;
    this.bombAt = at;
    this.bombSite = site;
    this.bombBeep = 0;
    this.defuse = 0;
    this.defuseTold = false;
    this.announce(`Bombe liegt auf Platz ${site} — ${BOMB_TIME} s halten!`);
    playTone({ type: 'square', from: 900, to: 900, duration: 0.15, gain: 0.05 });
    // Alle Verteidiger zur Bombe, die Mitspieler daneben in Deckung.
    for (const bot of this.bots!.list) {
      bot.goal = at.clone();
      bot.reach = bot.team === 'defend' ? 0.9 : 3;
    }
    void this.showBomb(at);
  }

  /** Das Bild der Bombe — ein Rohmodell nur zum Ansehen, ohne Körper. */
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
    if (this.health <= 0) return;
    // Wer ungestört neben der Bombe steht, entschärft — einer reicht.
    const defuser = this.bots!.alive('defend').find(
      (bot) => !bot.target && bot.npc.feet(_probe).distanceTo(bomb) < 1.5,
    );
    if (defuser) {
      if (!this.defuseTold) this.announce(`${defuser.name} entschärft die Bombe!`);
      this.defuseTold = true;
      this.defuse += dt;
      if (this.defuse >= DEFUSE_TIME) {
        this.end('defend', 'Die Bombe ist entschärft');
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
    this.end('attack', `Die Bombe auf Platz ${this.bombSite} ist hochgegangen`);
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
      const centre = siteCentre(this.plan);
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
        bot.goal = new THREE.Vector3(centre.x + (index ? 1.5 : -1.5), 0, centre.z);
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
    this.end('defend', 'Du bist gefallen');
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
      accent: 0xffc857,
      background: 'rgba(30, 20, 8, 0.55)',
      align: 'center',
    });
    hud.name = 'wuestenhof-hud';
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
    else if (this.plant > 0) body = `Bombe wird gelegt … ${(PLANT_TIME - this.plant).toFixed(1)} s`;
    else if (this.phase === 'planted')
      body = `Bombe auf ${this.bombSite}${this.defuse > 0 ? ' · wird entschärft!' : ''} · Gegner ${foes} · ihr ${friends}`;
    else body = `Plan ${this.plan} · Gegner ${foes}/5 · ihr ${friends}`;
    const accent =
      this.health <= 40 && this.phase !== 'over'
        ? 0xff5a4a
        : this.phase === 'planted'
          ? 0xff9a3c
          : 0xffc857;
    hud.setText(title, body, accent);
  }

  // --- das Menü -----------------------------------------------------------------

  override menu(): MenuEntry[] {
    return [this.gameMenu(), ...super.menu()];
  }

  /** **Die Seite _Wüstenhof_** im einen Menü — Runde, Schwierigkeit, Mitspieler. */
  private gameMenu(): MenuEntry {
    const ctx = this.context;
    const close = (): void => ctx?.menu.toggle(false);
    const refresh = (): void => ctx?.refreshWorldMenu();
    const order: Skill[] = ['easy', 'normal', 'hard'];
    return {
      id: 'wuestenhof',
      label: 'Wüstenhof',
      sub: `Runde ${this.round} · Angreifer ${this.score.attack} : ${this.score.defend} Verteidiger`,
      icon: 'pistol',
      accent: ACCENT,
      children: [
        {
          id: 'wuestenhof:restart',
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
          id: 'wuestenhof:skill',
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
          id: 'wuestenhof:allies',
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
          id: 'wuestenhof:score',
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
          id: 'wuestenhof:help',
          label: 'So wird gespielt',
          sub:
            'Du greifst an. Auf Platz A (rote Fahne) oder B (blaue Fahne) legt A bzw. E die Bombe — 3 s auf dem Platz bleiben. ' +
            'Gewonnen: Bombe geht hoch oder alle fünf Verteidiger liegen. Verloren: du fällst, die Zeit läuft ab oder sie entschärfen. ' +
            'Wege: im Westen der lange Gang nach A, durch das Tor der Mitte und die Treppe hinauf über den Steg nach A, im Osten die Stollen nach B. ' +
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
    super.dispose(ctx);
  }
}

const ACCENT = 0xe0a050;
/** Die Verteidiger: der Schütze aus _Mystery Monthly_ 6. */
const DEFENDER_FIGURE = 'mystery-monthly-6/10-april-2026-marksman/characters/Marksman.glb';
/** Die Mitspieler: der Spielzeugsoldat aus demselben Paket. */
const ALLY_FIGURE = 'mystery-monthly-6/6-december-2025-toy-soldier/characters/ToySoldier.glb';
/** Die Bombe: das schwarze Modell aus _Platformer_. */
const BOMB_MODEL = 'platformer/neutral/bomb.glb';

const _feet = new THREE.Vector3();
const _probe = new THREE.Vector3();

function tileCentre(at: TilePoint): THREE.Vector3 {
  return new THREE.Vector3(at.x + 0.5, 0, at.z + 0.5);
}
