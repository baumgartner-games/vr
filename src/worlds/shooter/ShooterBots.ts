import * as THREE from 'three';
import { playTone } from '../../core/Audio';
import type { Npc } from '../npc/Npc';
import { turnToward, wrapAngle, yawTo } from '../npc/npcBrain';
import { STOREY, type TilePoint, type Team } from './orbitwerkMap';
import {
  SHOT_HEARD,
  SIGHT_CONE,
  SIGHT_NEAR,
  SIGHT_RANGE,
  SKILLS,
  canSee,
  hitChance,
  type SightGrid,
  type Skill,
} from './shooterRules';

/**
 * **Die Bots des Shooters** — wer sieht wen, wer zielt, wer trifft.
 *
 * Ein Bot ist ein gewöhnlicher NPC aus dem Bestand (`npc/NpcDirector.ts`)
 * mit dem Hirn _Zum Ziel_ (`errand`): Er läuft über die Wegsuche dorthin, wo
 * ihn das Spiel hinschickt (`goal`), und bleibt dort stehen. **Alles
 * Kämpferische steht hier** und nicht im Hirn: Sieht er einen Gegner
 * (`canSee` über das Zellgitter, Sichtweite und Blickwinkel), bleibt er
 * stehen, dreht sich zu ihm, wartet seine Reaktionszeit ab und schießt dann
 * im Takt — getroffen wird mit einer Wahrscheinlichkeit aus Abstand und
 * Bewegung (`hitChance`), das ist die Streuung. Verliert er ihn aus den
 * Augen, geht er zur Stelle, an der er ihn zuletzt sah, und danach zurück an
 * seinen Auftrag. Ein Schuss in der Nähe dreht die Gegner herum.
 *
 * Gezeichnet wird ein Schuss als **Leuchtspur**: alle Spuren in einem
 * einzigen `LineSegments` (ein Zeichenaufruf), ohne Licht — die Zahl der
 * Lichter darf sich zur Laufzeit nicht ändern (`performance.md`).
 */

/** Was ein Bot über die Welt wissen muss — und mehr nicht. */
export interface BotHost {
  /** Das Zellgitter für die Sicht — `null`, solange es keines gibt. */
  grid(): SightGrid | null;
  /** Wo der Spieler steht (Füße) und ob er noch lebt; `null`: keiner da. */
  player(target: THREE.Vector3): THREE.Vector3 | null;
  /** Ob der Spieler gerade läuft — dann trifft man ihn schwerer. */
  playerMoving(): boolean;
  /** Ein Bot hat den Spieler getroffen. */
  hurtPlayer(amount: number, from: THREE.Vector3): void;
  /** Ein Bot ist gefallen — die Welt nimmt ihn aus der Physik und meldet es. */
  fallen(bot: Bot, by: Bot): void;
  /** Ein Verteidiger hat einen Angreifer gesehen, hier. */
  spotted(by: Bot, at: THREE.Vector3): void;
  /** Wo das Ohr des Spielers ist — für die Lautstärke der Schüsse. */
  ear(target: THREE.Vector3): THREE.Vector3 | null;
  /**
   * **Eine Deckung** in der Nähe von `bot`, hinter der ihn `threat` nicht
   * sieht — oder `null`. Ohne diese Frage geht niemand in Deckung (Orbitwerk).
   */
  cover?(bot: Bot, threat: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 | null;
}

/** Ein Ziel: ein anderer Bot oder der Spieler. */
type Target = { kind: 'bot'; bot: Bot } | { kind: 'player' };

/** Ein Kämpfer auf dem Feld. */
export interface Bot {
  readonly npc: Npc;
  readonly team: Team;
  readonly name: string;
  /** Wohin das Spiel ihn gerade schickt — `null`: bleib, wo du bist. */
  goal: THREE.Vector3 | null;
  /** Wie nah er an `goal` heran muss. */
  reach: number;
  /** Wen er gerade bekämpft. */
  target: Target | null;
  /** Wo er zuletzt einen Gegner sah oder hörte, und wie alt das ist. */
  lastSeen: THREE.Vector3 | null;
  lastSeenAge: number;
  /** Sekunden bis zum ersten Schuss auf ein neues Ziel. */
  reaction: number;
  /** Sekunden bis zum nächsten Schuss. */
  cooldown: number;
  /** Sekunden bis zum nächsten Umsehen (alle 0,2 s, nicht jedes Bild). */
  think: number;
  /** Was er zuletzt als Auftrag an den NPC gegeben hat — nur bei Änderung neu. */
  sent: THREE.Vector3 | null;
  /** **Seine Streife**: Punkte, die er ohne Auftrag der Reihe nach abläuft. */
  patrol: THREE.Vector3[] | null;
  patrolIndex: number;
  /** Sekunden, die er am Streifenpunkt noch steht und sich umsieht. */
  patrolWait: number;
  /** Sekunden, die er noch in Deckung bleibt, und wo die ist. */
  hide: number;
  hideAt: THREE.Vector3 | null;
  /** Sekunden, bis er wieder in Deckung gehen darf — sonst hockte er nur. */
  coverAgain: number;
}

const EYE = 1.45;
const TRACERS = 24;
const TRACER_LIFE = 0.09;
const TURN_RATE = (300 * Math.PI) / 180;
/** So genau muss er zielen, bevor er abdrückt. */
const AIM_TOLERANCE = (14 * Math.PI) / 180;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();
const _ear = new THREE.Vector3();

export class ShooterBots {
  readonly list: Bot[] = [];
  skill: Skill = 'normal';
  private readonly tracer: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly tracerAt: Float32Array;
  private readonly tracerLife = new Float32Array(TRACERS);
  private nextTracer = 0;
  /** Die Länge des laufenden Bilds — für das Warten an den Streifenpunkten. */
  private lastDt = 0;

  constructor(
    private readonly host: BotHost,
    root: THREE.Object3D,
  ) {
    this.tracerAt = new Float32Array(TRACERS * 6);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.tracerAt, 3));
    this.tracer = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({
        color: 0xffd27a,
        transparent: true,
        opacity: 0.9,
        toneMapped: false,
      }),
    );
    this.tracer.name = 'shooter-tracers';
    this.tracer.frustumCulled = false;
    root.add(this.tracer);
  }

  add(npc: Npc, team: Team, name: string, goal: TilePoint | null): Bot {
    const bot: Bot = {
      npc,
      team,
      name,
      // Auf seiner Etage: Ein Posten auf der Galerie liegt eine Etage höher.
      goal: goal ? new THREE.Vector3(goal.x + 0.5, (goal.level ?? 0) * STOREY, goal.z + 0.5) : null,
      reach: 0.8,
      target: null,
      lastSeen: null,
      lastSeenAge: 0,
      reaction: 0,
      cooldown: 0,
      think: Math.random() * 0.2,
      sent: null,
      patrol: null,
      patrolIndex: 0,
      patrolWait: 0,
      hide: 0,
      hideAt: null,
      coverAgain: 0,
    };
    this.list.push(bot);
    return bot;
  }

  /** **Eine Streife** geben: Punkte auf ihrer Etage, der Reihe nach und im Kreis. */
  setPatrol(bot: Bot, points: readonly TilePoint[]): void {
    bot.patrol = points.map(
      (p) => new THREE.Vector3(p.x + 0.5, (p.level ?? 0) * STOREY, p.z + 0.5),
    );
    bot.patrolIndex = points.length > 1 ? 1 : 0;
    bot.patrolWait = Math.random() * 2;
  }

  /**
   * **Unter Beschuss**: Er weiß jetzt, woher es kam, dreht sich hin — und
   * geht, wenn die Welt eine Deckung kennt, mit der Wahrscheinlichkeit der
   * Schwierigkeit dorthin, bleibt kurz und kommt dann wieder heraus.
   */
  underFire(bot: Bot, from: THREE.Vector3): void {
    if (!bot.npc.alive) return;
    bot.lastSeen = (bot.lastSeen ?? new THREE.Vector3()).copy(from).setY(bot.npc.feet(_a).y);
    bot.lastSeenAge = 0;
    if (!bot.target) bot.npc.face(yawTo(_a, from));
    if (!this.host.cover || bot.hide > 0 || bot.coverAgain > 0) return;
    if (Math.random() > SKILLS[this.skill].cover) return;
    const spot = this.host.cover(bot, from, new THREE.Vector3());
    if (!spot) return;
    bot.hideAt = spot;
    bot.hide = 1.6 + Math.random() * 1.4;
    bot.coverAgain = bot.hide + 3;
  }

  clear(): void {
    this.list.length = 0;
    this.tracerLife.fill(0);
    this.tracerAt.fill(0);
    this.tracer.geometry.attributes['position']!.needsUpdate = true;
  }

  alive(team: Team): Bot[] {
    return this.list.filter((bot) => bot.team === team && bot.npc.alive);
  }

  /** Ein Bild: umsehen, drehen, schießen, laufen. `frozen`: niemand rührt sich. */
  update(dt: number, frozen: boolean): void {
    this.lastDt = dt;
    this.fadeTracers(dt);
    for (const bot of this.list) {
      if (!bot.npc.alive) continue;
      bot.cooldown = Math.max(0, bot.cooldown - dt);
      bot.coverAgain = Math.max(0, bot.coverAgain - dt);
      bot.lastSeenAge += dt;
      if (frozen) {
        this.send(bot, null);
        continue;
      }
      bot.think -= dt;
      if (bot.think <= 0) {
        bot.think = 0.2;
        this.look(bot);
      }
      if (bot.hide > 0 && bot.hideAt) {
        // In Deckung: hinlaufen, nicht schießen, nach der Zeit wieder heraus.
        bot.hide -= dt;
        this.send(bot, bot.hideAt, 0.4);
        if (bot.hide <= 0) bot.hideAt = null;
        continue;
      }
      if (bot.target && this.targetAt(bot.target, _b)) this.engage(bot, dt, _b);
      else this.walk(bot);
    }
  }

  // --- sehen ---------------------------------------------------------------

  /** Wen sieht er? Der Nächste, den er sehen kann, wird sein Ziel. */
  private look(bot: Bot): void {
    const grid = this.host.grid();
    if (!grid) return;
    const at = bot.npc.feet(_a);
    let best: Target | null = null;
    let bestRange = Infinity;
    const consider = (target: Target, to: THREE.Vector3): void => {
      const range = Math.hypot(to.x - at.x, to.z - at.z);
      if (range > SIGHT_RANGE || range >= bestRange) return;
      // Wen er schon im Visier hat, verliert er nicht über den Blickwinkel.
      const known = bot.target !== null && sameTarget(bot.target, target);
      if (!known && range > SIGHT_NEAR) {
        const off = Math.abs(wrapAngle(yawTo(at, to) - bot.npc.heading));
        if (off > SIGHT_CONE / 2) return;
      }
      // Vom Auge zur Brust — mit Höhe, damit die Galerie über die Kisten sieht.
      if (!canSee(grid, { x: at.x, y: at.y + EYE, z: at.z }, { x: to.x, y: to.y + 1.2, z: to.z }))
        return;
      best = target;
      bestRange = range;
    };
    for (const other of this.list) {
      if (other.team === bot.team || !other.npc.alive) continue;
      consider({ kind: 'bot', bot: other }, other.npc.feet(_p).clone());
    }
    if (bot.team === 'defend') {
      const player = this.host.player(_p);
      if (player) consider({ kind: 'player' }, player.clone());
    }
    const found = best as Target | null;
    if (found && (!bot.target || !sameTarget(bot.target, found))) {
      bot.reaction = SKILLS[this.skill].reaction * (0.8 + Math.random() * 0.4);
    }
    bot.target = found;
    if (found && this.targetAt(found, _b)) {
      bot.lastSeen = (bot.lastSeen ?? new THREE.Vector3()).copy(_b);
      bot.lastSeenAge = 0;
      if (bot.team === 'defend') this.host.spotted(bot, _b);
    }
  }

  private targetAt(target: Target, out: THREE.Vector3): THREE.Vector3 | null {
    if (target.kind === 'player') return this.host.player(out);
    return target.bot.npc.alive ? target.bot.npc.feet(out) : null;
  }

  // --- kämpfen -------------------------------------------------------------

  /** Stehen bleiben, drehen, nach der Reaktionszeit im Takt schießen. */
  private engage(bot: Bot, dt: number, to: THREE.Vector3): void {
    this.send(bot, null);
    const at = bot.npc.feet(_a);
    const wanted = yawTo(at, to);
    bot.npc.face(turnToward(bot.npc.heading, wanted, TURN_RATE * dt));
    bot.reaction -= dt;
    if (bot.reaction > 0 || bot.cooldown > 0) return;
    if (Math.abs(wrapAngle(wanted - bot.npc.heading)) > AIM_TOLERANCE) return;
    bot.cooldown = SKILLS[this.skill].interval * (0.85 + Math.random() * 0.3);
    this.fire(bot, bot.target!, at.clone(), to.clone());
  }

  /** Ein Schuss: würfeln, Spur zeichnen, Knall, Schaden. */
  private fire(bot: Bot, target: Target, from: THREE.Vector3, to: THREE.Vector3): void {
    const range = Math.hypot(to.x - from.x, to.z - from.z);
    const moving = target.kind === 'player' ? this.host.playerMoving() : target.bot.sent !== null;
    const hit = Math.random() < hitChance(range, moving, this.skill);
    // Die Spur geht von der Mündung (Brust, etwas vor dem Körper) zur Brust
    // des Ziels — oder knapp daneben und weiter, wenn er vorbeischießt.
    const muzzle = from.clone();
    muzzle.y += EYE - 0.1;
    const dir = _p.set(to.x - from.x, 0, to.z - from.z).normalize();
    muzzle.addScaledVector(dir, 0.45);
    const end = to.clone();
    end.y += 1.2;
    if (!hit) {
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(
        (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.8),
      );
      end.add(side).addScaledVector(dir, 3);
      end.y += (Math.random() - 0.4) * 0.8;
    }
    this.addTracer(muzzle, end);
    this.bang(from);
    // Wer den Schuss hört, dreht sich danach um (`lastSeen`).
    for (const other of this.list) {
      if (other.team === bot.team || !other.npc.alive || other.target) continue;
      if (other.npc.feet(_b).distanceTo(from) > SHOT_HEARD) continue;
      other.lastSeen = (other.lastSeen ?? new THREE.Vector3()).copy(from);
      other.lastSeenAge = 0;
      other.npc.face(yawTo(_b, from));
    }
    if (!hit) return;
    if (target.kind === 'player') {
      this.host.hurtPlayer(SKILLS[this.skill].damage, from);
      return;
    }
    // Ein Kopftreffer unter zehn — sonst der Rumpf.
    const base = SKILLS[this.skill].damage;
    const damage = Math.random() < 0.1 ? base * 3 : base;
    if (target.bot.npc.damage(damage)) {
      target.bot.target = null;
      bot.target = null;
      this.host.fallen(target.bot, bot);
    } else this.underFire(target.bot, from);
  }

  /** Der Knall: lauter, je näher am Ohr des Spielers. */
  private bang(at: THREE.Vector3): void {
    const ear = this.host.ear(_ear);
    const range = ear ? ear.distanceTo(at) : 30;
    const gain = 0.05 * Math.max(0.08, 1 - range / 45);
    playTone({ type: 'square', from: 180, to: 60, duration: 0.09, gain });
  }

  // --- laufen --------------------------------------------------------------

  /** Ohne Ziel: zur letzten Spur eines Gegners, sonst an den Auftrag. */
  private walk(bot: Bot): void {
    if (bot.lastSeen && bot.lastSeenAge < 7) {
      const at = bot.npc.feet(_a);
      if (Math.hypot(at.x - bot.lastSeen.x, at.z - bot.lastSeen.z) > 1.2) {
        this.send(bot, bot.lastSeen, 1.0);
        return;
      }
      bot.lastSeen = null;
    }
    if (bot.goal === null && bot.patrol && bot.patrol.length > 0) {
      this.patrol(bot);
      return;
    }
    this.send(bot, bot.goal, bot.reach);
  }

  /** Die Streife: zum nächsten Punkt, dort kurz stehen und umsehen, weiter. */
  private patrol(bot: Bot): void {
    const route = bot.patrol!;
    const next = route[bot.patrolIndex % route.length]!;
    const at = bot.npc.feet(_a);
    if (Math.hypot(at.x - next.x, at.z - next.z) > 0.9) {
      this.send(bot, next, 0.6);
      return;
    }
    if (bot.patrolWait <= 0) bot.patrolWait = 1.5 + Math.random() * 2;
    this.send(bot, null);
    bot.patrolWait -= this.lastDt;
    // Umsehen: langsam hin und her drehen.
    bot.npc.face(bot.npc.heading + Math.sin(bot.patrolWait * 1.7) * this.lastDt * 0.9);
    if (bot.patrolWait > 0) return;
    bot.patrolIndex = (bot.patrolIndex + 1) % route.length;
  }

  /** Dem NPC einen Auftrag geben — nur, wenn er sich ändert. */
  private send(bot: Bot, to: THREE.Vector3 | null, reach = bot.reach): void {
    if (to === null) {
      if (bot.sent === null) return;
      bot.sent = null;
      bot.npc.sendTo(null);
      return;
    }
    if (bot.sent && bot.sent.distanceToSquared(to) < 0.01) return;
    bot.sent = (bot.sent ?? new THREE.Vector3()).copy(to);
    bot.npc.sendTo(to, reach);
  }

  // --- Leuchtspuren ----------------------------------------------------------

  private addTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const i = this.nextTracer;
    this.nextTracer = (i + 1) % TRACERS;
    this.tracerAt.set([from.x, from.y, from.z, to.x, to.y, to.z], i * 6);
    this.tracerLife[i] = TRACER_LIFE;
    this.tracer.geometry.attributes['position']!.needsUpdate = true;
  }

  private fadeTracers(dt: number): void {
    let changed = false;
    for (let i = 0; i < TRACERS; i++) {
      if (this.tracerLife[i]! <= 0) continue;
      this.tracerLife[i] = this.tracerLife[i]! - dt;
      if (this.tracerLife[i]! > 0) continue;
      // Abgelaufen: beide Enden auf einen Punkt — die Linie ist weg.
      const o = i * 6;
      this.tracerAt.copyWithin(o + 3, o, o + 3);
      changed = true;
    }
    if (changed) this.tracer.geometry.attributes['position']!.needsUpdate = true;
  }

  dispose(): void {
    this.list.length = 0;
    this.tracer.geometry.dispose();
    this.tracer.material.dispose();
    this.tracer.removeFromParent();
  }
}

function sameTarget(a: Target, b: Target): boolean {
  if (a.kind === 'player' || b.kind === 'player') return a.kind === b.kind;
  return a.bot === b.bot;
}
