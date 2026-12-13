import * as THREE from 'three';
import { restWhileHidden } from '../../core/restWhileHidden';
import { condensationNodeMaterial } from '../../core/nodeLooks';
import { SPACE_RANGER } from '../../core/avatarFigures';
import { IMMERSIVE_HAT } from '../../core/figureParts';
import type { HeadgearKind } from '../../core/headgear';
import { graphics, onGraphicsChange, type VisorBreath } from '../../core/graphicsSettings';
import { denyShadow } from '../../core/graphicsScene';
import './haunting.css';
import { clickedKey, el } from './ui/dom';
import { ShipToast, toastPlace } from './ui/shipToast';
import { key as uiKey } from './ui/widgets';
import { playTone } from '../../core/Audio';
import { ShipAudio, type ShipAudioFrame } from './shipAudio';
import { HauntingAudio, NOISE, levelLabel } from './audio';
import { pressPageButton } from '../../core/pageHud';
import {
  head,
  key,
  leaveKeys,
  note,
  renderOptions,
  SHARED,
  soundKeys,
  speedKeys,
  watchKey,
  type OptionItem,
} from './map/optionsMenu';
import type { MapRound, MapSnapshot } from './map/mapSnapshot';
import type { MapGoal } from './map/mapView';
import { ObjectiveCompass } from './objectiveCompass';
import { hudTasks, hudTasksVisible, roundHud, taskPips, type HudTask } from './rules/roundHud';
import {
  archiveGoals,
  canCarryPart,
  carriedPart,
  fullHandsText,
  type DroppedPart,
} from './rules/archiveGoals';
import { LAYER_SELF_ONLY } from '../../core/PlayerAvatar';
import type { ToolChoice, ToolOption, WorldContext } from '../../core/types';
import type { Usable } from '../../core/usable';
import type { InteractionLike } from '../../core/interaction';
import { isTyping } from '../../core/textEntry';
import type { TopDownViewState } from '../../core/TopDownCamera';
import { TOP_DOWN_MIN } from '../../core/topDownPose';
import { hintDevice } from '../../core/controlHints';
import { padNav } from '../../ui/padNav';
import {
  SHIP_HAND_USE,
  lockerExitPress,
  lockerInteraction,
  shipRayPasses,
  type HandPress,
} from './shipHandUse';
import type { ControllerState, Handedness } from '../../core/XRInput';
import type { MenuEntry } from '../../ui/menu';
import { ShipEffects } from './ShipEffects';
import { CONDENSATION_FRAGMENT } from './helmetCondensation';
import { PLAN_DOOR_H } from '../editor/levelPlan';
import { TILE, dirX } from '../nav/navTile';
import { canLoadModels } from '../../core/chefFit';
import {
  CONSOLE_MODEL,
  dressMesh,
  dressProp,
  MEDKIT_MODEL,
  PART_MODEL,
} from './world3d/stationProps';
import { DoorLever } from './world3d/doorLever';
import { DEFAULT_LIGHTING, lightingPreset, type BotLighting } from './botLighting';
import {
  MONSTER_FIELDS,
  TECHNICIAN_FIELDS,
  clampTuning,
  copyTuning,
  fieldText,
  type BotTuning,
} from './botTuning';
import {
  FAIR_LIMIT,
  TrainingRun,
  TRAINING_DEFAULTS,
  inBand,
  type TrainingSide,
} from './botTraining';
import { botArchivist, describeSetup, loadSetup, powersOf } from './rules/roundSetup';
import { intentOf, INTENT_HINTS, INTENT_LABELS, INTENTS } from './rules/lobby';
import {
  canHide,
  FLOW,
  MODE_TEXT,
  pauseActions,
  pauseTitle,
  roundMode,
  roundOnlyNote,
  type RoundMode,
} from './rules/roundFlow';
import {
  commandActionAt,
  commandRows,
  type CommandAction,
  type CommandRow,
} from './rules/commandConsole';
import type { MonsterCue, MonsterPace } from './monsterRoutine';
import {
  APRON,
  COMMAND_HOME,
  MARKS,
  roomAt,
  roomCode,
  roomOf,
  type HouseRoom,
  type HouseSpec,
  STATION_DOOR_W,
  doorMiddle,
  doorWidth,
  leafDoors,
} from './house';
import { HauntingComfort } from './HauntingComfort';
import { FlashlightTool } from '../portal/tools/FlashlightTool';
import { XrayTool } from '../portal/tools/XrayTool';
import { addOutline, removeOutline, type OutlineLook } from '../../core/outlineShell';
import { RADAR_LABELS, RadarTool, type RadarTarget } from '../portal/tools/RadarTool';
import { aimQuaternion, type Tool } from '../portal/tools/Tool';
import { stationLayout, safeRoomSpawn } from './stationLayout';
import {
  buildBrokenLocker,
  buildCargoCabinet,
  buildSafetyLocker,
  LOCKER_SIZE,
} from './fixtureModels';
import { CabinWreck } from './rules/cabinWreck';
import { cargoKey, cargoLabel, cargoOf, type CargoMark } from './rules/cargo';
import {
  CARGO_OPEN_SECONDS,
  CHORE_LEASH,
  CHORE_LEASH_HEADSET,
  choreProgress,
  stepChore,
  type Chore,
} from './rules/chore';
import { archiveRadio } from './rules/archiveRadio';
import {
  MONSTERS,
  ROOM_COUNTS,
  lockerCode,
  puzzleFor,
  puzzleSolved,
  repairsFor,
  type Repair,
  type PuzzleState,
  type StationOptions,
} from './mission';
import { SHIP, label } from './shipArt';
import { buildActor, type ShipActor } from './actorArt';
import type { HauntState } from './net';
import { STUN_GRENADE_MODEL } from '../portal/tools/StunGrenadeTool';
import { GEAR_NAMES, type GearTool } from './world3d/commandRoom';
import { showRoom } from './showRoom';

interface ShipHost {
  ctx: WorldContext;
  spec(): HouseSpec;
  state(): HauntState;
  say(text: string): void;
  configure(options: StationOptions): void;
  start(): void;
  test(): void;
  /** Die echte Runde abbrechen — zurück in die Übungsrunde (`HauntingWorld.stopRound`). */
  stop?(): void;
  stations?(): void;
  door(id: string): void;
  doorOpen?(id: string): boolean;
  doorLocked?(id: string): boolean;
  /**
   * **Ein Ding beim Kern als benutzbar anmelden** (`core/usable.ts`,
   * `PortalWorld.addUsable`): Was hier `bind` bekommt — Kistenklappen,
   * Konsolen, Tastenfelder, Türtafeln, das liegende Teil, die schwebende
   * Lampe —, bekommt damit auch `A` (am Schreibtisch `E`), den Saum und den
   * Hinweis über der Figur. Der Zeiger bleibt daneben für Hand, Trigger und
   * den Strahl aus den Augen.
   */
  usable?(object: THREE.Object3D, usable: Usable, options?: { radius?: number }): void;
  unusable?(object: THREE.Object3D): void;
  /**
   * Ob diese Hand in der Brille gerade frei benutzt — ohne Werkzeug und ohne
   * Gegenstand (`PortalWorld.handUsesFreely`). Nur einer freien Hand nimmt der
   * Schrank den Laser ab (`shipHandUse.shipRayPasses`).
   */
  handFree?(hand: Handedness): boolean;
  /** Versetzt den Spieler; mit `yaw` schaut er danach dorthin (`movePlayerTo`). */
  travel(at: THREE.Vector3, yaw?: number): void;
  /** Wo der Techniker aus Zahlen steht — `null`, solange keine Bot-Runde läuft (`flatKernel.ts`). */
  botPose?(): { x: number; z: number; yaw: number } | null;
  /** Was er gerade tut, für die Tafel: `cargo`, `console`, `home`, `flee`, `hide`. */
  botStage?(): string;
  /** Die Gewichte beider Bots und ihr Zeitraffer — nur in der Bot-Runde. */
  tuning?(): BotTuning;
  retune?(tuning: BotTuning): void;
  /** Ob die Grundriss-Vorlage am Boden liegt (`world3d/blueprint.ts`). */
  blueprint?(): boolean;
  setBlueprint?(on: boolean): void;
  simulationSpeed?(): number;
  /** Die Stufe direkt einstellen (`simulationSpeed.ts` rastet sie ein). */
  setSimulationSpeed?(speed: number): void;
  /** Wie das Deck in der Bot-Runde ausgeleuchtet ist. */
  lighting?(): BotLighting;
  setLighting?(lighting: Partial<BotLighting>): void;
  equip?(id: 'flashlight' | 'xray' | 'radar' | 'off', hand: Handedness): void;
  carried?(hand: Handedness): Tool | null;
  /** Die zwei Hände vor dem Auge — aus den Augen am Schirm, sonst `null` (`PortalWorld.screenHands`). */
  screenHands?(): { right: ControllerState; left: ControllerState } | null;
  floatingTorch?(): FlashlightTool | null;
  takeFloatingTorch?(): void;
  /** Was auf den Ausrüstungstischen liegt, außer der Lampe (`HauntingWorld.stepGear`). */
  gear?(): Array<[string, Tool]>;
  /** Vom Schirm aus (`E`) ein Werkzeug vom Tisch nehmen. */
  takeGear?(id: string): void;
  /** Die Ausrüstungstische — je einer für ein Werkzeug (`commandRoom.GEAR_SPOTS`). */
  gearTables?(): Array<{
    id: GearTool;
    name: string;
    object: THREE.Object3D | null;
    onTable: boolean;
  }>;
  /** Ein Werkzeug auf seinen Tisch zurücklegen (`HauntingWorld.returnGear`). */
  returnGear?(id: GearTool): void;
  /** Eine Blendgranate zünden, wo sie ist (`HauntingWorld.blastGrenade`). */
  blastGrenade?(at: { x: number; y?: number; z: number }): void;
  /** Der Stand als Karte und der Gang des Monsters — für das Hörmodell (`audio/`). */
  mapSnapshot?(): MapSnapshot;
  /** Die Ziele des Technikers, das nächste zuerst — für den Kompass am oberen Bildrand. */
  objectives?(): MapGoal[];
  monsterPace?(): MonsterPace;
  /** Sauerstoff, Anzug-Leben und Kabinen der laufenden Runde (`rules/`). */
  round?(): MapRound | null;
  /** Ein Geräusch des Spielers für die Ohren des Monsters (`audio/cues.ts`, `NOISE`). */
  noise?(at: { x: number; z: number }, loudness: number): void;
}
interface Screen {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
}
interface Cabinet {
  id: string;
  room: string;
  group: THREE.Group;
  leaf: THREE.Mesh;
  /** Was drinliegt — bei einer leeren Kiste nichts, und dann fehlt auch das Modell. */
  loot: string;
  /** Was von außen draufsteht: „Kiste 2 · blau". */
  mark: string;
  /** Woran hängt, ob die Kiste erledigt ist (`cargoKey`). */
  key: string;
  lootMesh: THREE.Object3D | null;
  scanner: THREE.Object3D;
  scanSubject: { object: THREE.Object3D } | null;
  at: THREE.Vector3;
  leafY: number;
  leafHeight: number;
  /** Die Netze der Beute, die gerade leuchten (`glowLoot`) — leer, solange nichts leuchtet. */
  glow: THREE.Mesh[];
  /** Ob beim Einsammeln von `glow` das Modell aus dem Regal schon da war. */
  glowDressed: boolean;
}
interface Locker {
  id: string;
  group: THREE.Group;
  leaf: THREE.Mesh;
  leafY: number;
  leafHeight: number;
  code: string;
  open: boolean;
  /** Die Teile des heilen Modells — unsichtbar, solange die Kabine ein Wrack ist. */
  parts: THREE.Object3D[];
  /** Das Wrack-Modell (`buildBrokenLocker`), solange die Kabine zerstört ist. */
  wreck: THREE.Group | null;
  /**
   * **Die Schlitze vor den Augen**, solange man drinsteckt — gebaut beim
   * ersten Verstecken, danach nur noch ein- und ausgeblendet.
   */
  slits: THREE.Group | null;
  /** Was den Geist wieder zum Schrank macht — `null`, solange niemand drinsteckt. */
  ghost: (() => void) | null;
}

/** Wie durchsichtig der Schrank von innen ist — ein Geist, kein Glas. */
const LOCKER_GHOST_OPACITY = 0.28;
/** Woran eine blasse Kopie des Schranks zu erkennen ist (`ghostLocker`). */
const LOCKER_GHOST = 'lockerGhost';

/** Ob ein Material schon eine blasse Kopie des Schranks ist. */
function isGhost(material: THREE.Material | THREE.Material[]): boolean {
  const first = Array.isArray(material) ? material[0] : material;
  return first?.userData[LOCKER_GHOST] === true;
}

/** Ob `node` unter `root` hängt (oder `root` selbst ist). */
function insideOf(node: THREE.Object3D, root: THREE.Object3D | null): boolean {
  for (let at: THREE.Object3D | null = node; at; at = at.parent) if (at === root) return true;
  return false;
}
/** Ein Segment des Schiebeblatts: wo es zu steht und wie weit es beim Öffnen fährt. */
/** Ein Türblatt: das Gelenk an der Zarge, und in welche Richtung es aufschwingt. */
interface DoorLeaf {
  pivot: THREE.Group;
  /** Wie breit das Blatt ist — so weit gleitet es in die Wand. */
  width: number;
}
interface Door {
  id: string;
  /**
   * **Die Blätter aus dem Regal** (`DOOR_LEAF`, `prototype-bits/Door_A_Metal`):
   * zwei in einem Durchgang über zwei Kacheln, eins in einem schmalen, jedes
   * am Gelenk an seiner Zarge, und sie schwingen zur selben Seite auf. Vorher
   * fuhren vier gebaute Segmente teleskopisch in die Wand — gewünscht war,
   * in der Station nichts Eigenes zu bauen, was es im Regal gibt.
   */
  leaves: DoorLeaf[];
  amount: number;
  at: THREE.Vector3;
  /** Die Wandhebel neben der Tür, auf jeder Seite einer (`world3d/doorLever.ts`). */
  levers: DoorLever[];
  light: THREE.MeshBasicMaterial;
  /** Alles, was zu dieser Tür gehört — zum Ausblenden mit ihren Räumen. */
  group: THREE.Group;
  /**
   * Die Räume zu beiden Seiten. Eine Tür gehört zu zweien und trägt deshalb
   * kein `userData.roomId` wie ein Schrank; sie bleibt zu sehen, solange
   * einer der beiden zu sehen ist. `null` für die Übungsdeck-Türen, die immer
   * stehen.
   */
  rooms: readonly string[] | null;
}
interface Console {
  repair: Repair;
  screen: Screen;
  at: THREE.Vector3;
  selected: number;
  training?: boolean;
  practice?: PuzzleState;
  solved?: boolean;
}
const _head = new THREE.Vector3(),
  _pos = new THREE.Vector3(),
  _direction = new THREE.Vector3();

/**
 * **Der Saum um die Zielkiste** (`core/outlineShell.ts`) — dasselbe Gelb wie
 * das Randdreieck auf der Karte und der Kompass, damit „das da vorn" und „das
 * am Bildrand" erkennbar dieselbe Sache sind. Schmal gehalten: Ein breiter
 * Saum macht aus einer Kiste auf zehn Metern einen gelben Klotz.
 */
const GOAL_SEAM: OutlineLook = { width: 0.014, maxGrow: 0.05, color: 0xffd84a };
/** Die Säule über einer Markierung der Zentrale — gelb wie ihr Punkt auf der Karte. */
const PIN_COLOUR = 0xffd84a;
/** Näher als das (waagrecht, vom Kopf) gehen Säule, Ring und Pfeil aus (`stepPin`). */
const GOAL_NEAR = 1.5;
/** Die Säule über dem nächsten Ziel der Runde und der Pfeil dorthin (`stepPin`). */
const GOAL_COLOUR = 0x5ff3ff;
const _guideHead = new THREE.Vector3();
const _guideForward = new THREE.Vector3();
/** Wie stark die Anstrengung das Visier höchstens beschlägt (`helmetCondensation`), 0–1. */
const VISOR_FOG_MAX = 0.25;
/** Der Saum der Beute, die man aus einer offenen Kiste nehmen kann (`glowLoot`). */
const LOOT_GLOW: OutlineLook = { width: 0.022, maxGrow: 0.06, color: 0x7cf7ff };
/**
 * Wie weit das Röntgengerät die Kennzeichen einblendet, in Metern.
 *
 * Es ist ein Gerät für den Raum, in dem man steht, und keine Stationskarte:
 * Wer damit von der Tür aus alle vierzig Kisten lesen könnte, bräuchte weder
 * Archivar noch Suche. Acht Meter sind die lange Seite eines Raums.
 */
const XRAY_LABEL_RANGE = 8;
const PANEL_RANGE = 3.5;
/**
 * **Wie breit ein Schrank fürs Benutzen von oben ist**, in Metern
 * (`core/usable.pickUsable`). Angemeldet ist der ganze Kasten, und dessen Mitte
 * liegt eine halbe Tiefe hinter der Tür, an der vorher das Tastenfeld bzw.
 * das Blatt saß — ohne den Zuschlag reichte `A` vor der Tür eine Handbreit
 * weniger weit als bisher.
 */
const LOCKER_USE_RADIUS = 0.65;
const CABINET_USE_RADIUS = 0.5;
const HAND_LABEL = {
  off: 'frei',
  flashlight: 'Taschenlampe',
  radar: 'Radar',
  xray: 'Röntgengerät',
  medkit: 'Medkit',
  part: 'Ersatzteil',
  grenade: 'Blendgranate',
} as const;

/** So lange hält man einen Hand-Knopf, bis er wechselt statt benutzt (ms). */
const HAND_HOLD_MS = 450;

/** Die Seite _Wonach orten?_ im großen Menü (`HauntingWorld.menu`). */
export const RADAR_PAGE = 'haunt:radar';

/** Wie ein Werkzeug vom Tisch heißt, in den Meldungen. */
function gearName(id: string): string {
  return (GEAR_NAMES as Readonly<Record<string, string>>)[id] ?? id;
}

/** Was die Knöpfe der Hände zeigen (`stepHands`) — ein Zeichen je Ding. */
const HAND_ICON = {
  off: '✋',
  flashlight: '🔦',
  radar: '📡',
  xray: '🩻',
  medkit: '➕',
  part: '🔋',
  grenade: '💥',
} as const;

/**
 * Was `bind` außer dem Zeiger noch anmeldet (`ShipHost.usable`): `use` ist,
 * was `A` tut (`null`: nichts anmelden — der Zeiger reicht), `prompt` der
 * Hinweis über der Figur, `radius` der Halbmesser fürs Benutzen, wenn die
 * Ausdehnung des Objekts nichts taugt (eine Lampe mit Lichtkegel).
 */
interface BindExtra {
  use?: (() => void) | null;
  prompt?: () => string;
  radius?: number;
  /**
   * Beim Kern an **diesem** Objekt anmelden statt am Zeigerziel — der ganze
   * Schrank statt seines Tastenfelds oder Blatts: Um ihn legt sich der Saum,
   * und seine Ausdehnung ist die Greifbox der Hand (`PortalWorld.useByHand`).
   */
  usableOn?: THREE.Object3D;
  /** Die Absicht (`core/interaction.ts`), bei jedem Lesen neu gefragt. */
  interaction?: () => InteractionLike;
  /** Wessen Strahl hindurchgeht (`Pointer.rayPasses`); Berühren bleibt. */
  rayPasses?: (hand: Handedness | null) => boolean;
}

/** Station-only interactions. All game state belongs to the VR host snapshot. */
export class ShipExperience {
  readonly root = new THREE.Group();
  private readonly targets: THREE.Object3D[] = [];
  /** Was beim Kern an einem anderen Objekt hängt als am Zeiger (`BindExtra.usableOn`). */
  private readonly usableTargets: THREE.Object3D[] = [];
  private readonly screens: Screen[] = [];
  private readonly cabinets: Cabinet[] = [];
  /**
   * **Die Kiste, die gerade den Saum trägt**, und die Netze, an denen er hängt
   * (`core/outlineShell.ts`). Gemerkt wird beides: Den Saum jedes Bild neu
   * einzustellen ist billig, ihn jedes Bild an allen vierzig Kisten
   * abzuräumen wäre es nicht.
   */
  private seamOn = '';
  private readonly seams: THREE.Mesh[] = [];
  private readonly doors: Door[] = [];
  private readonly lockers: Locker[] = [];
  private readonly comfort: HauntingComfort | null;
  /**
   * **Ducken am Bildschirm** — die eine Taste, die diese Welt neben dem Kern
   * behält (`docs/plan-haunting-1m.md`): `Strg` gehalten, oder der Umschalter
   * „Ducken" in der Tafel. Der Kern hat am Schirm keine Duck-Taste, und das
   * Spiel hängt an der Lautstärke (`mission.CROUCH_FACTOR`).
   */
  private crouchHeld = false;
  /** Ob dieses Bauteil die Haltung des Gestells gerade setzt — beim Abbau zurück. */
  private ownsStance = false;
  private readonly torch = new THREE.Group();
  private readonly heldLamp = new FlashlightTool();
  /**
   * **Die zweite Taschenlampe — die in der linken Hand.**
   *
   * Am Gürtel hängt sie an beiden Hüften (`HauntingWorld.beltLoadout`), und
   * am Schirm muss sie deshalb auch in beide Hände passen. Es ist ein zweites
   * Exemplar und nicht dasselbe umgehängt: Ein Modell kann nur an einer
   * Stelle im Szenengraph hängen, und „umhängen" wäre genau der Weg, auf dem
   * eine Lampe verloren geht.
   */
  private readonly leftLamp = new FlashlightTool();
  private readonly handheldRadar = new RadarTool();
  private readonly handheldXray = new XrayTool();
  private readonly scanner = new THREE.Group();
  private floatingTorch: FlashlightTool | null = null;
  private interactionCooldown = 0;
  /**
   * **Der Handgriff, der gerade läuft** (`rules/chore.ts`) — heute nur das
   * Aufklappen einer Kiste. Er steht hier und nicht im Stand der Runde: Ein
   * halb offener Deckel ist nichts, was über die Leitung gehen müsste, und
   * wer die Ansicht wechselt, fängt ihn ohnehin neu an.
   */
  private chore: Chore | null = null;
  /**
   * **Was der Archivar zuletzt gefunkt hat** (`rules/archiveRadio.ts`) — der
   * Schlüssel seiner Lage, nicht der Satz. Ein Funkgerät, das alle zwei
   * Sekunden dasselbe sagt, schalten Menschen ab.
   */
  private radioed = '';
  private readonly heldMedkit = new THREE.Group();
  /** Das Ersatzteil in der Hand — sichtbar, solange der Techniker eines trägt. */
  private readonly heldPart = new THREE.Group();
  /** Die Blendgranate in der rechten Hand, am Schirm (`rightItem` `grenade`). */
  private readonly heldGrenade = new THREE.Group();
  /**
   * **Die zwei Schnellplätze am Schirm und am Telefon** — ein Knopf je Hand,
   * wie die zwei Hüften in der Brille; ein Tipp schaltet durch (`cycleSensor`,
   * `cycleRight`), am Desktop dasselbe mit `1` und `2`. Alles andere steht in
   * der Werkzeugliste (`toolChoice`, `Tab`) — dem Inventar. Gewünscht: _„Es
   * sollte ja eine schnell zugriffleiste geben (vr Gürtel), Handy z.B. zwei
   * Icon Buttons, Desktop 1 und 2? Für alles andere sollte es eine Inventar
   * Verwaltung geben."_
   */
  private readonly handsDom = el('div', 'orbital-hands');
  /**
   * **Der Balken des Handgriffs in der Bildmitte** (`rules/chore.ts`) — am
   * Schirm, unter dem Fadenkreuz. Er stand nur im Streifen oben links, und
   * wer auf die Kiste schaute, sah nicht, dass sie gerade aufgeht.
   */
  private readonly choreDom = el('div', 'orbital-chore');
  /** Bis wann die eigene Figur wieder auf „kein Schatten" geprüft wird (`stepOwnShadow`). */
  private shadowClock = 0;
  private readonly leftButton = document.createElement('button');
  private readonly rightButton = document.createElement('button');
  private handsShown = '';
  /**
   * Die Ersatzteile, die im Gang liegen, als Modelle — je Teil eines, gebaut
   * beim ersten Ablegen und danach nur noch ein- und ausgeblendet. Was wo
   * liegt, steht im Stand (`HauntState.dropped`) und nicht hier: Diese Karte
   * ist die Anzeige dazu und nicht die Wahrheit.
   */
  private readonly droppedParts = new Map<string, THREE.Object3D>();
  private rightItem: 'flashlight' | 'medkit' | 'part' | 'grenade' | 'off' = 'flashlight';
  /**
   * **Ob die Lampe in der rechten Hand brennt.** Bis hierher gab es dafür
   * keinen Schalter: Die Lampe leuchtete, sobald sie in der Hand lag, und aus
   * war sie nur, wenn man die Hand leerte (`cycleRight`). Wer wissen wollte,
   * ob er gerade Licht macht, musste an die Wand schauen — und wer es
   * ausmachen wollte (das Monster sieht eine brennende Lampe, `threat.ts`),
   * verlor dabei das Gerät aus der Hand. Jetzt ist es ein eigener Zustand,
   * und „Benutzen" legt ihn um, wenn nichts vor einem liegt.
   */
  private torchLit = true;
  private visibleRooms: ReadonlySet<string> | null = null;
  private readonly crosshair = el('div', 'orbital-crosshair');
  private readonly consoles: Console[] = [];
  private readonly effects = new ShipEffects();
  private readonly audioHead = new THREE.Vector3();
  private hasAudioHead = false;
  /** Wann welches Wrack Funken wirft (`rules/cabinWreck.ts`). */
  private readonly wreckClock = new CabinWreck();
  private readonly suit = new THREE.Group();
  private readonly wound = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.13),
    new THREE.MeshBasicMaterial({ color: 0x942e35, transparent: true, opacity: 0.88 }),
  );
  private readonly visor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly status: Screen;
  /** Sauerstoff und Anzug-Leben, in der Brille (`paintHud`). */
  private readonly hud: Screen;
  /**
   * **Derselbe Streifen am Bildschirm, als DOM** (`.orbital-hud`). Der an der
   * Kamera hing an `ctx.camera`, und von oben ist die Kamera eine andere
   * (`core/TopDownCamera.ts`) — ein Streifen, den man von oben nie sieht.
   * Dieselbe Rechnung (`rules/roundHud.ts`), dieselben Zeilen.
   */
  private readonly hudDom = el('div', 'orbital-hud');
  /** Die Meldungen am Bildschirm (`ui/shipToast.ts`, `flash`). */
  private readonly toast = new ShipToast();
  private readonly command: Screen;
  private readonly dom = el('section', 'orbital-player');
  /**
   * **Das Optionsmenü über dem Schiff** (`map/optionsMenu.ts`) — nur im
   * Browser. In der Brille gibt es das Handgelenkmenü, und ein Panel im DOM
   * ist dort unsichtbar. Wo es liegt, sagt `haunting.css` (`.flat__panel`).
   */
  private readonly optionsRoot = el('div', 'flat orbital-options');
  /** Welcher Modus zuletzt auf der Konsole stand (`update` → `paint`). */
  private paintedMode: RoundMode | null = null;
  private readonly optionsPanel = el('div', 'ui-panel flat__panel');
  private optionsOpen = false;
  /**
   * **Ob die Tafel zugeklappt ist.** Sie steht links über der Station, und
   * links steht auch die Station: Wer zielt, will sehen, worauf. Zugeklappt
   * bleibt die Titelzeile — Anzug, Systeme, Sauerstoff —, dazu die zwei
   * Knöpfe, die wieder hinausführen: aufklappen und das Zahnrad. Der Stand
   * überlebt jedes Neuzeichnen (`paintDom` baut den Inhalt bei jeder Änderung
   * neu), nicht aber das Verlassen der Welt.
   */
  private folded = false;
  /** Ob „Mission, Ausrüstung & Testdeck" offen stand, als zugeklappt wurde. */
  private mainOpen = false;
  /** Dasselbe für das Testdeck darin. */
  private testsOpen = false;
  /** Der Kompass am oberen Bildrand — nur am Desktop; in der Brille gibt es ihn (noch) nicht. */
  private compass: ObjectiveCompass | null = null;
  /**
   * **Der Menüknopf oben links** — immer da, solange man am Bildschirm im
   * Anzug steckt. Er öffnet das Pausemenü (`showOptions`), in dem Menü,
   * Verbindung, VR und Ton stehen. Gewünscht: _„Es fehlt mir oben links der
   * Menü Button, soll immer da sein"_ — die Kopfzeile der Seite ist in dieser
   * Welt aus (`body.orbital-on #hud`).
   */
  private readonly menuButton = el('button', 'orbital-menu');
  /**
   * **Der Pfeil am Techniker, von oben** (`stepArrow`): Dort zeigt kein
   * Kompassstreifen, sondern ein Pfeil an der Figur zum nächsten Ziel.
   */
  private readonly arrow = el('div', 'orbital-arrow');
  private readonly arrowLabel = el('span');
  /**
   * **Der Wartungskasten als eigenes Menü** (`openPuzzle`). Bis hierher
   * standen seine Knöpfe in der Tafel unter „Mission, Ausrüstung & Testdeck",
   * ohne zu zeigen, welcher Stecker gewählt und was schon verbunden war —
   * gemeldet: _„Das Kästen soll bitte sich auch in einem Menü öffnen. So
   * konnte ich es zudem nicht lösen da irgendwie das Drücken nicht ging."_
   */
  private readonly puzzleRoot = el('div', 'flat orbital-options orbital-puzzle');
  private readonly puzzlePanel = el('div', 'ui-panel flat__panel orbital-puzzle__panel');
  /** Die Konsole, deren Kasten gerade offen ist — `null`, wenn keiner. */
  private puzzleAt: Console | null = null;
  /**
   * **Sekunden bis zur Rückkehr in die Einsatzzentrale** nach dem Ende einer
   * Runde (`stepEnd`) — `null`, solange keine zu Ende ist.
   */
  private endClock: number | null = null;
  /** Ob nach diesem Ende schon zurückgekehrt wurde — dann zählt nichts mehr. */
  private endDone = false;
  /** Wie die Kamera von oben stand, bevor sie zum Toten heranfuhr. */
  private viewBefore: TopDownViewState | null = null;
  private sensorMode: 'off' | 'flashlight' | 'radar' | 'xray' = 'off';
  private audioOn = true;
  private readonly audio = new ShipAudio();
  private readonly hearingAudio = new HauntingAudio();
  private readonly audioFrame: ShipAudioFrame = {
    listener: { x: 0, z: 0 },
    forward: { x: 0, z: -1 },
    monster: null,
    kind: 'stalker',
    active: false,
    test: true,
    venting: false,
  };
  private readonly lastSoundAt = new THREE.Vector3();
  private actionHand: Handedness | null = null;
  private focusedTarget: THREE.Object3D | null = null;
  private audioTimer = 0;
  private paintTimer = 0;
  /** Der Streifen in der Brille wird einmal je Sekunde gemalt — öfter springt die Uhr nicht. */
  private hudTimer = 0;
  private effectTimer = 0;
  private stamp = '';
  private hiddenWas = false;
  private savedRigFrozen = false;
  /**
   * Die Justage-Tafel wird **einmal** gebaut und danach nur noch umgehängt.
   *
   * Der Rest der Anzeige entsteht bei jeder Änderung neu, und das ist dort
   * richtig. Hier wäre es falsch: Ein Schieberegler, der beim Ziehen dreißigmal
   * je Sekunde durch einen neuen ersetzt wird, lässt sich nicht ziehen.
   */
  private readonly tunePanel = el('details');
  private tunePanelReady = false;
  private readonly tuneLabels = new Map<string, HTMLElement>();
  private readonly tuneInputs = new Map<string, HTMLInputElement>();
  private training: TrainingRun | null = null;
  private trainingNote = '';
  private trainingLine: HTMLElement | null = null;
  private trainedAt = 0;
  /** Der Techniker der Bot-Runde — das Mannequin aus dem Regal (`actorArt.ts`). */
  private simulated: ShipActor | null = null;
  /**
   * Die Attrappen auf dem Testdeck. Sie stehen bloß herum, brauchen aber
   * trotzdem einen Takt: Eine Figur aus dem Regal ohne Mischerbild stünde in
   * ihrer Bindepose mit ausgestreckten Armen da (`actorArt.ShipActor.update`).
   */
  private followBot = true;
  private readonly followEye = new THREE.Vector3();
  private readonly followTarget = new THREE.Vector3();
  private readonly messages: string[] = [];
  private disposed = false;
  /**
   * **Die Werkzeugwahl am Bildschirm** (`core/types.ToolChoice`, `#hud-tool`)
   * — das eine Objekt, das `App` jedes Bild liest; die Welt reicht es durch
   * (`HauntingWorld.toolChoice`). Gewählt wird eine Hand: Lampe und Medkit
   * rechts, Radar und Röntgen links, `null` leert beide.
   */
  private readonly choice: ToolChoice = {
    current: null,
    options: [],
    choose: (id) => this.chooseTool(id),
  };
  /**
   * Was zuletzt im Werkzeug-Knopf gewählt wurde — solange es noch in der
   * Hand liegt, ist das die Anzeige; sonst sagt es die Hand (`toolChoice`).
   * `undefined`: noch nichts gewählt.
   */
  private chosen: string | null | undefined;
  private suitImmersive: boolean | null = null;
  private readonly lockerHome = new THREE.Vector3();

  constructor(private readonly host: ShipHost) {
    this.root.name = 'orbital-interactions';
    this.comfort = this.player
      ? new HauntingComfort({
          rig: host.ctx.rig,
          camera: host.ctx.camera,
          input: host.ctx.input,
          presenting: () => host.ctx.renderer.xr.isPresenting,
          enabled: () => !host.ctx.menu.isOpen,
          changed: () => host.ctx.refreshWorldMenu(),
        })
      : null;
    this.command = this.screen(2.8, 1.5, 768);
    this.command.mesh.position.set(-3.2, 1.7, APRON.z * TILE + 0.25);
    this.root.add(this.command.mesh);
    this.bind(
      this.command.mesh,
      (uv) => {
        if (!uv) return;
        // Welche Zeile getroffen ist, sagt ihr Name (`rules/commandConsole.ts`).
        const action = commandActionAt(this.commandRows(), 1 - uv.y);
        if (action) this.commandAction(action);
      },
      false,
      true,
      {
        // Von oben zielt niemand auf eine Zeile des Terminals: `A` klappt die
        // Tafel auf, dort stehen dieselben Knöpfe.
        use: () => {
          this.unfold();
          this.host.say(`Konsole: „${FLOW.real}" oder „${FLOW.practice}" — in der Tafel wählen.`);
        },
      },
    );
    this.buildCabinets();
    this.buildConsoles();
    this.buildDoors();
    this.status = this.screen(1.1, 0.62, 768);
    this.status.mesh.name = 'mission-status-panel';
    this.status.mesh.position.set(0, 0, -1.2);
    this.status.mesh.visible = false;
    this.status.mesh.material.depthTest = false;
    this.status.mesh.renderOrder = 999;
    host.ctx.camera.add(this.status.mesh);
    this.bind(
      this.status.mesh,
      () => {
        if (this.crew.hidden) this.leaveLocker();
        else if (['lost', 'won'].includes(this.host.state().phase)) this.respawn();
      },
      false,
      true,
      // Der Schirm hängt an der Kamera; `A` erledigt dasselbe über `useSpecial`.
      { use: null },
    );
    // **Der Streifen im Blickfeld**: In der Brille ist das DOM unsichtbar, und
    // der Statusschirm kommt nur im Versteck und am Ende. Sauerstoff, Anzug und
    // die drei Aufträge müssen aber die ganze Runde da sein — klein, unten im
    // Blickfeld, an der Kamera wie `status`, ohne Tiefentest, damit keine Wand
    // ihn verdeckt.
    //
    // **Er hängt auch am Desktop dort.** Vorher gab es ihn nur im Headset, und
    // wer die Station am Bildschirm spielte, las seinen Sauerstoff aus einer
    // Zeile im Menü und seine Aufträge aus gar nichts. Zwei Zeilen wie in der
    // 2D-Welt (`map/flatMode.ts`), aus derselben Rechnung (`rules/roundHud.ts`).
    this.hud = this.screen(0.42, 0.15, 640);
    this.hud.mesh.name = 'mission-hud-strip';
    this.hud.mesh.position.set(0, -0.34, -1);
    this.hud.mesh.visible = false;
    this.hud.mesh.material.depthTest = false;
    this.hud.mesh.material.transparent = true;
    this.hud.mesh.renderOrder = 999;
    host.ctx.camera.add(this.hud.mesh);
    this.visor = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 1.25),
      condensationNodeMaterial() ??
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          depthTest: false,
          uniforms: { fogAmount: { value: 0 }, damage: { value: 0 }, time: { value: 0 } },
          vertexShader:
            'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
          fragmentShader: CONDENSATION_FRAGMENT,
        }),
    );
    this.visor.name = 'helmet-condensation';
    this.visor.position.z = -0.58;
    this.visor.renderOrder = 998;
    if (host.ctx.role === 'vr') {
      host.ctx.camera.add(this.visor);
      this.buildSuit();
      // **Der Techniker ist der Space Ranger mit Helm** (gewünscht: _„Als
      // Spieler-Charakter nutze bitte den Space Ranger mit Helm."_): Figur und
      // Raumhelm aus dem Regal, geliehen für die Dauer der Station.
      host.ctx.dress?.(SPACE_RANGER);
      host.ctx.wear('space');
      // In der Brille dreht der Körper mit dem Blick, ohne Schulterblick.
      host.ctx.avatar.turnSlack = 0;
      this.dom.setAttribute('aria-label', 'Haunting Spielsteuerung');
      this.dom.addEventListener('click', this.domClick);
      this.crosshair.setAttribute('aria-hidden', 'true');
      this.optionsRoot.hidden = true;
      this.optionsPanel.setAttribute('aria-label', 'Optionen');
      this.optionsPanel.addEventListener('click', (event) => this.optionsClick(event));
      this.optionsRoot.append(this.optionsPanel);
      // **Die Kopfzeile der Seite geht aus, solange das Schiff läuft**
      // (`haunting.css`, `body.orbital-on #hud`). Sie lag mit `z-index: 5`
      // über dem oberen Rand, den diese Welt selbst braucht — Kompass und
      // Tafel —, und sagte dort dasselbe dreimal: Menü, Verbindung und VR
      // stehen im Zahnrad der Tafel (`shipOptions`). Eine Klasse und kein
      // `hidden`, weil die Seite ihr `hidden` beim Verlassen der Brille selbst
      // wieder setzt (`main.ts`, `onSessionChanged`) und den Streifen sonst
      // mitten in der Runde zurückholte.
      document.body.classList.add('orbital-on');
      this.hudDom.hidden = true;
      this.hudDom.setAttribute('role', 'status');
      this.menuButton.type = 'button';
      this.menuButton.dataset['action'] = 'options';
      this.menuButton.setAttribute('aria-label', 'Menü');
      this.menuButton.innerHTML = '<span></span><span></span><span></span>';
      this.menuButton.addEventListener('click', () => this.showOptions(!this.optionsOpen));
      this.puzzleRoot.hidden = true;
      this.puzzlePanel.setAttribute('role', 'dialog');
      this.puzzlePanel.setAttribute('aria-label', 'Wartungskasten');
      this.puzzlePanel.addEventListener('click', (event) => this.puzzleClick(event));
      this.puzzleRoot.append(this.puzzlePanel);
      this.arrow.hidden = true;
      this.arrow.setAttribute('aria-hidden', 'true');
      this.arrow.append(el('i'), this.arrowLabel);
      this.handsDom.hidden = true;
      this.choreDom.hidden = true;
      for (const [button, hand] of [
        [this.leftButton, 'left'],
        [this.rightButton, 'right'],
      ] as const) {
        button.type = 'button';
        button.dataset['hand'] = hand;
        const name = hand === 'left' ? 'Linke Hand' : 'Rechte Hand';
        button.setAttribute('aria-label', `${name}: tippen benutzt, halten wechselt`);
        button.title = `${name} · tippen: benutzen · halten: wechseln`;
        // **Tippen benutzt, Halten wechselt** — die Hand vor dem Auge benutzt
        // ihr Abzug, der Knopf ist dafür die Hand am Telefon und von oben.
        let held: number | null = null;
        let cycled = false;
        button.addEventListener('pointerdown', () => {
          cycled = false;
          if (held !== null) window.clearTimeout(held);
          held = window.setTimeout(() => {
            held = null;
            cycled = true;
            if (hand === 'left') this.cycleSensor();
            else this.cycleRight();
          }, HAND_HOLD_MS);
        });
        const cancel = (): void => {
          if (held !== null) window.clearTimeout(held);
          held = null;
        };
        button.addEventListener('pointerleave', cancel);
        button.addEventListener('pointercancel', cancel);
        button.addEventListener('contextmenu', (event) => event.preventDefault());
        button.addEventListener('click', () => {
          cancel();
          if (!cycled) this.useHand(hand);
          cycled = false;
        });
        this.handsDom.append(button);
      }
      document.body.append(
        this.handsDom,
        this.choreDom,
        this.menuButton,
        this.arrow,
        this.puzzleRoot,
        this.dom,
        this.crosshair,
        this.optionsRoot,
        this.hudDom,
        this.toast.element,
      );
      // Ducken: `Strg` gehalten — die eine Taste dieser Welt (siehe `crouchHeld`).
      window.addEventListener('keydown', this.keyDown);
      window.addEventListener('keyup', this.keyUp);
      window.addEventListener('blur', this.clearKeys);
      if (host.objectives) {
        this.compass = new ObjectiveCompass();
        document.body.append(this.compass.element);
      }
    }
    this.root.add(this.effects.root);
    this.buildTorch();
    this.paint();
  }

  /**
   * **Die Sonderfälle von `A`** (am Schreibtisch `E`), bevor der Kern nach
   * einem Ding vor der Figur sucht (`HauntingWorld.useForward`): Eine zu Ende
   * gespielte Runde fängt neu an, aus dem Schutzschrank geht es heraus, ein
   * Medkit in der Hand heilt. `true`, wenn einer davon gegriffen hat.
   */
  useSpecial(): boolean {
    if (!this.player) return false;
    if (['lost', 'won'].includes(this.host.state().phase)) {
      this.respawn();
      return true;
    }
    if (this.crew.hidden && !this.crew.simulation) {
      this.leaveLocker();
      this.paint();
      return true;
    }
    // Aus den Augen benutzt die Hand ihr Abzug (`stepHandUse`); `E` gehört
    // dort nur der Welt — Türen, Kisten, Tische.
    if (this.handsArmed()) return false;
    if (this.rightItem === 'medkit') {
      this.heal();
      return true;
    }
    // Die Blendgranate in der Hand: `A` zündet sie (am Desktop auch `G`).
    if (this.rightItem === 'grenade' && this.crew.inventory.includes('stun-grenade')) {
      this.throwGrenade();
      return true;
    }
    return false;
  }

  /** Die Blendgranate zünden, wo man steht, und die Hand wieder der Lampe geben. */
  private throwGrenade(): void {
    this.host.ctx.rig.getHeadPosition(_pos);
    this.host.blastGrenade?.({ x: _pos.x, y: _pos.y, z: _pos.z });
    if (this.rightItem === 'grenade') this.rightItem = 'flashlight';
    this.stamp = '';
    this.paint();
  }

  /**
   * **Die rechte Hand durchschalten**: frei, Lampe, Medkit, Blendgranate, das
   * Ersatzteil — was davon im Inventar ist.
   */
  private cycleRight(): void {
    const items: Array<typeof this.rightItem> = ['off'];
    if (this.sensorMode !== 'flashlight') items.push('flashlight');
    if (this.crew.inventory.includes('medkit')) items.push('medkit');
    if (this.crew.inventory.includes('stun-grenade')) items.push('grenade');
    if (carriedPart(this.host.spec(), this.host.state())) items.push('part');
    this.rightItem = items[(items.indexOf(this.rightItem) + 1) % items.length]!;
    if (this.rightItem === 'flashlight') this.torchLit = true;
    this.host.say(
      {
        off: 'Rechte Hand frei.',
        flashlight: 'Taschenlampe rechts.',
        medkit: 'Medkit in der Hand · Benutzen heilt.',
        grenade: 'Blendgranate in der Hand · Benutzen zündet sie.',
        part: 'Ersatzteil in der Hand.',
      }[this.rightItem],
    );
    this.host.ctx.refreshWorldMenu();
    this.stamp = '';
    this.paint();
  }

  /**
   * **Ob aus den Augen die Maustasten die Abzüge der Hände sind**
   * (`PortalWorld.screenArmed`): Linksklick benutzt die rechte Hand,
   * Rechtsklick die linke — wie die zwei Trigger in der Brille. `E` bleibt
   * für Türen, Kisten und Tische. Gewünscht: _„Ich kann nur items mit "E"
   * aktivieren, die in Hand 2 sind, aber z. B. nicht wenn röntgen gerät in 1
   * liegt."_
   */
  handsArmed(): boolean {
    const ctx = this.host.ctx;
    return (
      this.player &&
      !ctx.topDown &&
      !ctx.renderer.xr.isPresenting &&
      !this.crew.simulation &&
      !this.crew.hidden &&
      this.crew.hp > 0
    );
  }

  /** Die Flanken der zwei Abzüge (`handsArmed`): Linksklick/RT rechts, Rechtsklick/LT links. */
  private stepHandUse(ctx: WorldContext): void {
    const armed = this.handsArmed() && !ctx.menu.isOpen;
    const right = armed && ctx.rig.trigger > 0.5;
    const left = armed && ctx.rig.sighting;
    if (right && !this.rightPulled) this.useHand('right');
    if (left && !this.leftPulled) this.useHand('left');
    this.rightPulled = right;
    this.leftPulled = left;
  }
  private rightPulled = false;
  private leftPulled = false;
  /** Ob Radar oder Röntgengerät in der linken Hand ausgeschaltet ist (`useHand`). */
  private sensorOff = false;

  /**
   * **Was in einer Hand liegt, benutzen** — vom Abzug (`stepHandUse`) oder
   * vom Knopf der Hand (`.orbital-hands`): die Lampe an und aus, das Medkit
   * heilt, die Granate zündet, Radar und Röntgengerät an und aus.
   */
  private useHand(side: Handedness): void {
    if (!this.player || this.crew.simulation || this.crew.hp <= 0) return;
    if (side === 'right') {
      switch (this.rightItem) {
        case 'flashlight':
          this.torchLit = !this.torchLit;
          this.host.say(this.torchLit ? 'Taschenlampe an.' : 'Taschenlampe aus.');
          break;
        case 'medkit':
          this.heal();
          break;
        case 'grenade':
          this.throwGrenade();
          break;
        case 'part':
          this.host.say('Das Ersatzteil gehört an seine Stelle — dort E.');
          break;
        default:
          this.host.say('Rechte Hand ist leer · 2 nimmt etwas.');
      }
    } else {
      switch (this.sensorMode) {
        case 'flashlight':
          this.torchLit = !this.torchLit;
          this.host.say(this.torchLit ? 'Taschenlampe an.' : 'Taschenlampe aus.');
          break;
        case 'radar':
          // Wie der Trigger in der Brille: die Seite _Wonach orten?_.
          this.openRadarMenu();
          break;
        case 'xray':
          this.sensorOff = !this.sensorOff;
          this.host.say(`${HAND_LABEL[this.sensorMode]} ${this.sensorOff ? 'aus' : 'an'}.`);
          break;
        default:
          this.host.say('Linke Hand ist leer · 1 nimmt etwas.');
      }
    }
    this.stamp = '';
    this.paint();
  }

  /** Wonach das Radar ortet — für jedes Gerät in jeder Hand dasselbe. */
  radarTarget: RadarTarget = 'monster';

  /**
   * **_Wonach orten?_ aufmachen** — eine Seite im großen Menü, dasselbe wie
   * jedes andere Menü (`HauntingWorld.menu`, `haunt:radar`). Gemeldet: _„das
   * menü beim metall detector bitte wie die anderen menüs in vr. Das große
   * mit dem X."_ Ein eigenes Menü auf dem Schirm des Geräts gibt es nicht.
   */
  readonly openRadarMenu = (): void => {
    this.host.ctx.refreshWorldMenu();
    this.host.ctx.openMenu?.(RADAR_PAGE, { bare: true });
  };

  /** Eine Zeile in _Wonach orten?_ — gilt für jedes Radar. */
  chooseRadar(target: RadarTarget): void {
    this.radarTarget = target;
    this.host.say(target === 'off' ? 'Radar aus.' : `Radar ortet: ${RADAR_LABELS[target]}.`);
    this.host.ctx.menu.toggle(false);
    this.host.ctx.refreshWorldMenu();
  }

  /**
   * **Wonach das Radar orten kann** (`RadarTool.setTargets`): das Monster, die
   * Markierung der Zentrale und das nächste Teil, das gebraucht wird — dasselbe
   * Ziel, auf das Kompass und Pfeil zeigen (`objectives`).
   */
  private radarTargets(): {
    monster: { x: number; z: number } | null;
    pin: { x: number; z: number } | null;
    item: { x: number; z: number } | null;
  } {
    const state = this.host.state();
    const goals = this.host.objectives?.() ?? [];
    const item = goals.find((goal) => goal.next) ?? goals[0] ?? null;
    return { monster: state.monster ?? null, pin: state.pin ?? null, item: item?.at ?? null };
  }

  /** Die zwei Knöpfe der Hände nachziehen — nur, wenn sich etwas geändert hat. */
  private stepHands(ctx: WorldContext): void {
    const shown =
      this.player &&
      !ctx.renderer.xr.isPresenting &&
      !ctx.menu.isOpen &&
      !this.crew.simulation &&
      this.crew.hp > 0;
    this.handsDom.hidden = !shown;
    if (shown) this.paintHands();
  }

  /** Die Aufschrift der zwei Knöpfe — auch gleich beim Umschalten, nicht erst im nächsten Bild. */
  private paintHands(): void {
    const key = `${this.sensorMode}|${this.rightItem}|${this.sensorOff}`;
    if (key === this.handsShown) return;
    this.handsShown = key;
    this.leftButton.innerHTML = `<span>${HAND_ICON[this.sensorMode]}</span><small>1 · ${HAND_LABEL[this.sensorMode]}${this.sensorOff && (this.sensorMode === 'radar' || this.sensorMode === 'xray') ? ' (aus)' : ''}</small>`;
    this.rightButton.innerHTML = `<span>${HAND_ICON[this.rightItem]}</span><small>2 · ${HAND_LABEL[this.rightItem]}</small>`;
  }

  /**
   * **Liegt nichts vor einem, ist `A` der Lichtschalter.** Der Besitzer hat
   * es so bestellt: „Wenn ich auf keine Kiste oder Tür schaue, will ich mit
   * Benutzen die Taschenlampe an- und ausmachen können." Der Kern hat nichts
   * gefunden (`useForward`), also gilt der Druck der Lampe — außer mitten in
   * einem Handgriff: Wer dabei noch einmal drückt, will nicht das Licht
   * umlegen. `true`, wenn das Licht wirklich umgelegt wurde.
   */
  useEmpty(): boolean {
    if (!this.player || this.crew.simulation || this.crew.hidden || this.crew.hp <= 0) return false;
    if (this.busy || this.handsArmed()) return false;
    // **Nur eine Lampe, die schon in einer Hand liegt** — gemeldet: _„wenn ich
    // hand 2 frei habe und e drücke ist die taschenlampe an. Ist nicht
    // richtig?"_ Eine freie Hand bleibt frei; die Lampe nimmt man mit `2`.
    if (this.rightItem !== 'flashlight' && this.sensorMode !== 'flashlight') return false;
    this.torchLit = !this.torchLit;
    this.host.say(this.torchLit ? 'Taschenlampe an.' : 'Taschenlampe aus.');
    this.stamp = '';
    this.paint();
    return true;
  }

  /**
   * **Was der Kern beim Benutzen eines angemeldeten Dings tut** — dieselben
   * Regeln wie der Trigger am Zeiger (`bind`, `onSelect`), nur ohne Strahl:
   * Reichweite und Richtung hat der Kern schon geprüft (`pickUsable`).
   */
  private useObject(object: THREE.Object3D, run: () => void, wearable: boolean): boolean {
    if (this.crew.simulation && !wearable) return false;
    // Was mit seinem Raum ausgeblendet ist (`setVisibleRooms`), steht hinter
    // einer Wand: nicht vor einem, also auch nicht benutzbar.
    for (let node: THREE.Object3D | null = object; node; node = node.parent)
      if (!node.visible) return false;
    // **In Reichweite — also ein Handgriff.** Auch dann, wenn er gleich
    // abgewiesen wird: Wer zweimal schnell auf dieselbe Tür drückt, meint
    // beim zweiten Mal die Tür und nicht das Licht (`useEmpty`).
    if (this.interactionCooldown > 0) return true;
    if (this.crew.hidden && !this.crew.simulation) {
      this.leaveLocker();
      this.paint();
      return true;
    }
    this.host.ctx.rig.getHeadPosition(this.lastSoundAt);
    this.actionHand = null;
    run();
    this.paint();
    return true;
  }

  /**
   * **Die Werkzeugwahl** (`#hud-tool`): Hand (leer) vom Kern, dann Lampe,
   * Radar, Röntgen und — nur mit einem im Inventar — Medkit. Was gerade in
   * einer der zwei Hände liegt, ist die Wahl; das Ersatzteil ist keine (es
   * steht im Streifen und wird in der Tafel abgelegt).
   */
  toolChoice(): ToolChoice {
    // **Jede Kachel sagt, in welche Hand es geht** — die Lampe fragt, denn sie
    // passt in beide (gewünscht: _„bei "aus den augen" kann ich meine im
    // inventar vorhandenen items nicht schön/gut in die 2 hand legen"_).
    const carried = (id: string): string =>
      this.crew.inventory.includes(id) ? 'linke Hand · 1' : 'nicht dabei';
    const options: ToolOption[] = [
      {
        id: 'flashlight',
        label: 'Taschenlampe',
        icon: this.heldLamp.icon,
        sub: 'linke oder rechte Hand',
        choices: [
          { id: 'flashlight@left', label: 'In die linke Hand · 1' },
          { id: 'flashlight', label: 'In die rechte Hand · 2' },
        ],
      },
      {
        id: 'radar',
        label: 'Bewegungsradar',
        icon: this.handheldRadar.icon,
        sub: carried('radar'),
      },
      { id: 'xray', label: 'Röntgengerät', icon: this.handheldXray.icon, sub: carried('xray') },
    ];
    if (this.crew.inventory.includes('medkit'))
      options.push({ id: 'medkit', label: 'Medkit', icon: 'bag', sub: 'rechte Hand · 2' });
    if (this.crew.inventory.includes('stun-grenade'))
      options.push({ id: 'grenade', label: 'Blendgranate', icon: 'tools', sub: 'rechte Hand · 2' });
    this.choice.options = options;
    const chosen = this.chosen;
    const inHand =
      chosen === null
        ? this.rightItem !== 'flashlight' &&
          this.rightItem !== 'medkit' &&
          this.sensorMode === 'off'
        : chosen === 'flashlight@left'
          ? this.sensorMode === 'flashlight'
          : chosen === 'flashlight' || chosen === 'medkit' || chosen === 'grenade'
            ? this.rightItem === chosen
            : chosen === 'radar' || chosen === 'xray'
              ? this.sensorMode === chosen
              : false;
    // Die Lampe heißt in der Liste `flashlight`, in welcher Hand sie auch liegt.
    this.choice.current = inHand
      ? chosen === 'flashlight@left'
        ? 'flashlight'
        : (chosen as string | null)
      : this.rightItem === 'flashlight' ||
          this.rightItem === 'medkit' ||
          this.rightItem === 'grenade'
        ? this.rightItem
        : this.sensorMode === 'radar' || this.sensorMode === 'xray'
          ? this.sensorMode
          : this.sensorMode === 'flashlight'
            ? 'flashlight'
            : null;
    return this.choice;
  }

  /**
   * **Ein Tipp in der Werkzeugliste.** Lampe und Medkit gehen in die rechte
   * Hand, Radar und Röntgen in die linke — dieselben zwei Reihen wie in der
   * Brille am Gürtel. `null` leert beide: Dunkelheit ist in diesem Haus eine
   * Entscheidung (`threat.ts`). Ein Gerät, das nicht in der Fracht war, sagt
   * es, statt stumm nichts zu tun.
   */
  chooseTool(id: string | null): void {
    const immersive = this.host.ctx.renderer.xr.isPresenting;
    if (id === null) {
      this.rightItem = this.rightItem === 'part' ? 'part' : 'off';
      this.sensorMode = 'off';
      if (immersive) {
        this.host.equip?.('off', 'right');
        this.host.equip?.('off', 'left');
      }
      this.host.say('Beide Hände frei.');
    } else if (id === 'flashlight') {
      this.rightItem = 'flashlight';
      if (this.sensorMode === 'flashlight') this.sensorMode = 'off';
      this.torchLit = true;
      if (immersive) this.host.equip?.('flashlight', 'right');
      this.host.say('Taschenlampe rechts, eingeschaltet.');
    } else if (id === 'flashlight@left') {
      this.sensorMode = 'flashlight';
      if (this.rightItem === 'flashlight') this.rightItem = 'off';
      this.torchLit = true;
      if (immersive) this.host.equip?.('flashlight', 'left');
      this.host.say('Taschenlampe links, eingeschaltet.');
    } else if (id === 'medkit') {
      if (!this.crew.inventory.includes('medkit')) {
        this.host.say('Kein Medkit im Inventar.');
        return;
      }
      this.rightItem = 'medkit';
      this.host.say('Medkit gewählt. Benutzen heilt.');
    } else if (id === 'grenade') {
      if (!this.crew.inventory.includes('stun-grenade')) {
        this.host.say('Keine Blendgranate im Inventar.');
        return;
      }
      this.rightItem = 'grenade';
      this.host.say('Blendgranate in der Hand · Benutzen zündet sie.');
    } else if (id === 'radar' || id === 'xray') {
      if (!this.crew.inventory.includes(id)) {
        this.host.say(`${HAND_LABEL[id]} liegt noch in der Fracht.`);
        return;
      }
      this.sensorMode = id;
      this.sensorOff = false;
      if (immersive) this.host.equip?.(id, 'left');
      this.host.say(
        id === 'radar'
          ? 'Bewegungsradar in der Hand · am Gürtel seitlich ablegbar.'
          : 'Röntgengerät in der Hand · durch den Rahmen nach Fracht suchen.',
      );
    } else return;
    this.chosen = id;
    this.host.ctx.refreshWorldMenu();
    this.stamp = '';
    this.paint();
  }

  /** `Strg` gehalten heißt ducken — solange kein Textfeld den Fokus hat. */
  private readonly keyDown = (event: KeyboardEvent): void => {
    // **`1` und `2`: die Schnellplätze** — linke und rechte Hand durchschalten.
    if (
      (event.code === 'Digit1' || event.code === 'Digit2') &&
      !event.repeat &&
      !isTyping() &&
      !this.host.ctx.renderer.xr.isPresenting &&
      this.player &&
      !this.crew.simulation
    ) {
      if (event.code === 'Digit1') this.cycleSensor();
      else this.cycleRight();
      return;
    }
    // **`G` zündet die Blendgranate** am Schirm — wenn eine im Inventar ist.
    if (
      event.code === 'KeyG' &&
      !event.repeat &&
      !isTyping() &&
      !this.host.ctx.renderer.xr.isPresenting &&
      this.crew.inventory.includes('stun-grenade')
    ) {
      this.throwGrenade();
      return;
    }
    if (!event.code.startsWith('Control') || event.altKey || event.metaKey) return;
    if (this.host.ctx.renderer.xr.isPresenting || isTyping()) return;
    event.preventDefault();
    this.crouchHeld = true;
  };
  private readonly keyUp = (event: KeyboardEvent): void => {
    if (event.code.startsWith('Control')) this.crouchHeld = false;
  };
  private readonly clearKeys = (): void => {
    this.crouchHeld = false;
  };

  /**
   * Die Haltung je Bild ans Gestell — geduckt (also schleichend), solange
   * `Strg` liegt; nie im Versteck, nie ohne Anzug, nie in der Bot-Runde.
   */
  private stepCrouch(dt: number): void {
    const ctx = this.host.ctx;
    if (ctx.renderer.xr.isPresenting || ctx.menu.isOpen) {
      if (this.ownsStance) {
        ctx.rig.updateDesktopCrouch(false, 1);
        this.ownsStance = false;
      }
      return;
    }
    const able = !this.crew.simulation && !this.crew.hidden && this.crew.hp > 0 && this.player;
    this.sneakHeld = !!able && this.crouchHeld;
    // **Von oben sinkt niemand in den Boden.** Das Ducken senkt das Gestell
    // ab — aus den Augen ist das der Blick, der tiefer geht; von oben stand
    // die Figur damit halb im Boden (_„beim schleichen der charakter einfach
    // im boden leicht eingesunken"_). Dort bleibt sie stehen und schleicht
    // nur (`sneaking`, in die Eingabe des Kerns).
    ctx.rig.updateDesktopCrouch(this.sneakHeld && !ctx.topDown, dt);
    this.ownsStance = true;
  }

  /** Ob am Bildschirm gerade geschlichen wird (`Strg`) — für die Eingabe des Kerns. */
  get sneaking(): boolean {
    return this.sneakHeld;
  }
  private sneakHeld = false;

  private get crew() {
    return this.host.state().crew;
  }
  private get player(): boolean {
    return this.host.ctx.role === 'vr';
  }
  /**
   * **Ob Kisten, Konsolen und Medkit antworten** — in der echten Runde und in
   * jeder Übungsrunde, auch der vor dem Start. Gewünscht: _„in einer
   * übungsrunde will ich auch die gegenstände alle sammeln können um die
   * rätsel zu probieren"_. Was man dort einsammelt, nimmt der Start der
   * echten Runde mit dem frischen Stand wieder weg (`newRound`).
   */
  private get active(): boolean {
    const phase = this.host.state().phase;
    return (
      this.player &&
      (phase === 'running' || this.crew.options.test || this.roundMode() === 'practice') &&
      !this.crew.simulation
    );
  }
  /**
   * **In der Übung trägt man alle Teile auf einmal** — „eine Hand, ein
   * Ersatzteil" (`archiveGoals.canCarryPart`) gilt nur, wenn es zählt.
   */
  private get carryFree(): boolean {
    return this.roundMode() === 'practice';
  }
  /**
   * **Ob der Schutzschrank antwortet** — weiter gefasst als `active`: auch in
   * der Übungsrunde vor dem Start (`rules/roundFlow.ts`, `canHide`). Kisten
   * und Konsolen bleiben dort zu, sie gehören der Runde; der Schrank ist zum
   * Ausprobieren da und ändert an ihr nichts.
   */
  private get hideable(): boolean {
    return this.player && !this.crew.simulation && canHide(this.roundMode());
  }
  /**
   * **`active` mit Auskunft** — für Kisten, Konsolen und Medkit. In der Übung
   * vor dem Start sagen sie, dass erst die Runde laufen muss
   * (`rules/roundFlow.roundOnlyNote`), statt den Druck stumm zu schlucken;
   * höchstens alle zwei Sekunden, denn eine Konsole bekommt beim Ziehen
   * viele Eingaben hintereinander.
   */
  private roundOnly(): boolean {
    if (this.active) return true;
    if (!this.player || this.crew.simulation) return false;
    const note = roundOnlyNote(this.roundMode());
    const now = performance.now();
    if (note && now - this.roundOnlySaid > 2000) {
      this.roundOnlySaid = now;
      this.host.say(note);
    }
    return false;
  }
  private roundOnlySaid = -Infinity;
  /**
   * **Eine Meldung kurz einblenden** — am Bildschirm und am Telefon
   * (`ui/shipToast.ts`); die Welt reicht jede Ansage hierher
   * (`HauntingWorld.announce`). In der Brille, ohne Tafel (Zuschauer, Bot-Runde
   * ohne Spieler) und bei offenem Menü nicht: Dort gibt es das Handgelenk.
   */
  flash(text: string): void {
    const ctx = this.host.ctx;
    if (!this.player || ctx.renderer.xr.isPresenting || ctx.menu.isOpen || !text) return;
    if (!this.dom.isConnected || this.dom.hidden) return;
    this.toast.show(text, this.toastSpot());
  }
  /**
   * Wo die Einblendung gerade hingehört — je Bild neu, solange sie steht: Die
   * Tafel wächst oft im selben Augenblick (nach dem Einstieg in den Schrank
   * kommt „Schutzschrank verlassen" dazu), und eine Meldung, die dann unter
   * ihr läge, wäre keine.
   */
  private toastSpot(): ReturnType<typeof toastPlace> {
    const box = (node: Element | undefined): DOMRect | null => {
      if (!node || !node.isConnected) return null;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 ? rect : null;
    };
    // Was schon oben im Bild liegt: Kompass, Tastenhilfe, Werkzeugknopf und
    // die Knöpfe am Glas (am Telefon quer rücken sie nach oben).
    const others = [
      this.compass?.element,
      ...document.querySelectorAll(
        '.hints, #hud-tool, #touch .touch__btn, #touch .touch__stick, #touch .touch__turn',
      ),
    ]
      .map((node) => box(node))
      .filter((rect): rect is DOMRect => rect !== null);
    return toastPlace(
      { width: window.innerWidth, height: window.innerHeight },
      12,
      this.dom.hidden ? null : box(this.dom),
      others,
    );
  }

  private screen(width: number, height: number, pixels = 512): Screen {
    const canvas = document.createElement('canvas');
    canvas.width = pixels;
    canvas.height = Math.round((pixels * height) / width);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    const screen = { mesh, canvas, ctx: canvas.getContext('2d')!, texture };
    this.screens.push(screen);
    return screen;
  }
  /**
   * Ein Ziel für den Zeiger — Strahl und Trigger, am Schirm `E` und Klick.
   *
   * `pokeable` sagt, ob auch die **Berührung** mit der Hand zählt
   * (`Pointer.updatePoke`): Für ein Tastenfeld oder einen Knopf ist Antippen
   * die natürliche Bedienung. Für eine Kistentür ist es eine Falle — siehe
   * `cabinet`.
   */
  private bind(
    object: THREE.Object3D,
    action: (uv: THREE.Vector2 | null) => void,
    wearable = false,
    pokeable = true,
    extra: BindExtra = {},
  ): void {
    if (!this.player) return;
    this.targets.push(object);
    // **Und beim Kern** (`ShipHost.usable`): `A` von oben und `E` am
    // Schreibtisch finden dieses Ding über `pickUsable`, der Saum und der
    // Hinweis über der Figur kommen mit. Der Hinweis ist die Beschriftung des
    // Fadenkreuzes ohne ihr „E: " — oder, was `prompt` gerade sagt.
    const use = extra.use === undefined ? () => action(null) : extra.use;
    const usableOn = extra.usableOn ?? object;
    if (usableOn !== object) this.usableTargets.push(usableOn);
    const intent = extra.interaction;
    if (use)
      this.host.usable?.(
        usableOn,
        {
          use: () => this.useObject(usableOn, use, wearable),
          usePrompt: () => {
            if (extra.prompt) return extra.prompt();
            const text = object.userData.interactionLabel as string | undefined;
            return (text ?? 'Benutzen').replace(/^E:\s*/, '');
          },
          // Ein Getter, weil sich die Absicht mit dem Stand ändert (von innen
          // bietet der Schutzschrank nichts an) — ohne Angabe ein Knopf.
          get interaction() {
            return intent?.();
          },
        },
        extra.radius !== undefined ? { radius: extra.radius } : {},
      );
    this.host.ctx.pointer.add({
      object,
      pokeable,
      ignore: (hand) => wearable && hand === 'left',
      ...(extra.rayPasses ? { rayPasses: extra.rayPasses } : {}),
      onHover: () => {
        this.host.ctx.rig.getHeadPosition(_head);
        object.getWorldPosition(_pos);
        if (_head.distanceTo(_pos) > PANEL_RANGE || (this.crew.simulation && !wearable)) {
          if (this.focusedTarget === object) {
            this.focusedTarget = null;
            this.crosshair.dataset.label = '';
          }
          return;
        }
        this.focusedTarget = object;
        const text = object.userData.interactionLabel as string | undefined;
        if (this.crosshair.dataset.label !== (text ?? 'E: Benutzen'))
          this.crosshair.dataset.label = text ?? 'E: Benutzen';
      },
      onBlur: () => {
        if (this.focusedTarget === object) {
          this.focusedTarget = null;
          this.crosshair.dataset.label = '';
        }
      },
      onSelect: (hit) => {
        this.host.ctx.rig.getHeadPosition(_head);
        object.getWorldPosition(_pos);
        // Zu weit weg ist wie nichts: Was drei Meter entfernt im Strahl liegt,
        // hat man nicht vor sich.
        if (_head.distanceTo(_pos) > PANEL_RANGE || (this.crew.simulation && !wearable)) return;
        if (this.interactionCooldown > 0) return;
        if (this.crew.hidden && !this.crew.simulation) {
          this.leaveLocker();
          this.paint();
          return;
        }
        this.lastSoundAt.copy(hit.point);
        this.actionHand = hit.hand;
        action(hit.uv);
        this.comfort?.pulse('interact', hit.hand);
        this.paint();
      },
    });
  }
  private mesh(
    size: [number, number, number],
    color: number,
    parent: THREE.Object3D,
    at: [number, number, number],
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.25 }),
    );
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  }

  private buildCabinets(): void {
    const spec = this.host.spec();
    const layout = stationLayout(spec);
    // Was in welcher Kiste liegt, würfelt das Schiff nicht mehr selbst: Es
    // liest dieselbe Liste wie Karte, Netz und Archiv (`rules/cargo.ts`).
    for (const slot of cargoOf(spec)) {
      const at = layout.find((p) => p.id === slot.id);
      if (!at) continue;
      this.cabinet(
        slot.id,
        slot.roomId,
        new THREE.Vector3(at.x, 0, at.z),
        slot.loot.kind === 'empty' ? '' : cargoKey(slot),
        at.yaw,
        cargoLabel(slot),
        cargoKey(slot),
        slot.mark,
      );
    }
    for (const room of spec.rooms) {
      const safe = layout.find((p) => p.id === `locker-${room.id}`)!;
      this.locker(
        room.id,
        new THREE.Vector3(safe.x, 0, safe.z),
        safe.yaw,
        lockerCode(spec.seed, room.id),
      );
    }
    this.cabinet('test-supply', '', new THREE.Vector3(2.8, 0, APRON.z * TILE + 0.7), 'test-kit');
  }
  private cabinet(
    id: string,
    room: string,
    at: THREE.Vector3,
    loot: string,
    yaw = 0,
    mark = 'Fracht',
    key = loot || id,
    badgeMark?: CargoMark,
  ): void {
    const { root: g, door: leaf, lootMount, screenMount } = buildCargoCabinet(badgeMark);
    g.position.copy(at);
    g.rotation.y = yaw;
    g.name = id;
    // Das Kennzeichen steht außen auf dem Blatt — als Farbband und Nummer am
    // Modell (`fixtureModels.buildCargoCabinet`) und hier noch einmal in
    // Schrift: Wer „Kiste 2, blaues Band" zugerufen bekommt, muss beides an
    // der Kiste wiederfinden können, im Licht wie im Kegel der Lampe.
    const badge = label(loot === 'test-kit' ? 'TESTAUSRÜSTUNG' : mark.toUpperCase(), 0.65, 0.13);
    badge.position.copy(screenMount).sub(leaf.position);
    leaf.add(badge);
    // **Eine leere Kiste bekommt kein Modell und kein Schild.** Sie ist von
    // außen keine andere Kiste als die volle — das ist der ganze Sinn —, und
    // wer sie aufmacht, sieht nichts, statt ein leeres Regal mit Beschriftung.
    const lootMesh = loot
      ? this.mesh([0.36, 0.2, 0.28], loot === 'medkit' ? 0xc9ddcb : SHIP.amber, g, [
          lootMount.x,
          lootMount.y,
          lootMount.z,
        ])
      : null;
    // Ersatzteil und Medkit aus dem Regal (`world3d/stationProps.ts`).
    if (lootMesh) dressMesh(lootMesh, loot === 'medkit' ? MEDKIT_MODEL : PART_MODEL);
    // **Hier hing einmal ein amberfarbenes Schild mit dem Inhalt am Schrank**,
    // dauerhaft sichtbar, quer durch den halben Raum lesbar. Es war das
    // größte Leck: Solange es hing, war jede Frage an den Archivar überflüssig
    // — und bei einem Menschen am Archiv wäre es sein ganzer Platz gewesen.
    // Was drin liegt, sagt jetzt das Röntgengerät (`scanner`) oder die offene
    // Kiste selbst.
    const scanner = label(mark, 0.7, 0.16, SHIP.cyan);
    scanner.material.depthTest = false;
    scanner.material.transparent = true;
    scanner.material.opacity = 0.85;
    scanner.position.set(0, 0.75, 0.34);
    scanner.renderOrder = 50;
    scanner.visible = false;
    g.add(scanner);
    this.cabinets.push({
      id,
      room,
      group: g,
      leaf,
      loot,
      mark,
      key,
      lootMesh,
      scanner,
      scanSubject: lootMesh ? { object: lootMesh } : null,
      at,
      leafY: leaf.position.y,
      leafHeight: 1.15,
      glow: [],
      glowDressed: false,
    });
    g.userData.roomId = room;
    this.root.add(g);
    leaf.userData.interactionLabel = 'E: Frachtschrank öffnen / schließen';
    // **Die Tür reagiert auf den Trigger, nicht auf die Hand.** In der Brille
    // gilt eine Berührung sonst als „Benutzen" (`Pointer.updatePoke`, auch mit
    // dem Controller), und wer vor einer Kiste steht, hat die Hand ständig an
    // ihrem Blatt: Der Trigger fing den Balken an, die Hand am Blatt brach ihn
    // gleich wieder ab (`openCabinet` — derselbe Knopf bricht ab), und die
    // Kiste ging in VR nie auf. Eine Tür von gut einem Meter ist kein Knopf,
    // den man antippt; das Ersatzteil dahinter darf man weiter greifen.
    // **`A` vor der offenen Kiste nimmt das Teil** und schließt sie nicht:
    // Von oben liegt das Blatt vor dem Teil, und `pickUsable` nähme sonst
    // immer das Blatt. Erst leer, dann geht sie mit demselben Druck zu.
    const exposed = (): boolean =>
      !!lootMesh && this.crew.opened.includes(id) && !this.crew.inventory.includes(id);
    //
    // **Beim Kern hängt der ganze Schrank** (`usableOn`) und nicht das Blatt:
    // Der Saum legt sich um den Kasten, und in der Brille ist er die Greifbox
    // der Hand — auch dann noch, wenn das Blatt offen nur ein Streifen ist.
    // Trigger oder Greif-Taste (`shipHandUse.SHIP_HAND_USE`) tun dasselbe wie
    // `A`: öffnen, das Teil nehmen, hineinsehen, schließen.
    const use = (): void => (exposed() ? this.takeLoot(id) : this.openCabinet(id));
    this.bind(leaf, () => this.openCabinet(id), false, false, {
      use,
      prompt: () =>
        exposed()
          ? `${lootLabel(this.host.spec(), loot)} nehmen`
          : 'Frachtschrank öffnen / schließen',
      usableOn: g,
      radius: CABINET_USE_RADIUS,
      interaction: () => SHIP_HAND_USE,
      rayPasses: this.freeRay,
    });
    // Und für eine Hand mit Lampe oder Radar der Zeiger auf dem ganzen Kasten.
    this.bind(g, use, false, false, { use: null, rayPasses: this.toolRay(g) });
    if (lootMesh) {
      lootMesh.userData.interactionLabel = `E: ${lootLabel(this.host.spec(), loot)} nehmen`;
      // Das Teil bietet sich erst an, wenn es offen daliegt — vorher nähme die
      // Hand an der Tür womöglich das Teil dahinter statt der Tür und täte nichts.
      this.bind(lootMesh, () => this.takeLoot(id), false, true, {
        interaction: () => (exposed() ? SHIP_HAND_USE : 'none'),
        rayPasses: this.freeRay,
      });
    }
  }
  /** Der Laser einer **freien** Hand geht hindurch: Sie bedient den Schrank über den Kern. */
  private readonly freeRay = (hand: Handedness | null): boolean =>
    shipRayPasses(hand, (one) => this.host.handFree?.(one) ?? false);
  /**
   * Nur der Laser einer Hand mit Werkzeug trifft den ganzen Kasten — und nur
   * in Reichweite (`PANEL_RANGE`): Ein Schrank am anderen Ende des Raums
   * schluckte sonst den Trigger der Lampe, ohne selbst etwas zu tun. Der
   * Schirm und freie Hände gehen hindurch.
   */
  private toolRay(object: THREE.Object3D): (hand: Handedness | null) => boolean {
    return (hand) => {
      if (hand === null || this.freeRay(hand)) return true;
      this.host.ctx.rig.getHeadPosition(_head);
      return object.getWorldPosition(_pos).distanceTo(_head) > PANEL_RANGE;
    };
  }
  /**
   * **Eine Kiste aufklappen kostet fünf Sekunden** (`rules/chore.ts`) — und
   * wer dabei losgeht, hat sie umsonst getan. Umschauen ist erlaubt: Gemessen
   * wird die Stelle, nicht der Blick.
   *
   * Zumachen und Hineinsehen kosten nichts: Der Deckel ist schon offen, und
   * eine zweite Wartezeit vor „Leer." wäre nur eine Strafe fürs Nachsehen.
   */
  private openCabinet(id: string): void {
    if (!this.roundOnly()) return;
    if (this.chore) {
      // **Derselbe Knopf bricht nicht mehr ab**, er sagt, wie weit es ist —
      // gemeldet: _„warum wird der schrank öffnen denn abgebrochen? […] das
      // wäre gut, dass ich den schrank entweder öffnen kann und einfach nichts
      // drin ist, oder es steht warum ich diesen nicht öffnen kann."_ Wer
      // nachdrückt, weil er nicht sah, dass etwas passiert, will die Kiste
      // aufhaben. Abbrechen heißt weggehen (`stepChore`).
      const running = this.chore;
      if (running.id === id) {
        this.host.say(`${running.label} … noch ${Math.ceil(running.left)} s, stillstehen.`);
        return;
      }
      // Eine andere Kiste: die erste ist damit aufgegeben.
      this.chore = null;
      this.host.say(`${running.label} abgebrochen — andere Kiste gewählt.`);
    }
    if ((id === 'test-supply' || id.startsWith('training')) && !this.crew.options.test) {
      this.host.say(`Testschrank: zuerst „${FLOW.practice}" wählen.`);
      return;
    }
    const box = this.cabinets.find((c) => c.id === id);
    if (!this.crew.opened.includes(id)) {
      this.host.ctx.rig.getHeadPosition(_head);
      this.chore = {
        kind: 'cargo',
        id,
        label: `${box?.mark ?? 'Kiste'} öffnen`,
        at: { x: _head.x, z: _head.z },
        left: CARGO_OPEN_SECONDS,
        total: CARGO_OPEN_SECONDS,
      };
      this.host.say(
        `${box?.mark ?? 'Kiste'}: ${CARGO_OPEN_SECONDS} s stillstehen, dann ist sie offen.`,
      );
      return;
    }
    if (box && !box.loot && !this.crew.inventory.includes(box.key)) {
      // **Die leere Kiste kostet zwei Griffe.** Aufmachen macht Geräusch,
      // Hineinsehen kostet den zweiten Moment — und erst danach ist sie
      // erledigt und leuchtet nirgends mehr als Ziel.
      this.crew.inventory.push(box.key);
      this.host.say('Leer.');
      this.sound('door');
      return;
    } else this.crew.opened = this.crew.opened.filter((x) => x !== id);
    this.sound('door');
  }
  /**
   * **Den laufenden Handgriff weiterzählen** (`rules/chore.ts`). Abgebrochen
   * wird, wer sich von der Stelle rührt — ein gedrehter Kopf zählt nicht —,
   * und auch, wer sich versteckt oder die Runde verlässt.
   */
  private stepChore(dt: number, head: THREE.Vector3): void {
    const chore = this.chore;
    if (!chore) return;
    const steady =
      this.active && !!this.player && !this.crew.hidden && this.host.state().phase === 'running';
    // In der Brille ist der Kopf der Mensch: Vorbeugen ist kein Weggehen
    // (`rules/chore.ts`, `CHORE_LEASH_HEADSET`).
    const leash = this.host.ctx.renderer.xr.isPresenting ? CHORE_LEASH_HEADSET : CHORE_LEASH;
    const step = stepChore(chore, dt, { x: head.x, z: head.z }, steady, leash);
    if (step.kind === 'running') {
      this.chore = step.chore;
      return;
    }
    this.chore = null;
    if (step.kind === 'broken') {
      // **Mit Grund** — eine Meldung ohne ihn liest sich wie „geht nicht".
      const why = this.crew.hidden
        ? 'du bist in den Schutzschrank gestiegen'
        : this.host.state().phase !== 'running'
          ? 'die Runde ist vorbei'
          : 'du bist losgegangen — beim Öffnen stillstehen';
      this.host.say(`${chore.label} abgebrochen: ${why}.`);
      return;
    }
    if (!this.crew.opened.includes(chore.id)) this.crew.opened.push(chore.id);
    this.sound('door');
  }

  /** Den Balken in der Bildmitte nachziehen (`choreDom`) — nicht in der Brille. */
  private paintChoreDom(): void {
    const chore = this.chore;
    const shown = !!chore && !this.host.ctx.renderer.xr.isPresenting;
    this.choreDom.hidden = !shown;
    if (!chore || !shown) return;
    if (this.choreDom.dataset['label'] !== chore.label) {
      this.choreDom.dataset['label'] = chore.label;
      this.choreDom.innerHTML = '<span></span><i><b></b></i>';
      this.choreDom.querySelector('span')!.textContent = `${chore.label} · stillstehen`;
    }
    const bar = this.choreDom.querySelector('b') as HTMLElement | null;
    if (bar) bar.style.width = `${Math.round(choreProgress(chore) * 100)}%`;
  }

  /** Der Handgriff, an dem gerade gearbeitet wird — für den Streifen und Tests. */
  get busy(): Readonly<Chore> | null {
    return this.chore;
  }

  /**
   * **Der Archivar funkt auch, wenn er ein Bot ist** (`rules/archiveRadio.ts`).
   *
   * Der Besitzer hat es in einem Satz gesagt: „Ich will in VR, wenn ich mit
   * Bots spiele, auch die Hilfe-Kommunikation vom Archivar." Bis hierher
   * bekam er dessen Auskunft **still** — die Zielkiste leuchtete, ein Tipp auf
   * die Karte schlug die Akte auf. In der Brille schaut aber niemand auf eine
   * Karte, während hinter ihm eine Tür knarrt.
   *
   * Gefunkt wird nur, wo in der Zentrale ein Bot das Archiv hält
   * (`rules/roundSetup.botArchivist`): Sitzt dort ein Mensch, ist das Sagen sein Platz,
   * und eine Stimme daneben nähme ihm seinen einzigen Beitrag weg. Und nur für
   * den, der die Runde spielt — in der Bot-Runde redet der Techniker aus
   * Zahlen selbst (`rules/technicianBot.ts`, über den Kern `flatKernel.ts`).
   */
  private stepArchiveRadio(): void {
    const state = this.host.state();
    const helping =
      this.active &&
      !!this.player &&
      !this.crew.simulation &&
      state.phase === 'running' &&
      botArchivist(loadSetup());
    if (!helping) {
      this.radioed = '';
      return;
    }
    const call = archiveRadio(this.host.spec(), state);
    if (!call || call.key === this.radioed) return;
    this.radioed = call.key;
    this.host.say(call.text);
  }

  private takeLoot(id: string): void {
    const c = this.cabinets.find((c) => c.id === id);
    if (!c || !this.active || !this.crew.opened.includes(id) || this.crew.inventory.includes(id))
      return;
    const spec = this.host.spec();
    const state = this.host.state();
    const part = spec.tasks.some((t) => t.id === c.loot);
    // **Eine Hand, ein Ersatzteil.** Die zweite Kiste geht auf, das Teil darin
    // bleibt liegen — sonst sammelte man in Ruhe alle drei ein und klapperte
    // danach die Konsolen ab, und der halbe Weg durch das Schiff fiele weg.
    // Die Kiste bleibt dabei **offen und unerledigt**: Wer zurückkommt, findet
    // sie so vor, wie er sie verlassen hat.
    if (part && !this.carryFree && !canCarryPart(spec, state)) {
      this.host.say(fullHandsText(spec, state));
      this.sound('error');
      return;
    }
    if (c.loot === 'test-kit') {
      if (!this.crew.options.test) return;
      for (const item of ['radar', 'xray', 'medkit'])
        if (!this.crew.inventory.includes(item)) this.crew.inventory.push(item);
      state.taken = spec.tasks.map((t) => t.id);
    } else if (part) {
      // **`taken` sagt „war einmal draußen", `inventory` sagt „ist in der
      // Hand".** Bis eben kannte das Schiff nur `taken`, und weil das nie
      // wieder herausgenommen wird, hätte ein abgelegtes Teil die Konsole
      // weiter aufgesperrt. Die 2D-Runde macht es seit jeher so; jetzt beide.
      if (!state.taken.includes(c.loot)) state.taken.push(c.loot);
      this.crew.inventory.push(c.loot);
      this.forgetDropped(c.loot);
      this.holdPart();
    } else this.crew.inventory.push(c.loot);
    this.crew.inventory.push(id);
    // **In der Brille bleibt in den Händen, was dort war** — gemeldet: _„wenn
    // ich etwas aus dem schrank nehme, […] dann habe ich das item und direkt
    // eine taschenlampe in der hand, aber nicht mehr die items die ich davor
    // hatte. Das ist falsch."_ Ein Teil kommt in die freie Hand
    // (`choosePartHand`), Werkzeuge stehen im Inventar und am Gürtel.
    if (part) this.choosePartHand();
    this.host.say(
      part
        ? `${lootLabel(spec, c.loot)} in der Hand. ${this.targetCall(c.loot)}`
        : `${lootLabel(spec, c.loot)} aufgenommen · Werkzeuge greifen und seitlich am Gürtel ablegen. Web: 1 / 2 wechseln.`,
    );
    this.sound('success');
    this.paint();
    this.host.ctx.refreshWorldMenu();
  }

  /**
   * **Was der Archivar dazu sagt** — und ob er überhaupt jemand ist, der
   * etwas sagt.
   *
   * Sitzt am Archiv ein **Bot**, gibt es niemanden zum Fragen: Dann sagt er
   * den Zielraum an, sobald das Teil in der Hand ist. Sitzt dort ein
   * **Mensch**, ist genau das seine Aufgabe — und der Techniker bekommt hier
   * nur den Hinweis, dass er fragen muss. Dieselbe Regel wie beim HUD-Streifen
   * (`hudTasksVisible`) und bei der Zielgenauigkeit (`goalPrecision`).
   */
  private targetCall(itemId: string): string {
    const order = archiveGoals(this.host.spec(), this.host.state()).find(
      (one) => one.itemId === itemId,
    );
    if (!powersOf(loadSetup()).archive)
      return 'Archiv fragen, wohin damit. Ablegen: G / Taste im Panel.';
    return order?.console
      ? `Archiv: damit in ${order.console.roomName} — ${order.title}. Ablegen: G.`
      : 'Ablegen: G.';
  }

  /**
   * **Das Ersatzteil aus der Hand legen.**
   *
   * Es fällt nicht, es wird abgestellt: Der Gürtel zeigt, dass ein Werkzeug,
   * das man loslässt, dort liegt, wo man stand — mehr Physik braucht ein
   * Ersatzteil nicht, und ein Teil, das unter eine Konsole rollt, wäre eine
   * verlorene Runde. Wo es liegt, geht in den Stand (`HauntState.dropped`);
   * der Archivar sieht es aber erst, wenn es `DROPPED_SEEN` Sekunden dort
   * liegt (`rules/archiveGoals.ts`).
   */
  dropPart(): void {
    const spec = this.host.spec();
    const state = this.host.state();
    const id = carriedPart(spec, state);
    // Außerhalb der Runde sagt die Taste gar nichts: Wer im Van auf `G`
    // kommt, soll keine Meldung bekommen, die er nicht abbestellen kann.
    if (!this.active) return;
    if (!id) {
      this.host.say('Kein Ersatzteil in der Hand.');
      return;
    }
    const held = this.crew.inventory.indexOf(id);
    if (held >= 0) this.crew.inventory.splice(held, 1);
    this.host.ctx.rig.getHeadPosition(_head);
    // In der Brille fällt es dort hin, wo die Hand es loslässt.
    const grip = this.host.ctx.renderer.xr.isPresenting
      ? this.host.ctx.input.get(this.partHand)?.grip
      : null;
    if (grip) grip.getWorldPosition(_head);
    const dropped: DroppedPart = { id, x: _head.x, z: _head.z, since: state.time };
    state.dropped = [...(state.dropped ?? []).filter((one) => one.id !== id), dropped];
    this.freePart();
    this.host.say(`${lootLabel(spec, id)} abgelegt. Wieder aufnehmen: Benutzen.`);
    this.sound('door');
    this.paint();
    this.host.ctx.refreshWorldMenu();
  }

  /**
   * **Ein Teil in die rechte Hand — und die Lampe wandert nach links.**
   * Bis hierher verschwand die Taschenlampe, sobald man ein Ersatzteil trug,
   * und der Weg zur Konsole lag im Dunkeln: Gemeldet als _„Irgendwie ist die
   * Beleuchtung komplett kaputt gegangen?"_ — mit dem Wartungsschlüssel in
   * der Hand. In der Brille tat die Lampe das schon (`equip('flashlight',
   * 'left')`); am Bildschirm jetzt auch, solange die linke Hand frei war.
   */
  private holdPart(): void {
    if (this.rightItem === 'flashlight' && this.torchLit && this.sensorMode === 'off') {
      this.sensorMode = 'flashlight';
      this.lampMovedLeft = true;
    }
    this.rightItem = 'part';
  }

  /** Das Teil ist weg (abgelegt oder verbaut): die Lampe zurück nach rechts. */
  private freePart(): void {
    if (this.rightItem === 'part') this.rightItem = 'flashlight';
    if (this.lampMovedLeft && this.sensorMode === 'flashlight') this.sensorMode = 'off';
    this.lampMovedLeft = false;
  }
  /** Ob die Lampe nur wegen eines getragenen Teils links hängt (`holdPart`). */
  private lampMovedLeft = false;

  /** Ein liegendes Teil wieder aufnehmen — wenn die Hand frei ist. */
  private takeDropped(id: string): void {
    const spec = this.host.spec();
    const state = this.host.state();
    if (!this.roundOnly()) return;
    if (!this.carryFree && !canCarryPart(spec, state)) {
      this.host.say(fullHandsText(spec, state));
      this.sound('error');
      return;
    }
    this.forgetDropped(id);
    this.crew.inventory.push(id);
    this.holdPart();
    this.choosePartHand();
    this.host.say(`${lootLabel(spec, id)} wieder in der Hand. ${this.targetCall(id)}`);
    this.sound('success');
    this.paint();
    this.host.ctx.refreshWorldMenu();
  }

  /** Das Teil liegt nicht mehr da — weder im Stand noch als Modell im Gang. */
  private forgetDropped(id: string): void {
    const state = this.host.state();
    if (state.dropped?.length) state.dropped = state.dropped.filter((one) => one.id !== id);
    const mesh = this.droppedParts.get(id);
    if (mesh) mesh.visible = false;
  }

  /**
   * **Die liegenden Teile im Gang nachführen** — aus dem Stand, nicht aus dem
   * Gedächtnis dieser Klasse.
   *
   * So sieht auch ein Techniker, der mitten in der Runde dazukommt oder dessen
   * Stand vom Gastgeber kommt, was auf dem Boden liegt. Gebaut wird ein Modell
   * beim ersten Mal, danach nur noch gestellt und ein- oder ausgeblendet.
   */
  private stepDropped(): void {
    const state = this.host.state();
    const lying = state.dropped ?? [];
    for (const [id, mesh] of this.droppedParts) {
      const part = lying.find((one) => one.id === id);
      mesh.visible = !!part;
      if (part) mesh.position.set(part.x, 0.16, part.z);
    }
    for (const part of lying) {
      if (this.droppedParts.has(part.id)) continue;
      const mesh = this.mesh([0.28, 0.16, 0.22], SHIP.amber, this.root, [part.x, 0.16, part.z]);
      dressMesh(mesh, PART_MODEL);
      mesh.name = `dropped-${part.id}`;
      mesh.userData.interactionLabel = `E: ${lootLabel(this.host.spec(), part.id)} aufnehmen`;
      this.droppedParts.set(part.id, mesh);
      this.bind(mesh, () => this.takeDropped(part.id));
    }
  }

  private locker(id: string, at: THREE.Vector3, yaw: number, code: string): void {
    const { root: group, door: leaf } = buildSafetyLocker();
    const parts = [...group.children];
    group.position.copy(at);
    group.rotation.y = yaw;
    const title = label('SCHUTZSCHRANK', 0.75, 0.14);
    title.position.set(0, 2.04, 0.415);
    group.add(title);
    const keypad = this.screen(0.6, 0.58, 256);
    keypad.mesh.position.set(0, 1.4, 0.425);
    group.add(keypad.mesh);
    keypad.mesh.userData.locker = id;
    keypad.mesh.userData.interactionLabel = 'E: In den Schutzschrank';
    group.userData.roomId = id;
    this.root.add(group);
    this.lockers.push({
      id,
      group,
      leaf,
      leafY: leaf.position.y,
      leafHeight: 1.95,
      code,
      open: false,
      parts,
      wreck: null,
      slits: null,
      ghost: null,
    });
    const press = (): void => {
      if (!this.hideable) return;
      const locker = this.lockers.find((l) => l.id === id)!;
      if (locker.open) {
        this.enterLocker(locker);
        return;
      }
      this.lockerDigit(id, 0);
    };
    // **Angemeldet ist der ganze Schrank, nicht das Tastenfeld** (`usableOn`).
    // Bis hierher war das Tastenfeld — 60 cm Schirm auf einem Kasten von
    // 2,2 m — das einzige, was auf Trigger, `A` oder Saum antwortete; wer in
    // der Brille auf die Tür zielte, traf nichts. Jetzt leuchtet der Kasten,
    // und in der Brille steigt eine freie Hand mit Trigger oder Greif-Taste
    // ein (`shipHandUse`), der Laser geht dafür durch das Tastenfeld hindurch.
    // Angetippt wird es weiter, wie es draufsteht.
    this.bind(
      keypad.mesh,
      (uv) => {
        if (uv) press();
      },
      false,
      true,
      {
        use: press,
        usableOn: group,
        radius: LOCKER_USE_RADIUS,
        interaction: () => lockerInteraction(!!this.crew.hidden),
        rayPasses: (hand) => hand !== null,
      },
    );
    // Eine Hand mit Lampe oder Radar zielt weiter mit dem Zeiger — auf den
    // ganzen Kasten, und ihr Trigger gehört dann ihm und nicht der Lampe.
    this.bind(group, press, false, false, { use: null, rayPasses: this.toolRay(group) });
  }
  /**
   * **Der Schutzschrank hat keinen Code mehr** — ein Tipp, und man ist drin;
   * ein zweiter, und man ist draußen. Genau wie in der 2D-Welt. Der Code war
   * eine Frage an den Archivar mitten auf der Flucht, und die Flucht hat
   * dafür keine drei Sekunden: Wer vor der Kabine stand und die erste Ziffer
   * suchte, war schon gestellt. `digit` bleibt in der Signatur, weil das
   * Tastenfeld und das Panel ihn noch schicken; er sagt nichts mehr.
   */
  private lockerDigit(id: string, _digit: number): void {
    if (!this.hideable) return;
    if (this.crew.hidden) {
      this.leaveLocker();
      return;
    }
    if (!this.inLockerRoom(id)) return;
    const locker = this.lockers.find((l) => l.id === id);
    if (!locker) return;
    if (this.wrecked(id)) {
      this.refuseWreck();
      return;
    }
    this.enterLocker(locker);
  }
  private enterLocker(locker: Locker): void {
    if (this.crew.hidden) {
      this.leaveLocker();
      return;
    }
    if (!this.inLockerRoom(locker.id)) return;
    if (this.wrecked(locker.id)) {
      this.refuseWreck();
      return;
    }
    this.host.ctx.rig.getHeadPosition(this.lockerHome);
    this.lockerHome.y = 0;
    // **Mit dem Gesicht zur Tür.** Die Front des Schranks — Tastenfeld, Tür,
    // Lüftungsschlitze — liegt auf seiner lokalen +z-Seite, ein Rig schaut
    // entlang −z: also die Drehung des Schranks plus π. Wer hineintippt,
    // schaut danach durch die Schlitze in den Raum und sieht das Monster
    // kommen; vorher stand man so, wie man gerade gestanden hatte — nicht
    // selten mit dem Rücken zur Tür, vor einer blassen Rückwand.
    this.host.travel(locker.group.position.clone(), locker.group.rotation.y + Math.PI);
    this.crew.hidden = locker.id;
    locker.open = false;
    // Derselbe Druck, der hineinbrachte, führt nicht gleich wieder hinaus
    // (`stepLockerExit` läuft im selben Bild danach).
    this.interactionCooldown = 0.2;
    this.ghostLocker(locker, true);
    // Hinaus geht es mit dem Knopf des Geräts, das gerade bedient
    // (`useSpecial`): `E`, `A` am Glas, `Ⓐ` am Pad — oder in der Tafel.
    const pads = document.getElementById('touch');
    const device = hintDevice(padNav.device, pads !== null && !pads.hidden);
    this.host.say(
      this.host.ctx.renderer.xr.isPresenting
        ? 'Geschützt. Trigger oder Greifen, um herauszutreten.'
        : device === 'keyboard'
          ? 'Geschützt. E drücken, um herauszutreten.'
          : 'Geschützt. A drücken, um herauszutreten.',
    );
    this.sound('door');
  }
  /**
   * **Der Schrank als Geist, mit Lüftungsschlitzen.** Wer drinsteckt, stand
   * vorher in einem Kasten, dessen Rückseiten der Renderer wegließ — der Raum
   * schien durch die Wände, als gäbe es keinen Schrank. Jetzt bleibt er da,
   * aber durchsichtig: Jedes Teil bekommt eine eigene, blasse Kopie seines
   * Materials (die Originale teilen sich alle Möbel, also nie anfassen), und
   * vor den Augen liegen dunkle Schlitze, durch die man hinaussieht. Beim
   * Heraustreten kommt alles zurück, Kopien werden entsorgt.
   */
  private ghostLocker(locker: Locker, on: boolean): void {
    if (on === !!locker.ghost) return;
    if (!on) {
      locker.ghost?.();
      locker.ghost = null;
      return;
    }
    const restores: Array<() => void> = [];
    // **Der ganze Schrank** und nicht nur die gebauten Teile: Das Modell aus
    // dem Regal hängt daneben in derselben Gruppe und kommt erst nach — aus
    // den Augen stand es als blaue Wand vor dem Gesicht (gemeldet: _„bei aus
    // den augen, soll der schutz schrank genau wie in vr auch durchsichtig
    // werden"_). Was später noch lädt, holt `stepLockerGhost` nach.
    locker.group.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || insideOf(node, locker.slits)) return;
      const mesh = node as THREE.Mesh;
      const original = mesh.material;
      if (isGhost(original)) return;
      const pale = (Array.isArray(original) ? original : [original]).map((one) => {
        const copy = one.clone();
        copy.userData[LOCKER_GHOST] = true;
        copy.transparent = true;
        copy.opacity = LOCKER_GHOST_OPACITY;
        copy.side = THREE.DoubleSide;
        copy.depthWrite = false;
        return copy;
      });
      mesh.material = Array.isArray(original) ? pale : pale[0]!;
      restores.push(() => {
        mesh.material = original;
        for (const copy of pale) copy.dispose();
      });
    });
    if (!locker.slits) {
      locker.slits = buildLockerSlits();
      locker.group.add(locker.slits);
    }
    locker.slits.visible = true;
    const slits = locker.slits;
    restores.push(() => {
      slits.visible = false;
    });
    locker.ghost = () => {
      for (const restore of restores) restore();
    };
  }
  /**
   * **Was im Schrank nachlädt, wird auch durchsichtig** — zweimal je Sekunde
   * nachgesehen, solange man drinsteckt (`ghostLocker`).
   */
  private stepLockerGhost(dt: number): void {
    this.lockerGhostClock -= dt;
    if (this.lockerGhostClock > 0) return;
    this.lockerGhostClock = 0.5;
    const locker = this.lockers.find((one) => one.id === this.crew.hidden);
    if (!locker?.ghost) return;
    let solid = false;
    locker.group.traverse((node) => {
      if (solid || !(node instanceof THREE.Mesh) || insideOf(node, locker.slits)) return;
      if (!isGhost((node as THREE.Mesh).material)) solid = true;
    });
    if (!solid) return;
    this.ghostLocker(locker, false);
    this.ghostLocker(locker, true);
  }
  private lockerGhostClock = 0;

  /** Ob diese Kabine ein Wrack ist — die Liste steht im Stand (`HauntState.destroyed`). */
  private wrecked(id: string): boolean {
    return this.host.state().destroyed.includes(id);
  }
  private refuseWreck(): void {
    this.host.say('Die Kabine ist zerstört — sie schützt niemanden mehr. Eine andere suchen.');
    this.sound('error');
  }
  /**
   * **Das Modell tauschen**, sobald die Kabine als zerstört gilt — oder
   * zurück, wenn eine neue Runde die Liste leert. Das heile Modell bleibt
   * unsichtbar im Baum, weil Schild und Tastenfeld daran hängen und weil ein
   * Wrack in derselben Runde nie wieder heil wird; das Wrack kommt dazu und
   * geht mit seinen Ressourcen wieder weg.
   */
  private setWrecked(locker: Locker, wrecked: boolean): void {
    for (const part of locker.parts) part.visible = !wrecked;
    if (wrecked && !locker.wreck) {
      locker.wreck = buildBrokenLocker().root;
      locker.group.add(locker.wreck);
    } else if (!wrecked && locker.wreck) {
      locker.group.remove(locker.wreck);
      disposeObject(locker.wreck);
      locker.wreck = null;
    }
    locker.open = false;
  }
  private inLockerRoom(id: string): boolean {
    this.host.ctx.rig.getHeadPosition(_head);
    return (
      roomAt(this.host.spec(), Math.floor(_head.x / TILE), Math.floor(_head.z / TILE))?.id === id
    );
  }
  /**
   * Aus dem Schutzschrank heraus — auch von außen gerufen, wenn die Welt den
   * Spieler aus dem Boden rettet (`HauntingWorld.unstickPlayer`): Wer im
   * Schrank steckt, ist eingefroren, und ein Versetzen ohne dieses Auftauen
   * ließe ihn am neuen Ort stehen, als stünde er noch im Schrank.
   */
  leaveLocker(): void {
    if (!this.crew.hidden) return;
    if (this.crew.simulation) {
      this.crew.hidden = '';
      return;
    }
    this.interactionCooldown = 0.2;
    if (this.crew.hidden) {
      this.host.ctx.rig.frozen = false;
      this.host.travel(this.lockerHome);
    }
    const locker = this.lockers.find((l) => l.id === this.crew.hidden);
    if (locker) {
      locker.open = true;
      this.ghostLocker(locker, false);
    }
    this.crew.hidden = '';
    this.host.say('Schutzschrank verlassen.');
    this.sound('door');
  }

  private buildConsoles(): void {
    const layout = stationLayout(this.host.spec());
    for (const repair of repairsFor(this.host.spec())) {
      const at = layout.find((p) => p.id === `console-${repair.id}`)!;
      this.addConsole(repair, new THREE.Vector3(at.x, 0, at.z), at.yaw);
    }
  }
  private addConsole(repair: Repair, at: THREE.Vector3, yaw = 0, training = false): void {
    const g = new THREE.Group();
    g.position.copy(at);
    g.rotation.y = yaw;
    const built = [
      this.mesh([1.18, 0.16, 0.5], SHIP.trim, g, [0, 0.08, 0]),
      this.mesh([0.58, 0.62, 0.32], SHIP.dark, g, [0, 0.44, -0.05]),
      this.mesh([1.18, 0.95, 0.24], SHIP.trim, g, [0, 1.16, 0]),
    ];
    // Unterbau aus dem Regal (`world3d/stationProps.ts`); der Bildschirm mit
    // dem Rätsel bleibt, er ist die Konsole.
    dressProp(g, CONSOLE_MODEL, { width: 1.18, height: 0.8, depth: 0.5 }, built);
    const screen = this.screen(1.05, 0.83);
    screen.mesh.position.set(0, 1.16, 0.125);
    g.add(screen.mesh);
    g.userData.roomId = training ? null : repair.roomId;
    this.root.add(g);
    g.updateMatrixWorld(true);
    const point = screen.mesh.getWorldPosition(new THREE.Vector3());
    screen.mesh.userData.interactionLabel = `E: ${repair.title}`;
    const console: Console = {
      repair,
      screen,
      at: point,
      selected: -1,
      training,
      ...(training ? { practice: { open: false, links: [], digits: [1, 1, 1] } } : {}),
    };
    this.consoles.push(console);
    this.bind(
      screen.mesh,
      (uv) => {
        if (uv) this.repairInput(repair.id, uv.x, 1 - uv.y);
      },
      false,
      true,
      { use: () => this.useConsole(repair.id) },
    );
  }

  /** Die Tafel und ihren Hauptteil aufklappen — für das, was `A` dorthin verweist. */
  private unfold(): void {
    this.folded = false;
    this.mainOpen = true;
    const main = this.dom.querySelector<HTMLDetailsElement>('details[data-main]');
    if (main) main.open = true;
    this.stamp = '';
  }

  /**
   * **`A` an einer Konsole.** Von oben zielt niemand auf eine Stelle der
   * Tafel mit UV-Treffern; der Druck öffnet den Wartungskasten (oder setzt
   * eine geschaffte Übung zurück), und das Rätsel selbst steht als Knöpfe in
   * der Tafel des Technikers (`paint`, `near.console`) — dieselbe Rechnung
   * (`mission.puzzleFor`) wie die Tafel an der Konsole. Steht der Kasten schon
   * offen, klappt der Druck nur die Tafel auf.
   */
  private useConsole(id: string): void {
    // Dieselbe Konsole, die auch `repairInput` meint: die nächste mit dieser
    // Aufgabe — im Test steht dieselbe einmal im Schiff und einmal im Labor.
    this.host.ctx.rig.getHeadPosition(_head);
    const console = this.consoles
      .filter((c) => c.repair.id === id && (!c.training || this.crew.options.test))
      .sort((a, b) => a.at.distanceToSquared(_head) - b.at.distanceToSquared(_head))[0];
    if (!console) return;
    const puzzle = console.practice ?? puzzleFor(this.crew, id);
    // **Am Bildschirm geht der Kasten als Menü auf** (`openPuzzle`): erst
    // aufschrauben (das prüft das Teil in der Hand), dann das Rätsel.
    if (!this.host.ctx.renderer.xr.isPresenting) {
      if (!puzzle.open) this.repairInput(id, 0.5, 0.5);
      if ((console.practice ?? puzzleFor(this.crew, id)).open) this.openPuzzle(console);
      return;
    }
    this.unfold();
    if (!puzzle.open || (console.training && console.solved)) {
      this.repairInput(id, 0.5, 0.5);
      return;
    }
    this.host.say(`${console.repair.title}: Rätsel in der Tafel.`);
  }

  /** Den Wartungskasten dieser Konsole als Menü aufschlagen. */
  private openPuzzle(console: Console): void {
    this.puzzleAt = console;
    this.showOptions(false);
    this.paintPuzzle();
  }

  private closePuzzle(): void {
    if (!this.puzzleAt) return;
    this.puzzleAt = null;
    this.puzzleRoot.hidden = true;
    this.puzzlePanel.replaceChildren();
  }

  /**
   * **Das Rätsel als Knöpfe, die zeigen, was sie getan haben.** Kabel: links
   * die Stecker, rechts die Buchsen; der gewählte Stecker leuchtet, ein
   * gesteckter zeigt seine Buchse, richtig Verbundenes ist grün — wie auf
   * dem Schirm der Konsole (`paintConsole`). Gerechnet wird über dieselbe
   * Stelle wie dort (`repairInput` mit den Koordinaten des Schirms).
   * Neu gezeichnet wird nur nach einem eigenen Druck, nie im Takt der Tafel:
   * Ein Knopf, der unter dem Finger ausgetauscht wird, nimmt keinen Tipp an.
   */
  private paintPuzzle(): void {
    const console = this.puzzleAt;
    if (!console) return;
    const repair = console.repair;
    const p = console.practice ?? puzzleFor(this.crew, repair.id);
    const done = console.training ? !!console.solved : this.host.state().done.includes(repair.id);
    const key = (text: string, x: number, y: number, tone = ''): HTMLButtonElement => {
      const button = el('button', `orbital-puzzle__key${tone ? ` ${tone}` : ''}`, text);
      button.type = 'button';
      button.dataset['puzzle'] = `${x}:${y}`;
      return button;
    };
    const head = el('div', 'orbital-puzzle__head');
    const close = el('button', 'orbital-puzzle__close', '✕');
    close.type = 'button';
    close.dataset['close'] = '';
    close.setAttribute('aria-label', 'Schließen');
    head.append(el('strong', '', repair.title), close);
    const body: HTMLElement[] = [head];
    if (done) {
      body.push(el('p', 'orbital-puzzle__done', 'Repariert ✓'));
      if (console.training) body.push(key('Übung zurücksetzen', 0.5, 0.5));
    } else if (repair.puzzle === 'wires') {
      body.push(
        el('small', 'flat__note', 'Stecker links antippen, dann die Buchse mit demselben Symbol.'),
      );
      const grid = el('div', 'orbital-puzzle__wires');
      for (let i = 0; i < 4; i++) {
        const y = 0.35 + i * 0.16;
        const linked = p.links[i];
        const ok = linked !== undefined && linked === repair.order.indexOf(i);
        const plug = key(
          `${WIRE_SYMBOLS[i]}${linked !== undefined ? ` → ${WIRE_SYMBOLS[repair.order[linked]!]}` : ''}`,
          0.2,
          y,
          [console.selected === i ? 'is-selected' : '', ok ? 'is-ok' : ''].join(' ').trim(),
        );
        const socketOk = p.links[repair.order[i]!] === i;
        const socket = key(WIRE_SYMBOLS[repair.order[i]!]!, 0.8, y, socketOk ? 'is-ok' : '');
        grid.append(plug, socket);
      }
      body.push(grid);
    } else if (repair.puzzle === 'sequence') {
      body.push(
        el('small', 'flat__note', 'Das Archiv kennt den Code: drei Ziffern nacheinander.'),
        el('p', 'orbital-puzzle__entry', [0, 1, 2].map((i) => p.links[i] ?? '·').join(' ')),
      );
      const row = el('div', 'orbital-puzzle__row');
      for (let i = 1; i <= 4; i++) row.append(key(String(i), (i - 0.5) / 4, 0.7));
      body.push(row);
    } else {
      body.push(
        el(
          'small',
          'flat__note',
          'Das Archiv sagt die Frequenzen an: Ziffern drehen, dann bestätigen.',
        ),
      );
      const row = el('div', 'orbital-puzzle__row');
      for (let i = 0; i < 3; i++) row.append(key(String(p.digits[i] ?? 1), (i + 0.5) / 3, 0.5));
      body.push(row, key('Bestätigen', 0.5, 0.9, 'is-confirm'));
    }
    this.puzzlePanel.replaceChildren(...body);
    this.puzzleRoot.hidden = false;
  }

  private puzzleClick(event: Event): void {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    const console = this.puzzleAt;
    if (!button || !console) return;
    if (button.dataset['close'] !== undefined) {
      this.closePuzzle();
      return;
    }
    const [x, y] = (button.dataset['puzzle'] ?? '').split(':').map(Number);
    if (x === undefined || y === undefined || Number.isNaN(x) || Number.isNaN(y)) return;
    const was = this.host.state().done.length;
    this.repairInput(console.repair.id, x, y);
    this.paintPuzzle();
    // Fertig repariert: Das Menü geht nach einem Augenblick von selbst zu.
    if (this.host.state().done.length > was) {
      const shown = console;
      window.setTimeout(() => {
        if (this.puzzleAt === shown) this.closePuzzle();
      }, 900);
    }
  }

  /** Der Kasten geht zu, wenn man weggeht, sich versteckt, die Runde endet oder ein Menü davorliegt. */
  private stepPuzzle(ctx: WorldContext): void {
    const console = this.puzzleAt;
    if (!console) return;
    const away = console.at.distanceTo(_head) > PANEL_RANGE + 1;
    if (
      away ||
      ctx.renderer.xr.isPresenting ||
      this.crew.hidden ||
      this.crew.hp <= 0 ||
      this.host.state().phase !== 'running'
    ) {
      this.closePuzzle();
      return;
    }
    this.puzzleRoot.hidden = ctx.menu.isOpen;
  }
  private repairInput(id: string, x: number, y: number): void {
    if (!this.roundOnly() || this.crew.hidden) return;
    this.host.ctx.rig.getHeadPosition(_head);
    const console = this.consoles
      .filter((c) => c.repair.id === id && (!c.training || this.crew.options.test))
      .sort((a, b) => a.at.distanceToSquared(_head) - b.at.distanceToSquared(_head))[0]!;
    if (!console) return;
    const repair = console.repair;
    if (console.training && console.solved) {
      console.practice = { open: false, links: [], digits: [1, 1, 1] };
      console.solved = false;
      console.selected = -1;
      this.paint();
      return;
    }
    if (!console.training && this.host.state().done.includes(id)) return;
    const p = console.practice ?? puzzleFor(this.crew, id);
    if (!p.open) {
      // **In der Hand, nicht irgendwo im Schiff.** Vorher stand hier `taken`,
      // und das wird nie wieder entfernt: Wer das Teil ablegte, konnte die
      // Konsole trotzdem öffnen. Dieselbe Prüfung wie in der 2D-Runde — nur
      // der Testschrank bleibt außen vor, der gibt alle drei Teile auf einmal
      // aus, und ein Test ist keine Runde.
      const hasPart =
        this.crew.inventory.includes(repair.itemId) ||
        (this.crew.options.test && this.host.state().taken.includes(repair.itemId));
      if (!console.training && !hasPart) {
        this.host.say(`Abdeckung verriegelt: ${repair.item} fehlt. Archiv fragen.`);
        this.burst('sparks', console.at);
        this.sound('error');
        return;
      }
      p.open = true;
      this.sound('door');
      return;
    }
    if (repair.puzzle === 'wires') {
      const row = Math.floor((y - 0.27) / 0.16);
      if (row < 0 || row > 3) return;
      if (x < 0.42) console.selected = row;
      else if (x > 0.58 && console.selected >= 0) {
        p.links[console.selected] = row;
        console.selected = -1;
      }
    } else if (repair.puzzle === 'sequence') {
      if (y < 0.4) return;
      const digit = Math.min(4, Math.floor(x * 4) + 1);
      p.links.push(digit);
      if (p.links.length === 3 && p.links.join('') !== repair.code) {
        p.links = [];
        this.sound('error');
      }
    } else {
      const column = Math.min(2, Math.floor(x * 3));
      if (y < 0.73 && y > 0.35) p.digits[column] = ((p.digits[column] ?? 1) % 4) + 1;
      if (y < 0.75) return;
      if (!puzzleSolved(repair, p)) this.sound('error');
    }
    if (puzzleSolved(repair, p)) {
      if (console.training) {
        console.solved = true;
        this.host.say('Übung geschafft. Display erneut betätigen: Übung zurücksetzen.');
        this.sound('success');
        this.paint();
        return;
      }
      this.host.state().done.push(id);
      // **Das Teil ist verbaut** und damit aus der Hand — sonst trüge der
      // Techniker den ganzen Rest der Runde eine Filterpatrone mit sich
      // herum, die es nicht mehr gibt, und die nächste Kiste bliebe zu.
      const used = this.crew.inventory.indexOf(repair.itemId);
      if (used >= 0) this.crew.inventory.splice(used, 1);
      this.host.state().fuse = true;
      // **Hier geht kein Licht mehr von selbst an.** Eine reparierte Konsole
      // machte früher die Lampe ihres Raums an, und weil das an der Tafel
      // vorbeiging, brannten am Ende der Runde drei Lampen, die niemand
      // geschaltet hatte. Licht macht die Schalttafel, höchstens zwei
      // Räume, und nur solange sie es sich leistet (`rules/lamps.ts`).
      this.host.say(
        `${repair.title}: fertig. ${this.host.state().done.length === 3 ? 'Zur Einsatzzentrale zurückkehren!' : 'Nächsten Auftrag beim Archiv erfragen.'}`,
      );
      this.sound('success');
    } else this.sound('click');
    this.paint();
  }

  /**
   * **Die Blätter einer Tür** — eins je Kachel der Öffnung, am Gelenk an der
   * Zarge; das Modell aus dem Regal kommt nach (`DOOR_LEAF`). Solange es
   * unterwegs ist, und ohne die gekauften Pakete, steht ein schlichtes Blatt
   * an seiner Stelle.
   */
  private doorLeaves(group: THREE.Group, width: number): DoorLeaf[] {
    const count = width > STATION_DOOR_W + 1e-6 ? 2 : 1;
    // Die Öffnung des Durchgangs: zwei Kacheln abzüglich der Zarge (0,1 m je
    // Seite, `tools/prototype-variants.mjs`), eine Kachel abzüglich 0,2 m.
    const opening = count === 2 ? width - 0.2 : width - 0.2;
    const leafWidth = opening / count;
    const leaves: DoorLeaf[] = [];
    for (let i = 0; i < count; i++) {
      const pivot = new THREE.Group();
      pivot.name = 'door-leaf';
      // Links das Gelenk bei −Öffnung/2, das Blatt läuft nach +x; rechts
      // gespiegelt — um 180° gedreht und nicht mit negativem Maßstab, sonst
      // stünden die Flächen verkehrt herum.
      const left = i === 0;
      const hinge = new THREE.Group();
      hinge.position.x = left ? -opening / 2 : opening / 2;
      if (!left) hinge.rotation.y = Math.PI;
      hinge.add(pivot);
      group.add(hinge);
      const stand = this.mesh([leafWidth - 0.02, PLAN_DOOR_H - 0.02, 0.06], 0x6f7780, pivot, [
        leafWidth / 2,
        PLAN_DOOR_H / 2,
        0,
      ]);
      stand.name = 'door-leaf-stand-in';
      // **Eine Tür wirft keinen Schatten** — auch nicht im Kegel der
      // Taschenlampe: Ein Türblatt, das beim Aufschwingen einen Balken über
      // den Gang zieht, lenkt vom Monster ab (Wunsch des Besitzers).
      denyShadow(stand);
      leaves.push({ pivot, width: leafWidth });
      if (canLoadModels()) void this.fitDoorLeaf(pivot, stand, leafWidth);
    }
    return leaves;
  }

  /** Das Türblatt aus dem Regal in sein Gelenk: gemessen, auf Blattbreite und Türhöhe gebracht. */
  private async fitDoorLeaf(
    pivot: THREE.Group,
    stand: THREE.Object3D,
    width: number,
  ): Promise<void> {
    const { kaykitModel } = await import('../../core/kaykitModel');
    const model = await kaykitModel(DOOR_LEAF);
    if (!model || this.disposed) return;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const wide = box.max.x - box.min.x;
    const high = box.max.y - box.min.y;
    if (!(wide > 1e-6) || !(high > 1e-6)) return;
    model.scale.x *= width / wide;
    model.scale.y *= PLAN_DOOR_H / high;
    model.updateMatrixWorld(true);
    box.setFromObject(model);
    model.position.set(-box.min.x, -box.min.y, -(box.min.z + box.max.z) / 2);
    model.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) denyShadow(node);
    });
    pivot.add(model);
    stand.visible = false;
    // Das Blatt dreht als Ganzes am Gelenk (`pivot`); in sich rührt es sich nie.
    model.traverse((node) => {
      node.updateMatrix();
      node.matrixAutoUpdate = false;
    });
  }

  private buildDoors(): void {
    const occupied = new Set<string>();
    // Offene Durchgänge zwischen zwei Gangstücken haben kein Blatt und keinen
    // Hebel (`HouseDoor.passage`).
    for (const d of [...leafDoors(this.host.spec())]) {
      const g = new THREE.Group();
      g.name = `door-${d.id}`;
      const middle = doorMiddle(d);
      g.position.set(middle.x, 0, middle.z);
      g.rotation.y = dirX(d.dir) === 0 ? 0 : Math.PI / 2;
      const boundary = `${g.position.x}:${g.position.z}:${g.rotation.y}`;
      if (occupied.has(boundary)) continue;
      occupied.add(boundary);
      // **Die Farbe der Tür zeigen die Knöpfe davor** (`world3d/doorButtons.ts`):
      // grün oder rot. Das Material bleibt als Merker, ohne Netz daran.
      const light = new THREE.MeshBasicMaterial({ color: 0x91ffd0, toneMapped: false });
      const width = 'span' in d ? doorWidth(d) : STATION_DOOR_W;
      const leaves = this.doorLeaves(g, width);
      // **Ein Wandhebel auf jeder Seite** statt der Schalttafel: rot und
      // unten, solange die Tür gesperrt ist, grün und oben sonst. Er hängt
      // mittig über der Tür auf dem Sturz — neben einer Tür über zwei Kacheln
      // ist oft keine Wand, sondern ein Fenster oder die Wand des Ganges quer.
      const levers = [1, -1].map((side) => {
        const lever = new DoorLever();
        lever.root.position.set(0, DOOR_LEVER_Y, side * DOOR_LEVER_WALL);
        if (side < 0) lever.root.rotation.y = Math.PI;
        lever.hit.userData.interactionLabel = 'E: Tür sperren oder freigeben';
        g.add(lever.root);
        return lever;
      });
      this.root.add(g);
      // **Still bis auf Blätter und Griffe**: Tür, Gelenkhalter und Hebel
      // hängen fest; es drehen nur `door-leaf` und das Gelenk des Hebels. So
      // rechnet die Tür je Bild nur ihre zwei, drei beweglichen Knoten statt
      // gut dreißig (`npm run perf:haunting`).
      g.updateMatrixWorld(true);
      for (const node of [g, ...g.children, ...levers.map((lever) => lever.hit)]) {
        node.matrixAutoUpdate = false;
        node.matrixWorldAutoUpdate = false;
      }
      const at = g.position.clone();
      const rooms = 'a' in d ? [d.a, ...(d.b ? [d.b] : [])] : null;
      this.doors.push({
        id: d.id,
        leaves,
        amount: this.host.state().shut.includes(d.id) ? 0 : 1,
        at,
        levers,
        light,
        group: g,
        rooms,
      });
      const action = (): void => {
        if (!this.active) return;
        this.host.door(d.id);
        this.sound('door');
      };
      for (const lever of levers) this.bind(lever.hit, action);
    }
  }

  private buildTorch(): void {
    if (!this.player) return;
    this.torch.name = 'desktop-held-tool';
    this.heldLamp.name = 'desktop-flashlight';
    this.heldLamp.setBeamGuide(false);
    // Ein Punktlicht je Lampe weniger in jedem Bildpunkt (`setGlow`).
    this.heldLamp.setGlow(false);
    this.leftLamp.setGlow(false);
    this.heldLamp.setLit(true);
    const kit = this.mesh([0.15, 0.2, 0.07], 0xcad8c9, this.heldMedkit, [0, 0, 0]);
    const cross = [
      this.mesh([0.035, 0.105, 0.009], 0x80352f, this.heldMedkit, [0, 0, -0.041]),
      this.mesh([0.095, 0.033, 0.009], 0x80352f, this.heldMedkit, [0, 0, -0.047]),
    ];
    // Das Kreuz gehört zum gebauten Kasten und geht mit ihm, sobald der Trank da ist.
    dressMesh(kit, MEDKIT_MODEL, cross);
    // Das Ersatzteil sieht in der Hand aus wie in der Kiste — derselbe Kasten,
    // dieselbe Farbe. Wer es aufhebt, soll nicht raten müssen, ob er wirklich
    // das hat, was er gesucht hat.
    this.heldPart.name = 'desktop-held-part';
    dressMesh(this.mesh([0.28, 0.16, 0.22], SHIP.amber, this.heldPart, [0, 0, 0]), PART_MODEL);
    // Die Blendgranate: die gelbe Bombe aus dem Regal (`STUN_GRENADE_MODEL`).
    this.heldGrenade.name = 'desktop-held-grenade';
    dressMesh(
      this.mesh([0.1, 0.1, 0.1], 0xffd84a, this.heldGrenade, [0, 0, 0]),
      STUN_GRENADE_MODEL,
    );
    this.torch.add(this.heldLamp, this.heldMedkit, this.heldPart, this.heldGrenade);
    // In der Brille sind beide Halter aus und rechnen dann auch nichts
    // (`restWhileHidden`).
    restWhileHidden(this.torch);
    restWhileHidden(this.scanner);
    this.host.ctx.camera.add(this.torch);
    this.torch.position.set(TORCH_AT.x, TORCH_AT.y, TORCH_AT.z);
    this.scanner.name = 'desktop-held-scanner';
    this.scanner.position.set(SCANNER_AT.x, SCANNER_AT.y, SCANNER_AT.z);
    this.leftLamp.name = 'desktop-flashlight-left';
    this.leftLamp.setBeamGuide(false);
    this.leftLamp.setLit(true);
    this.scanner.add(this.handheldRadar, this.handheldXray, this.leftLamp);
    this.host.ctx.camera.add(this.scanner);
    this.handheldXray.setSubjects(() => this.scanSubjects);
  }
  setVisibleRooms(ids: ReadonlySet<string> | null): void {
    this.visibleRooms = ids;
    for (const object of this.root.children) {
      const roomId = object.userData.roomId as string | undefined;
      if (roomId && !roomId.startsWith('training')) showRoom(object, !ids || ids.has(roomId));
    }
    // **Die Türen gehen mit ihren Räumen.** Jede ist ein Dutzend eigener
    // Zeichenaufrufe — Gehäuse, zwei Blätter mit Griffen, zwei Tafeln —, und
    // gut zwei Dutzend davon wurden bisher in jedem Bild gezeichnet, auch die
    // am anderen Ende der Station hinter drei Wänden. Eine Tür steht, solange
    // einer ihrer zwei Räume steht; die Übungsdeck-Türen immer.
    for (const door of this.doors)
      showRoom(door.group, !ids || !door.rooms || door.rooms.some((room) => ids.has(room)));
  }
  get flashlightActive(): boolean {
    return (
      this.player &&
      (this.host.ctx.renderer.xr.isPresenting
        ? ['left', 'right'].some((hand) => {
            const tool = this.host.carried?.(hand as Handedness);
            return tool instanceof FlashlightTool && tool.lit;
          })
        : (this.rightItem === 'flashlight' && this.heldLamp.lit) ||
          (this.sensorMode === 'flashlight' && this.leftLamp.lit)) &&
      !this.crew.hidden &&
      !this.crew.simulation
    );
  }
  /**
   * **Licht an, Licht aus.**
   *
   * Die Lampe bleibt dabei in der Hand — das ist der Unterschied zu
   * `cycleRight`, das die Hand *leert*, um es dunkel zu machen. Wer im Dunkeln
   * steht, weil das Monster nahe ist (eine brennende Lampe sieht es weiter,
   * `threat.ts`), will danach mit einem Druck wieder Licht und nicht erst
   * zweimal durch die Hand blättern.
   *
   * Ist die Hand mit etwas anderem belegt, nimmt dieser Griff die Lampe
   * zurück in die Hand und macht sie an: Ein Lichtschalter, der beim ersten
   * Druck nichts tut, ist im Dunkeln keiner. Das Ersatzteil geht dabei nicht
   * verloren — getragen wird, was im Inventar steht, `rightItem` sagt nur,
   * was man sieht (`updateTools`).
   */
  toggleTorch(): void {
    if (this.rightItem === 'flashlight') this.torchLit = !this.torchLit;
    else {
      this.rightItem = 'flashlight';
      this.torchLit = true;
    }
    this.host.say(this.torchLit ? 'Taschenlampe an.' : 'Taschenlampe aus.');
    if (this.host.ctx.renderer.xr.isPresenting)
      this.host.equip?.(this.torchLit ? 'flashlight' : 'off', 'right');
    this.stamp = '';
    this.paint();
  }

  /**
   * **Der Anzug** ist seit dem Space Ranger dessen eigener
   * (`SPACE_RANGER`): Umgefärbte Materialien und ein Brustgurt aus Quadern
   * gehörten zur gebauten Figur. Geblieben ist die Wunde, die der Anzug zeigt,
   * und wer den eigenen Körper sieht.
   *
   * **Aus den eigenen Augen niemand** — in der Brille so wenig wie am Schirm.
   * Die Brille hat den Körper eine Weile auf Ebene 0 dazugeschaltet
   * bekommen, und dann stand der Techniker in seinem eigenen Rumpf: Arme, die
   * den getrackten Händen hinterherhingen, ein Helm vor der Nase. Jetzt gilt
   * dieselbe Regel wie in der Testwelt (`PlayerAvatar`, `LAYER_SELF_ONLY`):
   * man sieht die eigenen Hände (`HandVisuals`), den Anzug nur im Spiegel und
   * durchs Portal. Die anderen sehen ohnehin nicht diesen Körper, sondern die
   * Figur aus dem Netz — für sie bleibt der Techniker ganz.
   */
  private buildSuit(): void {
    const avatar = this.host.ctx.avatar;
    this.suit.name = 'astronaut-suit';
    avatar.add(this.suit);
    this.wound.position.set(0.03, -0.2, -0.185);
    this.wound.rotation.y = Math.PI;
    this.suit.add(this.wound);
    this.updateSuitVisibility();
  }
  /**
   * **Im Anzug in der Brille den Helm auf — mit Atem.** Gewünscht: _„in vr
   * soll in haunting bei dem anzug der helm mit dem atem angezogen werden"_.
   * In der Brille trägt der Techniker den immersiven Helm
   * (`figureParts.IMMERSIVE_HAT`, `core/selfHelmet.ts`): Die anderen sehen
   * denselben Helm an der Figur, er selbst sieht ihn um seinen Kopf, und das
   * Visier beschlägt im Takt des Atems — ruhig beim Gehen, schnell und dicht,
   * wenn er rennt (`crew.exertion`) oder im Schrank still hält. Am Schirm
   * bleibt es beim Raumhelm, der aus den Augen nichts verdeckt. Hat jemand
   * _Visier / Atem_ selbst eingestellt, gilt seine Einstellung.
   */
  private stepHelmet(ctx: WorldContext): void {
    const immersive = ctx.renderer.xr.isPresenting;
    const hat: HeadgearKind = immersive ? IMMERSIVE_HAT : 'space';
    if (hat !== this.hat) {
      this.hat = hat;
      ctx.wear(hat);
    }
    const own = this.ownBreath;
    // **Immer nur leicht**, auch beim Rennen — gemeldet: _„der atem im helm
    // ist zu stark, Ich denke es reicht (auch beim rennen) wenn wir die sicht
    // im helm auf leichtes atmen reduzieren."_
    const breath: VisorBreath | null = !immersive || own !== 'off' ? null : 'light';
    if (breath !== this.breath) {
      this.breath = breath;
      ctx.breathe?.(breath);
    }
  }
  private hat: HeadgearKind = 'space';
  /** _Visier / Atem_ der Einstellung, gemerkt statt je Bild gelesen. */
  private ownBreath = graphics().visorBreath;
  private readonly stopGraphics = onGraphicsChange(() => (this.ownBreath = graphics().visorBreath));
  private breath: VisorBreath | null = null;

  private updateSuitVisibility(): void {
    // Nachgezogen wird trotzdem bei jedem Wechsel in die Brille und zurück:
    // Was dazwischen am Körper angebaut wurde, soll auf keiner anderen Ebene
    // hängen als der Rest.
    const immersive = this.host.ctx.renderer.xr.isPresenting;
    if (this.suitImmersive === immersive) return;
    this.suitImmersive = immersive;
    this.host.ctx.avatar.traverse((object) => object.layers.set(LAYER_SELF_ONLY));
  }

  /** Die Zeilen der Konsole im jetzigen Stand (`rules/commandConsole.ts`). */
  private commandRows(): CommandRow[] {
    const options = this.crew.options;
    return commandRows({
      mode: this.roundMode(),
      rooms: options.rooms,
      monster: MONSTERS.find((m) => m.id === options.monster)!.name,
      test: options.test,
      bright: options.bright,
    });
  }

  /**
   * **Eine Zeile der Konsole ausführen — nach Namen** (`CommandAction`),
   * nicht mehr nach ihrer Nummer: Dieselben Aktionen rufen die Knöpfe der
   * Tafel (`rooms`, `monster`, `light`).
   */
  private commandAction(action: CommandAction): void {
    if (!this.player) return;
    const options = { ...this.crew.options };
    switch (action) {
      case 'status':
        this.host.say(MODE_TEXT[this.roundMode()].line);
        return;
      case 'real':
        this.host.start();
        return;
      case 'practice':
        this.host.test();
        return;
      case 'rooms':
        options.rooms =
          ROOM_COUNTS[(ROOM_COUNTS.indexOf(options.rooms as 14) + 1) % ROOM_COUNTS.length]!;
        this.host.configure(options);
        return;
      case 'monster':
        options.monster =
          MONSTERS[(MONSTERS.findIndex((m) => m.id === options.monster) + 1) % MONSTERS.length]!.id;
        this.host.configure(options);
        return;
      case 'light':
        // Das Übungslicht gehört zur Übungsrunde — und sagt es, statt still
        // nichts zu tun (dieselbe Regel wie im Brillenmenü, `haunt:light`).
        if (!options.test) {
          this.host.say(`Das Übungslicht gehört zur Übungsrunde — erst „${FLOW.practice}" wählen.`);
          return;
        }
        options.bright = !options.bright;
        this.crew.options = options;
        this.host.say(
          options.bright
            ? 'Übungslicht an.'
            : 'Übungsrunde im Dunkeln. Es gibt weiterhin kein Monster.',
        );
        return;
    }
  }

  /**
   * **Die linke Hand durchschalten** — und auch hier steht die Taschenlampe
   * in der Liste.
   *
   * Sie hängt an **beiden** Hüften (`HauntingWorld.beltLoadout`), seit der
   * Techniker in der rechten Hand ein Ersatzteil tragen kann: Wer das Teil
   * hält, hätte sonst genau dann keine Lampe, wenn er quer durch das dunkle
   * Schiff muss. Zwei Lampen sind zwei Exemplare, keine umgehängte —
   * Umhängen ist der Weg, auf dem eine verloren geht.
   */
  private cycleSensor(): void {
    // **Eine Lampe, nicht zwei**: Liegt sie rechts, bietet links sie nicht an
    // (gemeldet: _„Ich kann leider aber auch zwei mal die taschenlampe in die
    // hand nehmen?"_).
    const modes: Array<typeof this.sensorMode> = ['off'];
    if (this.rightItem !== 'flashlight') modes.push('flashlight');
    if (this.crew.inventory.includes('radar')) modes.push('radar');
    if (this.crew.inventory.includes('xray')) modes.push('xray');
    this.sensorMode = modes[(modes.indexOf(this.sensorMode) + 1) % modes.length]!;
    this.sensorOff = false;
    this.paintHands();
    if (this.host.ctx.renderer.xr.isPresenting) this.host.equip?.(this.sensorMode, 'left');
    this.host.ctx.refreshWorldMenu();
    this.host.say(
      {
        off: 'Linke Hand frei. Radar und Röntgengerät liegen in der Fracht.',
        flashlight: 'Taschenlampe links eingeschaltet.',
        radar: 'Bewegungsradar in der Hand · am Gürtel seitlich ablegbar.',
        xray: 'Röntgengerät in der Hand · durch den Rahmen nach Fracht suchen.',
      }[this.sensorMode],
    );
  }

  /**
   * **Den Saum auf eine Kiste setzen und von der vorigen abnehmen.**
   *
   * Er hängt an den Netzen des Kastens selbst und nicht an einem eigenen Ring
   * daneben: Wer die Kiste sieht, sieht das Ziel, und wer um die Ecke schaut,
   * sieht beides nicht. Jedes Bild neu eingestellt, weil der Durchlauf über die
   * Szene die Kontur sonst binnen einer Sekunde wieder schwarz färbt.
   */
  /**
   * **Ob man nehmen kann, was in der Kiste liegt** — nur das zeigt sie.
   * Gewünscht: _„Es ist nicht ersichtlich ob darin etwas ist, was ich nehmen
   * kann. Daher würde ich im schrank dann gerne nur die sachen sehen wollen,
   * die ich aufnehmen kann (und auch dann gehighlighted)."_ Nicht dabei: was
   * schon genommen ist, ein Teil, dessen Reparatur erledigt ist oder das man
   * schon trägt, ein zweites Teil bei vollen Händen (außer in der Übung,
   * `carryFree`), ein Werkzeug, das man schon hat, und die Testausrüstung
   * außerhalb der Übung.
   */
  private lootTakeable(cabinet: Cabinet): boolean {
    const crew = this.crew;
    const loot = cabinet.loot;
    if (!loot || crew.inventory.includes(cabinet.id)) return false;
    if (loot === 'test-kit') return crew.options.test;
    const spec = this.host.spec();
    const state = this.host.state();
    const task = spec.tasks.find((one) => one.id === loot);
    if (task) {
      if (state.done.includes(task.id) || crew.inventory.includes(loot)) return false;
      return this.carryFree || canCarryPart(spec, state);
    }
    return loot === 'medkit' || !crew.inventory.includes(loot);
  }

  /**
   * **Die Beute leuchtet**, solange die Kiste offen ist und man sie nehmen
   * kann — ein Saum in der Farbe des Ziels um das Modell aus dem Regal, jedes
   * Bild neu eingestellt wie `seam`.
   */
  private glowLoot(cabinet: Cabinet, on: boolean): void {
    const loot = cabinet.lootMesh;
    if (!loot) return;
    const dressed = loot.children.some((child) => child.name.startsWith('station-prop:'));
    if (!on || dressed !== cabinet.glowDressed) {
      for (const mesh of cabinet.glow) removeOutline(mesh);
      cabinet.glow.length = 0;
    }
    if (!on) return;
    if (!cabinet.glow.length) {
      cabinet.glowDressed = dressed;
      const meshes: THREE.Mesh[] = [];
      (dressed ? loot.children.find((c) => c.name.startsWith('station-prop:'))! : loot).traverse(
        (object) => {
          if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
        },
      );
      cabinet.glow.push(...meshes);
    }
    for (const mesh of cabinet.glow) addOutline(mesh, LOOT_GLOW);
  }

  private seam(id: string): void {
    if (id !== this.seamOn) {
      for (const mesh of this.seams) removeOutline(mesh);
      this.seams.length = 0;
      this.seamOn = id;
      const cabinet = id ? this.cabinets.find((one) => one.id === id) : undefined;
      for (const child of cabinet?.group.children ?? [])
        if ((child as THREE.Mesh).isMesh) this.seams.push(child as THREE.Mesh);
    }
    for (const mesh of this.seams) addOutline(mesh, GOAL_SEAM);
  }

  private get scanSubjects(): readonly { object: THREE.Object3D }[] {
    const subjects = this.cabinets
      .filter((cabinet) => !!cabinet.scanSubject && !this.crew.inventory.includes(cabinet.id))
      .map((cabinet) => cabinet.scanSubject!);
    if (this.monsterProbe.visible) subjects.push(this.monsterSubject);
    return subjects;
  }
  /**
   * **Das Röntgengerät zeigt auch das Monster.** Gewünscht: _„ein item […]
   * eigentlich nur röntgen gerät, welches das monster aber auch anzeigen
   * kann."_ Die Figur des Monsters ist ein gehäutetes Modell, dessen Pose die
   * Kopie im Rahmen (`XrayScope`) nicht kennt; durchleuchtet wird darum ein
   * Stellvertreter: eine Kapsel so groß wie das Monster, die selbst nie
   * gezeichnet wird und jedes Bild dorthin rückt, wo die Runde es sieht
   * (`stepMonsterProbe`) — auch im Schacht.
   */
  private readonly monsterProbe = (() => {
    const probe = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 1.1, 4, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    probe.name = 'xray-monster';
    probe.visible = false;
    return probe;
  })();
  private readonly monsterSubject = { object: this.monsterProbe as THREE.Object3D };
  /** Die Werkzeuge des Ausrüstungstischs, die schon `E` haben. */
  private readonly gearBound = new WeakSet<THREE.Object3D>();
  /**
   * **Die Markierung der Zentrale in der Station** (`HauntState.pin`): eine
   * gelbe Leuchtsäule, sechs Meter hoch und durch Wände zu sehen, dazu ein
   * Ring auf dem Boden. In der Brille gibt es keinen Kompass am Rand — die
   * Säule ist das, wonach man sich umdreht. Unbeleuchtet (`MeshBasicMaterial`):
   * kein Licht mehr in der Szene, kein Shader neu.
   */
  private readonly pinBeacon = (() => {
    const group = new THREE.Group();
    group.name = 'center-pin';
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 6, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd84a,
        transparent: true,
        opacity: 0.45,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    pillar.position.y = 3;
    pillar.renderOrder = 40;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.5, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffd84a,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    group.add(pillar, ring);
    group.visible = false;
    return group;
  })();
  private pinClock = 0;
  private stepPin(dt: number): void {
    // Gleich eingehängt, auch unsichtbar: So übersetzt `warmShaders` ihre
    // Stoffe mit, und das erste Ziel kostet kein Bild.
    if (!this.pinBeacon.parent) this.root.add(this.pinBeacon);
    if (!this.guideArrow.parent) this.root.add(this.guideArrow);
    const ctx = this.host.ctx;
    const immersive = ctx.renderer.xr.isPresenting;
    const pin = this.host.state().pin;
    // **In der Brille auch ohne Markierung ein Wegweiser** — gemeldet: _„Dann
    // fehlt mir weiterhin irgendeine art von hinweis wohin ich gehen muss."_
    // Am Schirm gibt es Kompass und Pfeil; in der Brille steht die Säule auf
    // dem nächsten Ziel der Runde (cyan, eine Markierung der Zentrale gelb),
    // und ein Pfeil vor der Brust zeigt dorthin (`guideArrow`).
    const running = this.host.state().phase === 'running';
    const goal = pin
      ? { at: pin, pinned: true }
      : immersive && running
        ? (() => {
            const next = this.goals().find((one) => one.next);
            return next ? { at: next.at, pinned: false } : null;
          })()
        : null;
    // **Wer auf dem Feld des Ziels steht, braucht keine Säule mehr.** Das
    // Ziel liegt im Schrank selbst, und die Säule (immer obenauf gezeichnet)
    // lief mitten durch die Tür, die man öffnen soll — der gelbe Saum war
    // daneben kaum zu sehen. Gemeldet: _„Der ziel marker kann gerne
    // verschwinden wenn ich auf dem feld stehe davon."_ Dieselbe Grenze wie
    // beim Pfeil (`GOAL_NEAR`).
    let near = false;
    if (goal) {
      ctx.rig.getHeadPosition(_guideHead);
      near = Math.hypot(goal.at.x - _guideHead.x, goal.at.z - _guideHead.z) < GOAL_NEAR;
    }
    const shown = !!goal && !near && this.player && !this.crew.simulation && !this.crew.hidden;
    this.pinBeacon.visible = shown;
    this.guideArrow.visible = shown && immersive && this.crew.hp > 0;
    if (!shown) return;
    this.pinBeacon.position.set(goal.at.x, 0, goal.at.z);
    const colour = goal.pinned ? PIN_COLOUR : GOAL_COLOUR;
    for (const child of this.pinBeacon.children)
      ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(colour);
    this.pinClock += dt;
    const pulse = 0.5 + 0.5 * Math.sin(this.pinClock * 4);
    const ring = this.pinBeacon.children[1] as THREE.Mesh<
      THREE.RingGeometry,
      THREE.MeshBasicMaterial
    >;
    ring.scale.setScalar(1 + pulse * 0.35);
    if (!this.guideArrow.visible) return;
    // Der Pfeil: 0,55 m vor und 0,5 m unter den Augen, flach, zum Ziel gedreht.
    ctx.rig.getHeadPosition(_guideHead);
    ctx.rig.getHeadForward(_guideForward);
    const dx = goal.at.x - _guideHead.x;
    const dz = goal.at.z - _guideHead.z;
    const far = Math.hypot(dx, dz);
    // Wer davorsteht, braucht keinen Pfeil mehr.
    this.guideArrow.visible = far > GOAL_NEAR;
    this.guideArrow.position.set(
      _guideHead.x + _guideForward.x * 0.55,
      _guideHead.y - 0.5,
      _guideHead.z + _guideForward.z * 0.55,
    );
    this.guideArrow.rotation.set(0, Math.atan2(-dx, -dz), 0);
    ((this.guideArrow.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(
      colour,
    );
  }
  /**
   * **Der Pfeil vor der Brust** (`stepPin`): ein flacher Pfeil aus Kegel und
   * Stiel, der zum nächsten Ziel zeigt. Ein Stoff für beide Teile, unbeleuchtet.
   */
  private readonly guideArrow = (() => {
    const group = new THREE.Group();
    group.name = 'guide-arrow';
    const material = new THREE.MeshBasicMaterial({
      color: GOAL_COLOUR,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
    });
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 12), material);
    head.rotation.x = -Math.PI / 2;
    head.position.z = -0.08;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 8), material);
    shaft.rotation.x = -Math.PI / 2;
    shaft.position.z = 0.02;
    group.add(head, shaft);
    group.visible = false;
    return group;
  })();
  private stepMonsterProbe(): void {
    const monster = this.host.state().monster;
    const shown = !!monster && this.host.state().monsterOn && !this.crew.simulation;
    this.monsterProbe.visible = shown;
    if (!shown) return;
    if (!this.monsterProbe.parent) this.root.add(this.monsterProbe);
    this.monsterProbe.position.set(monster.x, 0.87, monster.z);
  }

  /**
   * **Das Ersatzteil in die Faust der Brille legen** — oder zurück in den
   * Streifen vor der Kamera.
   *
   * In der Brille gehört es an den Griff des rechten Controllers: Dort ist
   * die Hand, und ein Teil, das vor der Kamera schwebt, wäre in der Brille
   * ein Aufkleber auf der Scheibe. Am Schirm hängt es dagegen im Streifen mit
   * Lampe und Medkit, wie jedes andere Ding in der rechten Hand.
   */
  private carryInHand(inHand: boolean): void {
    const controller = this.host.ctx.input.get(this.partHand);
    const grip = controller?.grip;
    const wanted: THREE.Object3D = inHand && grip ? grip : this.torch;
    const held = wanted !== this.torch;
    // **Loslassen lässt es fallen** — wie jedes Ding, das man greift: Wer die
    // Greif-Taste dieser Hand drückt und wieder loslässt, legt das Teil dort
    // ab, wo die Hand ist (`dropPart`). Gewünscht: _„Das item kann ich auch
    // fallen lassen, es muss nicht direkt in meinem gürtel sein."_
    if (held && controller) {
      const squeezed = controller.squeeze.pressed;
      if (squeezed) this.partGripped = true;
      else if (this.partGripped) {
        this.partGripped = false;
        this.dropPart();
        return;
      }
    } else this.partGripped = false;
    if (this.heldPart.parent === wanted) return;
    wanted.add(this.heldPart);
    this.heldPart.position.set(0, held ? -0.02 : 0, held ? -0.12 : 0);
  }
  /** Welche Hand in der Brille das Teil trägt (`choosePartHand`). */
  private partHand: Handedness = 'right';
  /** Ob die Greif-Taste der Hand mit dem Teil schon gedrückt war (`carryInHand`). */
  private partGripped = false;

  /** Die Hand für ein Teil: eine, die kein Werkzeug hält — sonst die rechte. */
  private choosePartHand(): void {
    const free = (hand: Handedness): boolean => !this.host.carried?.(hand);
    this.partHand = free('right') ? 'right' : free('left') ? 'left' : 'right';
    // Gerade erst gegriffen: Hält die Hand die Greif-Taste schon, zählt erst
    // ihr Loslassen danach (`carryInHand`).
    this.partGripped = !!this.host.ctx.input.get(this.partHand)?.squeeze.pressed;
  }

  /**
   * **Die eigene Figur wirft vor der eigenen Lampe keinen Schatten.** Die
   * Lampe hängt am Kopf, und von oben steht die Figur samt Helm im Kegel:
   * Beim Laufen fiel ihr Schatten genau dorthin, wohin man leuchtete
   * (gemeldet: _„beim laufen scheint bei von oben das licht verdeckt zu
   * werden"_). Je Sekunde einmal nachgesehen, weil Teile der Figur erst
   * nachladen (`denyShadow`).
   */
  private stepOwnShadow(dt: number): void {
    this.shadowClock -= dt;
    if (this.shadowClock > 0) return;
    this.shadowClock = 1;
    this.host.ctx.avatar.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) denyShadow(node);
    });
  }

  /**
   * **Aus den Augen halten die Hände, was sie zeigen** — gemeldet: _„bei "aus
   * den augen" sollen die hände die lampe bzw. gegenstände so halten wie in vr
   * und nicht unnötig dumm rum hängen"_. Bis hierher hingen Lampe und Sensor
   * als Streifen an der Kamera, und die Handschuhe vor dem Auge
   * (`PortalWorld.screenHands`) schwebten daneben. Jetzt liegt der rechte
   * Streifen (Lampe, Medkit, Granate, Teil) in der rechten Faust, der linke
   * (Radar, Röntgen, zweite Lampe) in der linken, aufs Fadenkreuz gedreht wie
   * ein Werkzeug in der Brille (`aimQuaternion`), und die Faust trägt dessen
   * Haltung (`screenPose`). Von oben, in der Brille und am Boden bleibt es,
   * wie es war.
   */
  private holdInScreenHands(fallen: boolean): void {
    const ctx = this.host.ctx;
    const hands = fallen ? null : (this.host.screenHands?.() ?? null);
    const right = hands ? hands.right.hold : ctx.camera;
    // Links der Griff selbst: Die linke Hand vor dem Auge ist nur zum Ansehen
    // gebaut, ihr Halteknoten (`hold`) hängt an nichts (`ScreenHand.offHand`).
    const left = hands ? hands.left.grip : ctx.camera;
    if (this.torch.parent !== right) right.add(this.torch);
    if (this.scanner.parent !== left) left.add(this.scanner);
    if (!hands) {
      this.torch.position.set(TORCH_AT.x, TORCH_AT.y, TORCH_AT.z);
      this.scanner.position.set(SCANNER_AT.x, SCANNER_AT.y, SCANNER_AT.z);
      // Nur die Neigung (`updateTools`), keine Drehung aus der Hand von eben.
      this.torch.rotation.set(this.torch.rotation.x, 0, 0);
      this.scanner.rotation.set(this.scanner.rotation.x, 0, 0);
      this.scanner.scale.setScalar(1);
      return;
    }
    this.torch.position.copy(this.heldLamp.holdPosition);
    aimQuaternion(hands.right, this.torch.quaternion);
    this.scanner.position.copy(this.leftLamp.holdPosition);
    if (this.sensorMode === 'radar' || this.sensorMode === 'xray') {
      // **Ein Schirm schaut den an, der ihn hält** — aufs Fadenkreuz gedreht
      // stand er kantig vor dem Auge, und man las nichts.
      // Und er steht knapp über der Faust, wo man ihn sieht: Die linke Hand
      // sitzt so tief am Rand, dass ein Schirm in ihr unter dem Bild läge.
      hands.left.grip.updateWorldMatrix(true, false);
      hands.left.grip.getWorldQuaternion(_handTurn).invert();
      ctx.camera.getWorldQuaternion(_viewTurn);
      this.scanner.quaternion.copy(_handTurn).multiply(_viewTurn);
      this.scanner.scale.setScalar(SCANNER_IN_HAND);
      ctx.camera.updateWorldMatrix(true, false);
      ctx.camera.localToWorld(_screenAt.set(SCANNER_AT.x, SCANNER_AT.y, SCANNER_AT.z));
      this.scanner.position.copy(hands.left.grip.worldToLocal(_screenAt));
    } else {
      aimQuaternion(hands.left, this.scanner.quaternion);
      this.scanner.scale.setScalar(1);
    }
  }

  /**
   * **Welche Faust die Hand vor dem Auge macht** (`PortalWorld.screenHandPose`)
   * — die eingemessene Haltung dessen, was sie gerade hält, oder `null`.
   */
  screenPose(side: Handedness): string | null {
    if (!this.player || this.crew.hp <= 0) return null;
    if (side === 'left') return this.sensorMode === 'off' ? null : this.sensorMode;
    switch (this.rightItem) {
      case 'flashlight':
        return 'flashlight';
      case 'grenade':
        return 'stun-grenade';
      case 'medkit':
      case 'part':
        return 'grab';
      default:
        return null;
    }
  }

  private updateTools(dt: number): void {
    const ctx = this.host.ctx;
    const immersive = ctx.renderer.xr.isPresenting;
    // **Wer fällt, behält sein Licht** (`fallen`): Lampe und Glimmlicht
    // bleiben an, nur ohne Gehäuse, und die Lampe schaut senkrecht hinunter
    // auf den Körper — das ist das Licht über dem Toten. Ginge sie aus, und
    // käme dafür ein eigener Strahler, änderte sich die Zahl der Lichter, und
    // three.js übersetzte im Augenblick des Todes jeden Shader der Station neu
    // (gemessen: Sekunden ohne Bild).
    const fallen = this.crew.hp <= 0;
    const available = this.player && !this.crew.simulation && !this.crew.hidden;
    // **Das Ersatzteil bleibt in der Hand, auch wenn die Hand etwas anderes
    // zeigt.** `rightItem` sagt nur, was man *sieht*; getragen wird, was im
    // Inventar steht (`carriedPart`). Sonst wäre ein Umschalten auf die Lampe
    // ein Weg, das Teil verschwinden zu lassen.
    const part = carriedPart(this.host.spec(), this.host.state());
    if (!part && this.rightItem === 'part') this.freePart();
    // **Von oben leuchtet die Lampe auf den Boden.** Sie hängt an der Kamera
    // der Augen, und die schaut von oben geradeaus — der Kegel traf nur die
    // nächste Wand, der Boden davor blieb schwarz (_„Bei von oben sollte der
    // lichtkegel auch unten den boden bereich (wie ein dreieck) beleuchten"_).
    // Dort neigt sie sich deshalb nach unten; aus den Augen und in der Brille
    // zeigt sie weiter, wohin man schaut.
    const tilt = fallen ? -Math.PI / 2 : ctx.topDown && !immersive ? TORCH_TILT_TOP : 0;
    this.torch.rotation.x = tilt;
    this.scanner.rotation.x = tilt;
    this.torch.visible = available && !immersive && this.rightItem !== 'off';
    this.heldLamp.visible = this.rightItem === 'flashlight';
    this.heldLamp.setLit(this.torch.visible && this.rightItem === 'flashlight' && this.torchLit);
    this.heldLamp.setHousingVisible(!fallen);
    this.leftLamp.setHousingVisible(!fallen);
    // Eine Lampe, nicht zwei: Fällt sie rechts zurück in die Hand (Granate
    // gezündet, Teil verbaut), ist sie links nicht mehr.
    if (this.rightItem === 'flashlight' && this.sensorMode === 'flashlight')
      this.sensorMode = 'off';
    this.holdInScreenHands(fallen);
    this.heldMedkit.visible = this.rightItem === 'medkit' && !fallen;
    if (this.rightItem === 'grenade' && !this.crew.inventory.includes('stun-grenade'))
      this.rightItem = 'flashlight';
    this.heldGrenade.visible = this.rightItem === 'grenade' && !fallen;
    // In der Brille hält die Hand selbst das Teil: Der Griff des rechten
    // Controllers ist die Hand, und das Modell hängt daran, solange es
    // getragen wird. Nur beim Wechsel umgehängt — jedes Bild neu einhängen
    // hieße, den Szenengraph je Bild anzufassen.
    const inHand = !!part && available && !fallen && immersive;
    this.carryInHand(inHand);
    this.heldPart.visible = inHand || (!immersive && !fallen && this.rightItem === 'part');
    this.scanner.visible = available && !immersive && this.sensorMode !== 'off';
    this.handheldRadar.visible = this.sensorMode === 'radar' && !fallen;
    this.handheldXray.visible = this.sensorMode === 'xray' && !fallen;
    this.leftLamp.visible = this.sensorMode === 'flashlight';
    this.leftLamp.setLit(this.scanner.visible && this.sensorMode === 'flashlight' && this.torchLit);
    this.stepDropped();
    this.stepMonsterProbe();
    this.stepPin(dt);
    this.stepBlind(dt);
    this.stepHands(ctx);
    this.stepHandUse(ctx);
    ctx.camera.getWorldDirection(_direction);
    const targets = this.radarTargets();
    this.handheldRadar.setTargets(targets);
    this.handheldRadar.setTarget(this.radarTarget);
    if (this.scanner.visible && this.sensorMode === 'radar')
      this.handheldRadar.updateDisplay(dt, _head, _direction);
    this.handheldXray.updateView(
      this.root,
      _head,
      this.scanner.visible && this.sensorMode === 'xray' && !this.sensorOff,
    );
    if (immersive)
      for (const hand of ['left', 'right'] as const) {
        const tool = this.host.carried?.(hand);
        if (tool instanceof FlashlightTool) {
          tool.setBeamGuide(false);
          tool.setGlow(false);
        }
        if (tool instanceof RadarTool) {
          tool.setTargets(targets);
          tool.setTarget(this.radarTarget);
          tool.chooser = this.openRadarMenu;
        }
        if (tool instanceof XrayTool) tool.setSubjects(() => this.scanSubjects);
      }
    // **Was auf den Ausrüstungstischen liegt** (`host.gear`): am Schirm mit
    // `E`, in der Brille mit dem Griff wie jedes Werkzeug.
    for (const [id, tool] of this.host.gear?.() ?? []) {
      if (this.gearBound.has(tool)) continue;
      this.gearBound.add(tool);
      tool.userData.interactionLabel = `E: ${gearName(id)} nehmen`;
      const take = (): void => this.takeTableGear(id, tool);
      this.bind(tool, take, false, true, { use: take, radius: 0.35 });
    }
    // **Und die Tische selbst**: `E` legt zurück, was dorthin gehört — oder
    // nimmt es, wenn es daliegt. Gewünscht: _„auf einem tisch soll immer nur
    // ein werkzeug liegen, was ich auch dort ablegen kann"_.
    for (const table of this.host.gearTables?.() ?? []) {
      const object = table.object;
      if (!object) continue;
      const carried = !table.onTable && this.carriesGear(table.id);
      object.userData.interactionLabel = table.onTable
        ? `E: ${table.name} nehmen`
        : carried
          ? `E: ${table.name} ablegen`
          : `Tisch: ${table.name}`;
      if (this.gearBound.has(object)) continue;
      this.gearBound.add(object);
      const id = table.id;
      const use = (): void => this.useGearTable(id);
      this.bind(object, use, false, true, { use, radius: 0.55 });
    }
    const floating = this.host.floatingTorch?.();
    if (floating?.visible && floating !== this.floatingTorch) {
      this.floatingTorch = floating;
      floating.userData.interactionLabel = 'E: Taschenlampe aufnehmen';
      // Mit eigenem Halbmesser: Die Ausdehnung einer Lampe ist ihr Lichtkegel,
      // und der reichte als Trefferfläche über den halben Vorplatz.
      const take = (): void => {
        if (ctx.renderer.xr.isPresenting) {
          this.host.say('Taschenlampe mit dem Griff greifen.');
          return;
        }
        this.host.ctx.pointer.remove(floating);
        this.host.unusable?.(floating);
        if (this.focusedTarget === floating) {
          this.focusedTarget = null;
          this.crosshair.dataset.label = '';
        }
        this.host.takeFloatingTorch?.();
        this.floatingTorch = null;
        this.rightItem = 'flashlight';
        this.host.say(
          'Taschenlampe aufgenommen. Der Werkzeug-Knopf legt sie weg und nimmt sie wieder zur Hand.',
        );
      };
      this.bind(floating, take, false, true, { use: take, radius: 0.35 });
    }
  }

  /** Ob ich das Werkzeug dieses Tischs bei mir habe — die Lampe hat man am Schirm immer. */
  private carriesGear(id: GearTool): boolean {
    return id === 'flashlight' || this.crew.inventory.includes(id);
  }

  /** Ein Werkzeug vom Tisch nehmen, vom Schirm aus (`E`). */
  private takeTableGear(id: string, tool: THREE.Object3D): void {
    const name = gearName(id);
    if (this.host.ctx.renderer.xr.isPresenting) {
      this.host.say(`${name} mit dem Griff greifen.`);
      return;
    }
    this.host.ctx.pointer.remove(tool);
    this.host.unusable?.(tool);
    this.host.takeGear?.(id);
    if (id === 'xray' || id === 'radar') this.sensorMode = id;
    this.host.say(
      id === 'stun-grenade'
        ? 'Blendgranate genommen · G zündet sie (eine Ladung).'
        : `${name} genommen.`,
    );
    this.paint();
  }

  /** `E` an einem Ausrüstungstisch: zurücklegen, was dorthin gehört, oder nehmen, was daliegt. */
  private useGearTable(id: GearTool): void {
    const table = this.host.gearTables?.().find((one) => one.id === id);
    if (!table) return;
    if (this.host.ctx.renderer.xr.isPresenting) {
      this.host.say(
        `${table.name}: mit dem Griff nehmen, über dem Tisch loslassen legt es zurück.`,
      );
      return;
    }
    if (table.onTable) {
      if (id === 'flashlight') {
        const floating = this.host.floatingTorch?.();
        if (floating) {
          this.host.ctx.pointer.remove(floating);
          this.host.unusable?.(floating);
        }
        this.host.takeFloatingTorch?.();
        this.floatingTorch = null;
        this.rightItem = 'flashlight';
        this.host.say('Taschenlampe aufgenommen.');
        this.paint();
        return;
      }
      const tool = this.host.gear?.().find(([one]) => one === id)?.[1];
      if (tool) this.takeTableGear(id, tool);
      return;
    }
    if (!this.carriesGear(id)) {
      const article = id === 'flashlight' || id === 'stun-grenade' ? 'die' : 'das';
      this.host.say(`Hier gehört ${article} ${table.name} hin.`);
      return;
    }
    this.host.returnGear?.(id);
    if (id === 'flashlight' && this.rightItem === 'flashlight') this.rightItem = 'off';
    if (id === 'flashlight' && this.sensorMode === 'flashlight') this.sensorMode = 'off';
    if (id === 'stun-grenade' && this.rightItem === 'grenade') this.rightItem = 'flashlight';
    if ((id === 'xray' || id === 'radar') && this.sensorMode === id) this.sensorMode = 'off';
    this.host.say(`${table.name} abgelegt.`);
    this.host.ctx.refreshWorldMenu();
    this.stamp = '';
    this.paint();
  }

  private heal(): void {
    const index = this.crew.inventory.indexOf('medkit');
    if (!this.roundOnly()) return;
    if (index < 0 || this.crew.hp === 3 || this.crew.hp === 0) {
      this.host.say('Medkit nötig, oder Anzug bereits intakt.');
      return;
    }
    this.crew.inventory.splice(index, 1);
    this.crew.hp = Math.min(3, this.crew.hp + 1);
    this.crew.invulnerable = 3;
    if (!this.crew.inventory.includes('medkit') && this.rightItem === 'medkit')
      this.rightItem = 'off';
    this.sound('success');
    this.host.say('Wunde versorgt. Ein Treffer geheilt.');
    this.host.ctx.refreshWorldMenu();
  }

  /**
   * **Aus dem Schutzschrank, wie man hineinkam** — in der Brille mit Trigger
   * oder Greif-Taste einer freien Hand (`shipHandUse.lockerExitPress`). Von
   * innen bietet der Schrank keinen Saum an (`lockerInteraction`), also fragt
   * hier niemand den Kern, sondern die Knöpfe selbst. Eine Hand, deren Laser
   * auf einer Menüseite liegt, meint das Menü.
   */
  private stepLockerExit(): void {
    const ctx = this.host.ctx;
    if (!this.player || !this.crew.hidden || this.crew.simulation) return;
    if (!ctx.renderer.xr.isPresenting) return;
    const hands: HandPress[] = [];
    for (const hand of ['left', 'right'] as const) {
      const controller = ctx.input.get(hand);
      if (!controller?.tracked) continue;
      hands.push({
        trigger: controller.trigger.justPressed,
        grip: controller.squeeze.justPressed,
        free: (this.host.handFree?.(hand) ?? false) && !ctx.pointer.hoveringWith(hand),
      });
    }
    if (!lockerExitPress(hands, this.interactionCooldown <= 0)) return;
    this.leaveLocker();
    this.paint();
  }

  update(dt: number): void {
    const ctx = this.host.ctx;
    const state = this.host.state();
    const crew = this.crew;
    // **Wechselt die Runde, schreibt die Konsole der Zentrale neu** — sie nennt
    // oben den Modus (`paint`), und sonst zeichnet sie nur auf einen Handgriff.
    const mode = this.roundMode();
    if (mode !== this.paintedMode) {
      this.paintedMode = mode;
      this.paint();
    }
    this.stepTraining();
    ctx.rig.getHeadPosition(_head);
    this.interactionCooldown = Math.max(0, this.interactionCooldown - dt);
    this.stepLockerExit();
    this.stepChore(dt, _head);
    this.paintChoreDom();
    if (this.crew.hidden) this.stepLockerGhost(dt);
    this.stepArchiveRadio();
    this.updateTools(dt);
    this.command.mesh.visible = true;
    for (const door of this.doors) {
      const locked = this.host.doorLocked?.(door.id) ?? state.shut.includes(door.id);
      const goal = Number(this.host.doorOpen?.(door.id) ?? !locked);
      door.light.color.setHex(locked ? 0xff5267 : 0x78ffd0);
      for (const lever of door.levers) lever.set(locked, dt);
      const before = door.amount;
      door.amount += Math.sign(goal - before) * Math.min(Math.abs(goal - before), dt * DOOR_SPEED);
      // **Die Blätter gleiten seitlich in die Wand** statt aufzuschwingen —
      // gewünscht: _„Türen sollten am besten zur Seite in die Wand
      // aufsliden"_. Ein Schiebeblatt ist offen, sobald der Spalt reicht, und
      // klappt niemandem ins Gesicht. Ganz offen ist es unsichtbar: Was dann
      // noch aus der Wand ragte, wäre nur ein Flimmern.
      for (const leaf of door.leaves) {
        leaf.pivot.position.x = -door.amount * leaf.width;
        leaf.pivot.visible = door.amount < 0.98;
      }
    }
    // **Der Saum sitzt auf der Zielkiste** — aber nur, wenn die Kiste
    // überhaupt verraten werden darf: Bei einem Menschen am Archiv nennt
    // `objectives()` den Raum (`rules/roundSetup.goalPrecision`), und dann
    // leuchtet hier nichts.
    const goal = this.host.objectives?.()[0];
    // **Und nicht mehr, wenn man davorsteht** (`GOAL_NEAR`, wie die Säule):
    // Der Saum des Ziels hat dasselbe Gelb wie der Saum beim Zeigen
    // (`core/highlight.HIGHLIGHT_COLOR`), und wer mit der Hand auf die
    // Zielkiste zeigte, sah darum keinen Unterschied — gemeldet: _„nicht
    // erkennbar kein highlight wenn ich daneben stehe und darauf zeige mit
    // einer freien hand"_. Auf dem Feld ist der Saum beim Zeigen das einzige
    // Leuchten an der Kiste.
    let atGoal = false;
    if (goal?.kind === 'crate') {
      this.host.ctx.rig.getHeadPosition(_guideHead);
      atGoal = Math.hypot(goal.at.x - _guideHead.x, goal.at.z - _guideHead.z) < GOAL_NEAR;
    }
    this.seam(goal?.kind === 'crate' && !atGoal ? goal.id : '');
    // Das Röntgengerät blendet die Kennzeichen der noch vollen Kisten ein —
    // sein Schild hing hier jahrelang unbenutzt herum, während stattdessen ein
    // Inhaltsschild dauerhaft am Schrank klebte.
    const scanning = this.sensorMode === 'xray' && !this.sensorOff && !crew.hidden && crew.hp > 0;
    for (const cabinet of this.cabinets) {
      const opened = crew.opened.includes(cabinet.id);
      const amount = THREE.MathUtils.damp(cabinet.leaf.scale.y, opened ? 0.025 : 1, 8, dt);
      cabinet.leaf.scale.y = amount;
      cabinet.leaf.position.y = cabinet.leafY + ((1 - amount) * cabinet.leafHeight) / 2;
      if (cabinet.lootMesh) {
        const takeable = this.lootTakeable(cabinet);
        cabinet.lootMesh.visible = takeable;
        this.glowLoot(cabinet, takeable && opened);
      }
      cabinet.group.visible =
        (cabinet.id !== 'test-supply' || crew.options.test) &&
        (!cabinet.room || !this.visibleRooms || this.visibleRooms.has(cabinet.room));
      cabinet.scanner.visible =
        scanning &&
        cabinet.group.visible &&
        !!cabinet.scanSubject &&
        !crew.inventory.includes(cabinet.id) &&
        cabinet.at.distanceToSquared(_head) < XRAY_LABEL_RANGE * XRAY_LABEL_RANGE;
    }
    for (const locker of this.lockers) {
      // Zerstört ist, was im Stand steht — auch bei einer Runde, die man mit
      // schon aufgerissenen Kabinen betritt, und zurück auf heil beim Reset.
      const wrecked = this.wrecked(locker.id);
      if (wrecked !== !!locker.wreck) this.setWrecked(locker, wrecked);
      if (wrecked) continue;
      const amount = THREE.MathUtils.damp(locker.leaf.scale.y, locker.open ? 0.025 : 1, 8, dt);
      locker.leaf.scale.y = amount;
      locker.leaf.position.y = locker.leafY + ((1 - amount) * locker.leafHeight) / 2;
    }
    for (const id of this.wreckClock.step(dt, state.destroyed)) {
      const locker = this.lockers.find((l) => l.id === id);
      if (locker) this.burst('sparks', _pos.copy(locker.group.position).setY(1.5));
    }
    this.effects.update(dt);
    if (this.player) {
      this.updateSuitVisibility();
      this.stepHelmet(ctx);
      // Das Ende zeigt am Bildschirm die Tafel (`stepEnd`, „Mission
      // gescheitert" und der Knopf mit der Uhr); der Schirm an der Kamera ist
      // dann nur noch für die Brille da.
      this.status.mesh.visible =
        (!crew.simulation && !!crew.hidden) ||
        ((state.phase === 'lost' || state.phase === 'won') && ctx.renderer.xr.isPresenting);
      const fogged = !crew.simulation && (crew.exertion > 0.005 || crew.hp < 3 || !!crew.hidden);
      // **Von oben gar nicht** — die Scheibe hängt an der Kamera der Augen und
      // schwebte dort als Glasplatte vor der Figur; eine Schicht über dem Bild
      // war auch zu viel (_„ich denke der atem overlay kann in "von oben"
      // gerne weg bleiben"_).
      this.visor.visible = fogged && !(ctx.topDown && !ctx.renderer.xr.isPresenting);
      this.stepOwnShadow(dt);
      // Der Beschlag der Anstrengung höchstens leicht — dieselbe Klage wie
      // beim Atem (`stepHelmet`): Beim Rennen war die Sicht sonst weg.
      this.visor.material.uniforms.fogAmount!.value = Math.min(crew.exertion, VISOR_FOG_MAX);
      this.visor.material.uniforms.time!.value += dt;
      this.visor.material.uniforms.damage!.value = Math.max(
        crew.hidden ? 0.2 : 0,
        (3 - crew.hp) / 3,
      );
      ctx.avatar.head.getWorldPosition(_pos);
      ctx.avatar.worldToLocal(_pos);
      this.suit.position.set(_pos.x, _pos.y - 0.62, _pos.z);
      this.suit.rotation.y = ctx.avatar.bodyYaw;
      this.wound.visible = crew.hp < 3;
      const hidden = (!crew.simulation && !!crew.hidden) || crew.hp === 0;
      if (hidden !== this.hiddenWas) {
        if (hidden) this.savedRigFrozen = ctx.rig.frozen;
        ctx.rig.frozen = hidden || this.savedRigFrozen;
        this.hiddenWas = hidden;
        // Wer im Schrank steckte, als die Runde neu anfing (Übung → echte
        // Runde, Abbrechen), verliert das Versteck mit dem frischen Stand —
        // dann darf auch der durchsichtige Schrank nicht stehen bleiben.
        if (!hidden) for (const locker of this.lockers) this.ghostLocker(locker, false);
      }
      // **Das Panel und das Weltmenü teilen sich die linke Bildhälfte** — und
      // lagen deshalb auf 1280×800 übereinander (Befund: y ≈ 460–590). Wer
      // das Menü aufmacht, will das Menü; das Panel kommt zurück, sobald es
      // zu ist. Dieselbe Regel wie beim Fadenkreuz eine Zeile weiter.
      this.dom.hidden = ctx.renderer.xr.isPresenting || ctx.menu.isOpen;
      this.crosshair.hidden = ctx.renderer.xr.isPresenting || ctx.menu.isOpen;
      this.optionsRoot.hidden =
        !this.optionsOpen || ctx.renderer.xr.isPresenting || ctx.menu.isOpen;
      this.stepCrouch(dt);
      this.menuButton.hidden = ctx.renderer.xr.isPresenting || ctx.menu.isOpen;
      this.stepEnd(ctx, dt);
      this.stepPuzzle(ctx);
      this.stepCompass(ctx, state.phase === 'running' && !crew.simulation);
      this.stepArrow(ctx, state.phase === 'running' && !crew.simulation);
      // Solange die Mission läuft, nie in der Bot-Runde und nie im Menü: Ohne
      // Runde gibt es nichts zu zählen, und wer einer Bot-Runde zusieht, hat
      // weder Sauerstoff noch Aufträge. In der Brille **und** am Desktop —
      // beide spielen dieselbe Station und brauchen dieselbe Anzeige.
      const round =
        state.phase === 'running' && !crew.simulation ? (this.host.round?.() ?? null) : null;
      // In der Brille der Streifen an der Kamera, am Bildschirm der im DOM —
      // derselbe Inhalt, zwei Stellen, weil die Kamera von oben eine andere ist.
      this.hud.mesh.visible = !!round && ctx.renderer.xr.isPresenting;
      this.hudDom.hidden = !round || ctx.renderer.xr.isPresenting || ctx.menu.isOpen;
      if (ctx.renderer.xr.isPresenting || ctx.menu.isOpen) this.toast.hide();
      else if (!this.toast.element.hidden) this.toast.move(this.toastSpot());
      this.hudTimer -= dt;
      // **Der Ladebalken läuft schneller als die Uhr.** Ein Balken, der
      // viermal je Sekunde springt, sieht aus wie ein Ruckeln; solange ein
      // Handgriff läuft, wird deshalb jedes Bild gemalt.
      if (round && (this.hudTimer <= 0 || this.chore)) {
        // Viermal je Sekunde nachsehen, aber nur malen, wenn sich der Text
        // geändert hat: Die Uhr springt einmal je Sekunde, ein erledigter
        // Auftrag soll aber nicht bis zur nächsten vollen Sekunde warten.
        this.hudTimer = 0.25;
        this.paintHud(round);
      }
      this.stepSound(dt, _head);
      this.stepSimulation(dt);
      this.comfort?.update(dt);
    } else {
      this.status.mesh.visible = false;
      this.hud.mesh.visible = false;
      this.hudDom.hidden = true;
      this.menuButton.hidden = true;
      this.arrow.hidden = true;
    }
    this.paintTimer -= dt;
    if (this.paintTimer <= 0) {
      this.paintTimer = 0.12;
      this.paint();
    }
  }

  /** Der Kompass folgt dem Blick: Himmelsrichtungen und die Ziele des Technikers. */
  /**
   * **Die Ziele für Kompass und Pfeil** — vorneweg die Markierung der
   * Zentrale, wenn eine steht (`HauntState.pin`): Wer sie setzt, meint „da
   * hin", und das ist dann das nächste Ziel.
   */
  private goals(): MapGoal[] {
    const goals = this.host.objectives?.() ?? [];
    const pin = this.host.state().pin;
    if (!pin) return goals;
    return [
      { id: 'pin', at: pin, label: 'Markierung', next: true, kind: 'crate', precision: 'exact' },
      ...goals.map((goal) => ({ ...goal, next: false })),
    ];
  }

  private stepCompass(ctx: WorldContext, running: boolean): void {
    if (!this.compass) return;
    // **Von oben kein Streifen, sondern der Pfeil an der Figur** (`stepArrow`).
    running ||= !!this.host.state().pin;
    const shown = running && !ctx.topDown && !ctx.renderer.xr.isPresenting && !ctx.menu.isOpen;
    this.compass.element.hidden = !shown;
    // Und die Tafel rückt unter ihn — oder an den oberen Rand, wenn er weg
    // ist. Vorher blieben die 44 px seiner Zeile auch dann frei, wenn dort
    // nichts stand (`haunting.css`, `--orbital-head`).
    this.dom.classList.toggle('has-compass', shown);
    if (!shown) return;
    ctx.camera.getWorldDirection(_direction);
    const yaw = Math.atan2(-_direction.x, -_direction.z);
    this.compass.update(yaw, { x: _head.x, z: _head.z }, this.goals());
  }

  /**
   * **Der Pfeil zum Ziel, von oben** — gewünscht: _„Die Navigation kann bei
   * (von oben) […] das aktuelle Ziel […] mit einer Pfeil Richtung am Spieler
   * gezeigt"_ werden. Gerechnet wird auf dem Schirm: Figur und Ziel werden
   * durch dieselbe Kamera geworfen, und der Pfeil steht ein Stück neben der
   * Figur in Richtung des Ziels — so stimmt er bei jeder Drehung der Kamera.
   * Ziele sind dieselben wie im Kompass (`HauntingWorld.objectives`); gezeigt
   * wird nur das nächste.
   */
  private stepArrow(ctx: WorldContext, running: boolean): void {
    const goal =
      running || this.host.state().pin ? this.goals().find((one) => one.next) : undefined;
    const camera = ctx.viewCamera;
    if (!goal || !ctx.topDown || !camera || ctx.renderer.xr.isPresenting || ctx.menu.isOpen) {
      this.arrow.hidden = true;
      return;
    }
    const distance = Math.hypot(goal.at.x - _head.x, goal.at.z - _head.z);
    const me = _pos.set(_head.x, 0.9, _head.z).project(camera);
    const mx = (me.x * 0.5 + 0.5) * window.innerWidth;
    const my = (-me.y * 0.5 + 0.5) * window.innerHeight;
    const there = _arrowGoal.set(goal.at.x, 0.9, goal.at.z).project(camera);
    const dx = (there.x * 0.5 + 0.5) * window.innerWidth - mx;
    const dy = (-there.y * 0.5 + 0.5) * window.innerHeight - my;
    // Wer schon davorsteht, braucht keinen Pfeil mehr.
    if (distance < 1.5 || Math.hypot(dx, dy) < 1) {
      this.arrow.hidden = true;
      return;
    }
    const angle = Math.atan2(dy, dx);
    const ring = ARROW_RING;
    this.arrow.hidden = false;
    this.arrow.style.transform = `translate(${mx + Math.cos(angle) * ring}px, ${my + Math.sin(angle) * ring}px)`;
    this.arrow.style.setProperty('--arrow-turn', `${angle}rad`);
    const text = `${goal.label} · ${Math.round(distance)} m`;
    if (this.arrowLabel.textContent !== text) this.arrowLabel.textContent = text;
  }

  /**
   * **Das Ende einer Runde am Bildschirm.** Gewünscht: _„Wenn der Techniker
   * stirbt […] Kamera zoomt zum Techniker, [Tod-]Animation wird gespielt.
   * Spieler spawnt nach ein paar Sekunden automatisch in Einsatzzentrale.
   * Oben nur Text Mission gescheitert. Darunter ein Button „Zur
   * Einsatzzentrale … 3" (und zählt runter)."_
   *
   * Beim Wechsel auf „vorbei" fällt die Figur um (`AvatarBody.act('death')`,
   * die Spur `Death_A` des Space Rangers), die Kamera von oben fährt bis auf
   * 60 % des Abstands heran (`DEATH_ZOOM`), und die Uhr läuft `END_SECONDS`. Bei null — oder
   * auf Druck — geht es zurück (`respawn`). Danach, sobald die Runde nicht
   * mehr vorbei ist, steht die Figur wieder auf und die Kamera fährt zurück.
   * Gewonnen geht derselbe Weg, nur ohne Umfallen.
   */
  private stepEnd(ctx: WorldContext, dt: number): void {
    const phase = this.host.state().phase;
    const over = (phase === 'lost' || phase === 'won') && !this.crew.simulation;
    if (!over) {
      if (this.endClock !== null) {
        this.endClock = null;
        this.endDone = false;
        ctx.avatar.revive();
        ctx.avatar.setSpirit(false);
        if (this.viewBefore) ctx.topDownView?.set(this.viewBefore);
        this.viewBefore = null;
      }
      return;
    }
    if (this.endClock === null) {
      this.endClock = END_SECONDS;
      this.endDone = false;
      if (phase === 'lost') {
        ctx.avatar.act('death');
        // **Als Geist und im Licht** — sonst lag die Figur in einer dunklen
        // Station im Schwarzen, und vom Umfallen sah man nichts. Das Licht ist
        // die eigene Lampe, die jetzt hinunterleuchtet (`updateTools`,
        // `fallen`), und kein eigener Strahler mehr: Ein Licht mehr übersetzte
        // jeden Shader der Station neu.
        ctx.avatar.setSpirit(true);
      }
      const view = ctx.topDown ? ctx.topDownView : undefined;
      if (view) {
        this.viewBefore = view.get();
        view.set({
          heading: this.viewBefore.heading,
          zoom: Math.max(TOP_DOWN_MIN, this.viewBefore.zoom * DEATH_ZOOM),
        });
      }
      this.stamp = '';
    }
    if (this.endDone) return;
    this.endClock = Math.max(0, this.endClock - dt);
    const count = this.dom.querySelector('[data-countdown]');
    const text = String(Math.max(1, Math.ceil(this.endClock)));
    if (count && count.textContent !== text) count.textContent = text;
    if (this.endClock <= 0) this.respawn();
  }

  /**
   * **Zurück in die Einsatzzentrale** — der Knopf der Endkarte, `A` nach dem
   * Ende und der Ablauf der Uhr (`stepEnd`): Die Runde geht zurück in die
   * Übung (`host.stop`, heile Kabinen, voller Anzug), und man steht am
   * Rückkehrpunkt der Zentrale (`home`), immer noch im Anzug.
   */
  private respawn(): void {
    if (this.endDone) return;
    this.endDone = true;
    this.host.stop?.();
    this.home();
    this.stamp = '';
  }

  private paint(): void {
    if (this.disposed) return;
    this.paintHands();
    // Die Konsole der Zentrale nennt die Runde wie jede andere Stelle
    // (`rules/roundFlow.ts`): oben der Modus, dann die zwei Starts — jede
    // Zeile mit ihrer Aktion (`rules/commandConsole.ts`).
    this.rows(
      this.command,
      this.commandRows().map((row) => row.text),
    );
    // Die Türen zeigen ihren Stand an den Hebeln (`DoorLever`, im Bildtakt).
    for (const screen of this.screens)
      if (screen.mesh.userData.locker) {
        const id = screen.mesh.userData.locker as string;
        const locker = this.lockers.find((l) => l.id === id);
        if (this.wrecked(id)) this.rows(screen, ['ZERSTÖRT', 'KEIN SCHUTZ']);
        else
          this.rows(screen, ['SCHUTZ', locker?.open ? 'OFFEN' : 'BEREIT', 'ANTIPPEN: VERSTECKEN']);
      }
    for (const console of this.consoles) this.paintRepair(console);
    this.paintStatus();
    this.paintDom();
  }
  private base(screen: Screen, title: string): CanvasRenderingContext2D {
    const c = screen.ctx;
    c.fillStyle = '#081823';
    c.fillRect(0, 0, screen.canvas.width, screen.canvas.height);
    c.strokeStyle = '#33556a';
    c.lineWidth = 3;
    c.strokeRect(2, 2, screen.canvas.width - 4, screen.canvas.height - 4);
    c.fillStyle = '#7de9ec';
    c.font = 'bold 30px system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(
      title,
      screen.canvas.width / 2,
      screen.canvas.height * 0.12,
      screen.canvas.width - 30,
    );
    return c;
  }
  private rows(screen: Screen, rows: string[]): void {
    const key = rows.join('|');
    if (screen.mesh.userData.paint === key) return;
    screen.mesh.userData.paint = key;
    const c = this.base(screen, '');
    const { width: w, height: h } = screen.canvas;
    rows.forEach((row, i) => {
      c.fillStyle = i === 2 ? '#184c48' : i % 2 ? '#142e3c' : '#0e222e';
      c.fillRect(9, (i * h) / rows.length + 4, w - 18, h / rows.length - 8);
      c.fillStyle = i === 2 ? '#a9ffdf' : '#dcebf0';
      c.font = `600 ${Math.min(34, (h / rows.length) * 0.43)}px system-ui`;
      c.fillText(row, w / 2, ((i + 0.5) * h) / rows.length, w - 35);
    });
    screen.texture.needsUpdate = true;
  }
  private paintRepair(console: Console): void {
    const { screen, repair } = console;
    const p = console.practice ?? puzzleFor(this.crew, repair.id);
    const done = console.training ? console.solved : this.host.state().done.includes(repair.id);
    if (done || !p.open) {
      this.rows(screen, [
        repair.title.toUpperCase(),
        done ? 'SYSTEM ONLINE' : `BENÖTIGT: ${repair.item}`,
        done
          ? console.training
            ? 'ANTIPPEN: ÜBUNG ZURÜCKSETZEN'
            : 'NÄCHSTEN AUFTRAG ERFRAGEN'
          : 'ABDECKUNG ANTIPPEN',
      ]);
      return;
    }
    const key = JSON.stringify([p, console.selected]);
    if (screen.mesh.userData.paint === key) return;
    screen.mesh.userData.paint = key;
    const c = this.base(screen, repair.title.toUpperCase());
    const w = screen.canvas.width,
      h = screen.canvas.height;
    c.font = '24px system-ui';
    c.fillStyle = '#b6c9d4';
    if (repair.puzzle === 'wires') {
      c.fillText('Start wählen → gleiches Symbol verbinden', w / 2, h * 0.21);
      const colors = ['#f5aa71', '#70def0', '#dcb5ff', '#b3d57b'],
        symbols = ['▲', '●', '■', '◆'];
      for (let i = 0; i < 4; i++) {
        const y = h * (0.35 + i * 0.16);
        c.font = '38px sans-serif';
        c.fillStyle = colors[i]!;
        c.fillText(`${console.selected === i ? '› ' : ''}${symbols[i]}`, w * 0.18, y);
        c.fillStyle = colors[repair.order[i]!]!;
        c.fillText(symbols[repair.order[i]!]!, w * 0.82, y);
        const link = p.links[i];
        if (link !== undefined && link >= 0) {
          c.strokeStyle = colors[i]!;
          c.lineWidth = 8;
          c.beginPath();
          c.moveTo(w * 0.27, y);
          c.lineTo(w * 0.73, h * (0.35 + link * 0.16));
          c.stroke();
        }
      }
    } else if (repair.puzzle === 'sequence') {
      c.fillText('Archiv: Freigabefolge durchgeben', w / 2, h * 0.3);
      c.font = '48px monospace';
      c.fillText(p.links.join(' ') || '— — —', w / 2, h * 0.46);
      for (let i = 0; i < 4; i++) c.fillText(String(i + 1), ((i + 0.5) * w) / 4, h * 0.72);
    } else {
      c.fillText('Archiv: Frequenzen ansagen · Ziffern drehen', w / 2, h * 0.3);
      c.font = '64px monospace';
      for (let i = 0; i < 3; i++)
        c.fillText(String(p.digits[i] ?? 1), ((i + 0.5) * w) / 3, h * 0.55);
      c.font = '32px system-ui';
      c.fillText('FREQUENZEN BESTÄTIGEN', w / 2, h * 0.86);
    }
    screen.texture.needsUpdate = true;
  }
  private paintStatus(): void {
    const hidden = !!this.crew.hidden;
    const phase = this.host.state().phase;
    if (!hidden && phase !== 'won' && phase !== 'lost') return;
    const title = hidden
      ? 'SCHUTZSCHRANK / GESCHÜTZT'
      : phase === 'won'
        ? 'MISSION ERFÜLLT'
        : 'MISSION GESCHEITERT';
    const c = this.base(this.status, title);
    const w = this.status.canvas.width,
      h = this.status.canvas.height;
    c.fillStyle = '#d8e7ec';
    c.font = '29px system-ui';
    c.fillText(
      hidden
        ? 'Du bist sicher. Der Ausgang ist jederzeit offen.'
        : phase === 'won'
          ? 'Alle Systeme repariert. Die Crew ist gerettet.'
          : 'Dein Anzug wurde beschädigt. Die Runde ist vorbei.',
      w / 2,
      h * 0.4,
      w - 36,
    );
    c.fillStyle = '#16494f';
    c.fillRect(22, h * 0.58, w - 44, h * 0.32);
    c.fillStyle = '#adffe8';
    c.font = 'bold 42px system-ui';
    c.fillText(
      hidden ? 'AUSGANG · ANTIPPEN / E' : 'ZUR EINSATZZENTRALE · ANTIPPEN / E',
      w / 2,
      h * 0.78,
      w - 44,
    );
    this.status.texture.needsUpdate = true;
  }
  /**
   * **Die Aufträge des Technikers**, wie der Streifen sie zeigt — dieselbe
   * Rechnung wie das 2D-HUD (`rules/roundHud.ts`), damit beide Anzeigen
   * dasselbe zählen. Die Raumnamen kommen aus dem Bauplan.
   */
  private hudTasks(): HudTask[] {
    const spec = this.host.spec();
    const state = this.host.state();
    return hudTasks({
      repairs: repairsFor(spec),
      roomName: (id) => roomOf(spec, id)?.name ?? id,
      done: state.done,
      taken: state.taken,
      inventory: this.crew.inventory,
    });
  }

  /**
   * Der Streifen im Blickfeld, zwei Zeilen: oben links die Uhr, oben rechts
   * die Anzug-Leben, darunter die drei Aufträge — voll, halb, leer, und
   * daneben der nächste im Klartext. Was dort steht und wann es rot wird,
   * rechnet `rules/roundHud.ts` — dieselbe Regel wie auf den Telefonen und in
   * der 2D-Welt. Gemalt wird nur, wenn sich etwas geändert hat; die Uhr tut
   * das einmal je Sekunde.
   */
  private paintHud(round: MapRound): void {
    // **Am Kopf steht, in welcher Runde man ist** (`rules/roundFlow.ts`): In
    // der Übung läuft keine Uhr, die man lesen müsste — dort steht an ihrer
    // Stelle „ÜBUNGSRUNDE", in der Brille wie am Bildschirm. Die echte Runde
    // und die Vorführung zeigen den Sauerstoff wie bisher.
    const mode = this.roundMode();
    const clock = roundHud(round);
    const hud =
      mode === 'practice' || mode === 'over'
        ? { ...clock, oxygen: MODE_TEXT[mode].badge, low: false, color: '#8cc8ff' }
        : clock;
    // **Die zweite Zeile gibt es nur, wenn er allein spielt**
    // (`hudTasksVisible`): Sitzt am Archiv ein Mensch, ist das Wissen dessen
    // Platz, und der Techniker holt es sich am Funk. Die erste Zeile — Uhr
    // und Anzug — bleibt in jedem Fall; das ist sein Anzug.
    const orders = hudTasksVisible(powersOf(loadSetup()));
    const tasks = orders ? this.hudTasks() : [];
    const pips = taskPips(tasks);
    // Der nächste offene Auftrag ist der, der zählt; sind alle fertig, geht es
    // zurück in die Einsatzzentrale, und genau das steht dann dort.
    const next = tasks.find((task) => task.step < 2);
    const line = !orders ? '' : next ? `${next.room}: ${next.title}` : 'Zurück zur Einsatzzentrale';
    // **Der Handgriff kommt als dritte Zeile dazu** (`rules/chore.ts`): Er
    // gehört in denselben Streifen und nicht in ein zweites Fenster — in der
    // Brille gibt es kein zweites Fenster, und am Desktop sähe man ihn dort
    // nicht, weil man auf die Kiste schaut.
    const chore = this.chore;
    const filled = chore ? Math.round(choreProgress(chore) * 40) : 0;
    // **Die Bildrate steht mit in der ersten Zeile** — dieselbe Messung wie
    // im Grafik-Menü (`FrameStats.latest`, halbe Sekunden), aber ohne dass
    // man dafür das Menü aufmachen muss: Ob die Quest stottert, sieht man so
    // beim Spielen, nicht erst danach.
    const sample = this.host.ctx.frame();
    const fps = sample ? `${sample.fps.toFixed(0)} FPS` : '';
    const key = `${hud.oxygen}|${hud.suit}|${hud.color}|${fps}|${pips}|${line}|${orders}|${chore?.label ?? ''}|${filled}`;
    if (this.hud.mesh.userData.paint === key) return;
    this.hud.mesh.userData.paint = key;
    this.paintHudDom(hud, round, chore, filled);
    const c = this.hud.ctx;
    const { width: w, height: h } = this.hud.canvas;
    // Ohne Auftragszeile ist der Streifen **eine** Zeile hoch und nicht eine
    // halbleere Tafel: Die Uhr rückt in die Mitte, die Trennlinie fällt weg.
    // Läuft ein Handgriff, braucht die zweite Zeile ihren Platz trotzdem — der
    // Balken steht dort, und die Uhr bleibt darüber stehen: Wer eine Kiste
    // aufklappt, verliert seinen Sauerstoffstand nicht aus den Augen.
    const top = orders || chore ? h * 0.5 : h;
    const pad = h * 0.16;
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(8, 24, 35, 0.78)';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = hud.low ? hud.color : '#33556a';
    c.lineWidth = 4;
    c.strokeRect(2, 2, w - 4, h - 4);
    c.textBaseline = 'middle';
    c.fillStyle = hud.color;
    c.textAlign = 'left';
    c.font = `bold ${Math.round(top * 0.56)}px system-ui`;
    c.fillText(hud.oxygen, pad, top / 2, w * 0.5);
    const oxygenEnd = pad + Math.min(c.measureText(hud.oxygen).width, w * 0.5);
    c.textAlign = 'right';
    c.font = `${Math.round(top * 0.5)}px system-ui`;
    c.fillStyle = round.suit > 0 ? '#adffe8' : hud.color;
    c.fillText(hud.suit, w - pad, top / 2, w * 0.3);
    const suitStart = w - pad - Math.min(c.measureText(hud.suit).width, w * 0.3);
    // Die Bildrate nimmt, was zwischen Uhr und Anzug frei bleibt — klein und
    // gedämpft, eine Auskunft und keine dritte Anzeige.
    c.textAlign = 'left';
    c.font = `${Math.round(top * 0.34)}px system-ui`;
    c.fillStyle = '#8fb0bd';
    const fpsX = oxygenEnd + pad * 0.8;
    c.fillText(fps, fpsX, top / 2, Math.max(1, suitStart - fpsX - pad * 0.5));
    if (!orders) {
      this.paintChore(chore, top, h);
      this.hud.texture.needsUpdate = true;
      return;
    }
    // Die Trennlinie macht aus zwei Zeilen zwei Zeilen und nicht einen Absatz.
    c.strokeStyle = '#1e3a4a';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(pad, top);
    c.lineTo(w - pad, top);
    c.stroke();
    c.textAlign = 'left';
    c.fillStyle = next ? '#7de9ec' : '#adffe8';
    c.font = `${Math.round(top * 0.52)}px system-ui`;
    c.fillText(pips, pad, top + (h - top) / 2);
    const pipsWidth = c.measureText(pips).width;
    c.fillStyle = '#d8e7ec';
    c.font = `${Math.round(top * 0.42)}px system-ui`;
    c.fillText(line, pad + pipsWidth + pad * 0.7, top + (h - top) / 2, w - pipsWidth - pad * 3);
    this.paintChore(chore, top, h);
    this.hud.texture.needsUpdate = true;
  }

  /**
   * **Der Streifen am Bildschirm** (`.orbital-hud`, oben in der Tafel): links
   * die Zeit, rechts der Anzug als Herzen — gewünscht: _„Darunter kann dann
   * gerne das Panel sein mit Zeit links, rechts Anzug (mit Herzen)"_. Die
   * Auftragszeile steht hier nicht mehr (_„Die Mission unten am Bildschirm
   * kann weg"_); wohin es geht, sagt der Kompass oder von oben der Pfeil. Die
   * Brille behält ihren Streifen an der Kamera (`paintHud`).
   */
  private paintHudDom(
    hud: ReturnType<typeof roundHud>,
    round: MapRound,
    chore: Chore | null,
    filled: number,
  ): void {
    const top = el('div', `orbital-hud__row${hud.low ? ' is-low' : ''}`);
    const oxygen = el('strong', 'orbital-hud__oxygen', hud.oxygen);
    oxygen.style.color = hud.color;
    const suit = el('span', 'orbital-hud__suit');
    suit.setAttribute('aria-label', `Anzug ${round.suit} von ${round.suitMax}`);
    const alive = Math.max(0, Math.min(round.suitMax, round.suit));
    for (let i = 0; i < round.suitMax; i++)
      suit.append(el('i', i < alive ? 'is-full' : '', i < alive ? '♥' : '♡'));
    top.append(oxygen, suit);
    const rows: HTMLElement[] = [top];
    if (chore) {
      const bar = el('div', 'orbital-hud__chore');
      const fill = el('i', 'orbital-hud__fill');
      fill.style.width = `${Math.round((filled / 40) * 100)}%`;
      bar.append(el('span', '', chore.label), fill);
      rows.push(bar);
    }
    this.hudDom.replaceChildren(...rows);
  }

  /**
   * **Der Balken über dem Streifen**, solange ein Handgriff läuft: eine Zeile
   * Text und ein Fortschritt, mehr nicht. Er liegt **über** dem Streifen und
   * schiebt ihn nicht beiseite — wer eine Kiste aufklappt, will die Uhr nicht
   * verlieren, und ein Streifen, der dabei die Höhe wechselt, springt im
   * Blickfeld.
   */
  private paintChore(chore: Chore | null, top: number, h: number): void {
    if (!chore) return;
    const c = this.hud.ctx;
    const { width: w } = this.hud.canvas;
    const pad = h * 0.16;
    // Nur die untere Zeile gehört dem Balken — die Uhr darüber bleibt stehen.
    c.fillStyle = 'rgba(8, 24, 35, 0.96)';
    c.fillRect(2, top, w - 4, h - top - 2);
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = '#c8ffd9';
    c.font = `${Math.round((h - top) * 0.42)}px system-ui`;
    const text = `${chore.label} · stillstehen`;
    c.fillText(text, pad, top + (h - top) * 0.34, w * 0.55);
    const barY = top + (h - top) * 0.62;
    const barH = Math.max(5, (h - top) * 0.24);
    c.fillStyle = 'rgba(140, 170, 230, 0.24)';
    c.fillRect(pad, barY, w - pad * 2, barH);
    c.fillStyle = '#8ff0b0';
    c.fillRect(pad, barY, (w - pad * 2) * choreProgress(chore), barH);
  }

  private nearby(): {
    cabinet?: Cabinet;
    console?: Console;
    room?: HouseRoom;
    door?: Door;
    locker?: Locker;
  } {
    this.host.ctx.rig.getHeadPosition(_head);
    const spec = this.host.spec();
    const room = roomAt(spec, Math.floor(_head.x / TILE), Math.floor(_head.z / TILE)) ?? undefined;
    return {
      cabinet: this.cabinets.find(
        (c) =>
          (c.id === 'test-supply' ? this.crew.options.test : c.room === room?.id) &&
          _head.distanceTo(_pos.copy(c.at).setY(1)) < 2.8,
      ),
      console: this.consoles.find(
        (c) => !c.training && c.repair.roomId === room?.id && _head.distanceTo(c.at) < PANEL_RANGE,
      ),
      room,
      locker: this.lockers.find(
        (l) =>
          this.inLockerRoom(l.id) &&
          _head.distanceTo(_pos.copy(l.group.position).setY(1.4)) < PANEL_RANGE,
      ),
      door: this.doors.find((d) => _head.distanceTo(_pos.copy(d.at).setY(1)) < 2.8),
    };
  }
  private paintDom(): void {
    if (!this.player) return;
    // **In der Brille gibt es dieses Panel nicht** (`dom.hidden`, `update`) —
    // und trotzdem wurde es achtmal je Sekunde durchgerechnet, samt einer
    // Signatur über den halben Stand als JSON. Wer es nicht sieht, malt es
    // nicht; die Signatur sorgt dafür, dass es beim nächsten Aufschlagen
    // nachgezogen wird.
    if (this.dom.hidden) return;
    const state = this.host.state(),
      crew = this.crew,
      near = this.nearby();
    // **In der Bot-Runde zählt nicht, was neben der Kamera liegt** — sie folgt
    // dem Techniker aus Zahlen, und in einer Türöffnung kippten Raum und Tür
    // je Bild hin und her: Das Panel baute sich ohne Pause neu, und kein Knopf
    // darin blieb lange genug stehen, um ihn zu drücken.
    const shown = crew.simulation ? {} : near;
    const signature = JSON.stringify([
      crew.options,
      crew.hp,
      crew.hidden,
      crew.inventory,
      crew.opened,
      crew.puzzles,
      crew.simulation,
      this.followBot,
      this.sensorMode,
      this.rightItem,
      state.phase,
      state.done,
      shown.cabinet?.id,
      shown.console?.repair.id,
      shown.console?.practice,
      shown.console?.selected,
      shown.console?.solved,
      shown.room?.id,
      shown.door?.id,
      shown.locker?.id,
      shown.locker?.open,
      state.destroyed,
      this.messages,
    ]);
    const stage = this.host.botStage?.() ?? '';
    const intentText = `Techniker: ${stage === 'flee' ? 'Flucht vor Gefahr' : stage === 'hide' ? 'Leise im Schutzschrank' : 'Mission erfüllen'} · Monster: ${{ patrol: 'Patrouille', investigate: 'Geräusch untersuchen', hunt: 'Verfolgung', search: 'Letzte Position absuchen' }[crew.threat.mode]}`;
    const currentIntent = this.dom.querySelector('[data-ai-intent]');
    if (currentIntent) currentIntent.textContent = intentText;
    if (signature === this.stamp) return;
    this.stamp = signature;
    // Welche Klappen offen standen, steht an ihnen selbst — und solange die
    // Tafel zugeklappt ist, gibt es sie nicht. Deshalb wird beides gemerkt:
    // Wer zuklappt und wieder aufklappt, findet sein „Mission, Ausrüstung &
    // Testdeck" so vor, wie er es verlassen hat.
    const expanded =
      this.dom.querySelector<HTMLDetailsElement>('details[data-main]')?.open ?? this.mainOpen;
    const testsExpanded =
      this.dom.querySelector<HTMLDetailsElement>('details[data-tests]')?.open ?? this.testsOpen;
    this.mainOpen = expanded;
    this.testsOpen = testsExpanded;
    // **Oben die Anzeige und sonst nur, was gerade zu tun ist.** Gewünscht:
    // _„Das ui des Technikers ist überladen."_ Weg sind die Titelzeile
    // („ORBITAL · ECHTE RUNDE · ANZUG 3/3 …" — Uhr und Anzug stehen jetzt im
    // Streifen `hudDom`, links die Zeit, rechts die Herzen), _Zuklappen_,
    // _⚙ Optionen_ (das Pausemenü hängt am Menüknopf oben links,
    // `menuButton`) und die Zeile mit den Händen.
    this.dom.replaceChildren(this.hudDom);
    // **Nach dem Ende nur noch das Ende** (`stepEnd`): oben „Mission
    // gescheitert", darunter der eine Knopf „Zur Einsatzzentrale … 5", der
    // herunterzählt und am Ende von selbst drückt.
    const over = (state.phase === 'lost' || state.phase === 'won') && !crew.simulation;
    this.dom.classList.toggle('is-over', over);
    if (over) {
      const result = el('div', 'orbital-result');
      result.setAttribute('role', 'alert');
      const go = actionKey('Zur Einsatzzentrale … ', 'respawn');
      const count = el('span', '', String(Math.max(1, Math.ceil(this.endClock ?? END_SECONDS))));
      count.dataset['countdown'] = '';
      go.append(count);
      result.append(
        el(
          'strong',
          'orbital-result__title',
          state.phase === 'lost' ? 'Mission gescheitert' : 'Mission erfüllt',
        ),
        go,
      );
      this.dom.append(result);
      return;
    }
    if (crew.simulation) {
      const intent = el('div', '', intentText);
      intent.dataset.aiIntent = '';
      this.dom.append(
        actionKey(this.followBot ? 'Freie Kamera' : 'Bot folgen', 'follow-bot'),
        el(
          'div',
          '',
          'KI-Wege: Cyan = Techniker · Rot = Monster · Ring = Ziel · Flächen = Blickfelder · Orange = Hörbereich bei Sprint (Wände dämpfen) · FUNK = Standort / Gefahr / Auftrag',
        ),
        intent,
        el(
          'div',
          'orbital-player__keys',
          this.followBot
            ? 'Kamera folgt dem Bot · Freie Kamera: selbst durch das Schiff laufen'
            : 'Freie Kamera · WASD oder Stock · Bot folgen holt dich zurück',
        ),
      );
    }
    if (crew.hidden) this.dom.append(actionKey('Schutzschrank verlassen', 'leave'));
    const panel = el('details');
    panel.dataset.main = '';
    panel.open = expanded;
    panel.append(el('summary', '', 'Mission, Ausrüstung & Testdeck'));
    this.dom.append(panel);
    const row = el('div', 'orbital-player__actions');
    panel.append(row);
    const button = (text: string, action: string, into: HTMLElement = row): void => {
      into.append(actionKey(text, action));
    };
    if ((!near.room && !crew.simulation) || crew.hp === 0) {
      // **Dieselben drei Absichten wie im Van und in der Brille**
      // (`rules/lobby.ts`). Vorher standen hier „Mission starten" und „Test
      // ohne Monster", daneben in der Brille „TEST / ohne Monster" und im Van
      // „Test ohne Monster (2D)" — dreimal dasselbe, dreimal anders benannt.
      // Die Verteilung kommt aus dem Speicher (`loadSetup`), weil sie dort
      // ohnehin bei jeder Änderung landet: So sagt die Zeile darunter
      // dasselbe wie die Tafel im Van, ohne einen zweiten Draht dorthin.
      const setup = loadSetup();
      const active = intentOf(setup);
      for (const intent of INTENTS)
        button(
          `${intent === active ? '● ' : ''}${INTENT_LABELS[intent]} — ${INTENT_HINTS[intent]}`,
          `intent:${intent}`,
        );
      row.append(el('div', 'orbital-player__setup', describeSetup(setup)));
      button(`Skeld · ${crew.options.rooms} Räume`, 'rooms');
      button(MONSTERS.find((m) => m.id === crew.options.monster)!.name, 'monster');
    }
    // Kein Ducken-Knopf mehr: Schleichen liegt am Stock (`mission.stickPace`)
    // und am Bildschirm auf `Strg`.
    button('Medkit', 'heal');
    // **Ablegen steht nur da, wenn etwas abzulegen ist.** Ein Knopf, der bei
    // leeren Händen nichts tut, ist einer, den man mitten in der Flucht trifft.
    if (carriedPart(this.host.spec(), state))
      button(
        `${lootLabel(this.host.spec(), carriedPart(this.host.spec(), state))} ablegen`,
        'drop',
      );
    if (crew.hidden) button('Schutzschrank verlassen', 'leave');
    if (near.cabinet && !crew.hidden) {
      button(`${near.cabinet.mark} öffnen / schließen`, `open:${near.cabinet.id}`);
      if (crew.opened.includes(near.cabinet.id) && near.cabinet.loot)
        button(
          `Nehmen: ${lootLabel(this.host.spec(), near.cabinet.loot)}`,
          `loot:${near.cabinet.id}`,
        );
    }
    if (near.door && !crew.hidden) button('Schiebetür bedienen', `door:${near.door.id}`);
    // Der Wartungskasten ist ein eigenes Menü (`openPuzzle`) — hier steht nur
    // der Weg dorthin, für wen `A` gerade nicht zur Hand ist.
    if (near.console && !crew.hidden)
      button(`${near.console.repair.title}: Wartungskasten`, `console:${near.console.repair.id}`);
    if (near.locker && !crew.hidden) {
      const box = el('div');
      panel.append(box);
      const wrecked = this.wrecked(near.locker.id);
      box.append(
        el(
          'span',
          '',
          wrecked
            ? 'Kabine zerstört — kein Schutz mehr. '
            : 'Schutzschrank — ohne Code, einfach hinein. ',
        ),
      );
      // Keine Knöpfe an einem Wrack: Es nimmt keinen Gast.
      if (!wrecked) button('Verstecken', `locker:${near.locker.id}:1`, box);
    }
    if (crew.options.test) {
      const details = el('details');
      details.dataset.tests = '';
      details.open = testsExpanded;
      details.append(el('summary', '', 'Test / Räume / Simulation'));
      panel.append(details);
      button(crew.options.bright ? 'Übungslicht aus' : 'Übungslicht an', 'light', details);
      button(crew.simulation ? 'Bot-Runde beenden' : 'Bot-Runde anschauen', 'simulate', details);
      // Das Tempo der Bot-Runde steht im Optionsmenü (`shipOptions`), nicht
      // mehr hier: Der Besitzer wollte es dort, wo es die 2D-Welt auch hat.
      if (crew.simulation) {
        button(
          `Licht: ${lightingPreset(this.host.lighting?.() ?? DEFAULT_LIGHTING).label}`,
          'deck-light',
          details,
        );
      }
      button('Zur Zentrale', 'home', details);
      details.append(this.buildTunePanel());
      for (const room of this.host.spec().rooms)
        button(`Testbesuch: ${room.name} / ${roomCode(room.id)}`, `visit:${room.id}`, details);
      if (crew.simulation) {
        const log = el('div', 'orbital-radio');
        log.setAttribute('role', 'log');
        log.setAttribute('aria-label', 'Simulierter Funkverkehr');
        for (const message of this.messages) log.append(el('div', '', message));
        this.dom.append(log);
      }
    }
  }
  /**
   * **Die Justage- und Trainingstafel der Bot-Runde.**
   *
   * Links die Zahlen des Monsters, rechts die des Technikers — dieselben, mit
   * denen die Runde wirklich gespielt wird (`botTuning.ts`). Darunter die drei
   * Knöpfe, die eine Suche anwerfen: Das Training spielt hunderte Runden
   * ohne Bild aus (`roundSim.ts`) und schiebt die Gewichte auf „der Techniker
   * gewinnt 60–70 %" zu. Es rechnet **zwischen den Bildern** weiter, sonst
   * stünde hier ein eingefrorener Tab.
   */
  private tuning(): BotTuning {
    return clampTuning(this.host.tuning?.() ?? null);
  }

  private applyTuning(tuning: BotTuning): void {
    this.host.retune?.(clampTuning(tuning));
    this.refreshTuneLabels();
  }

  private buildTunePanel(): HTMLElement {
    if (this.tunePanelReady) return this.tunePanel;
    this.tunePanelReady = true;
    const panel = this.tunePanel;
    panel.className = 'orbital-tuning';
    panel.append(
      el('summary', '', 'Bots justieren & trainieren'),
      el(
        'p',
        '',
        'Dieselben Zahlen, mit denen die Runde läuft. Das Training sucht Gewichte, ' +
          'mit denen der Techniker im Schnitt 60–70 % der Runden gewinnt.',
      ),
    );

    const group = (
      title: string,
      fields: ReadonlyArray<{
        id: string;
        label: string;
        unit: string;
        min: number;
        max: number;
        step: number;
      }>,
      side: 'monster' | 'technician',
    ): void => {
      const box = el('div', 'orbital-tuning__group');
      box.append(el('h4', '', title));
      for (const field of fields) {
        const key = `${side}:${field.id}`;
        const row = el('label', 'orbital-tuning__row');
        const name = el('span', '', field.label);
        const input = el('input');
        input.type = 'range';
        input.min = String(field.min);
        input.max = String(field.max);
        input.step = String(field.step);
        input.dataset.tune = key;
        const value = el('output');
        input.addEventListener('input', () => {
          const tuning = copyTuning(this.tuning());
          (tuning[side] as unknown as Record<string, number>)[field.id] = Number(input.value);
          this.applyTuning(tuning);
        });
        row.append(name, input, value);
        box.append(row);
        this.tuneLabels.set(key, value);
        this.tuneInputs.set(key, input);
      }
      panel.append(box);
    };
    group('Monster', MONSTER_FIELDS, 'monster');
    group('Techniker', TECHNICIAN_FIELDS, 'technician');

    const actions = el('div', 'orbital-player__actions');
    const button = (text: string, run: () => void): void => {
      const element = uiKey('', { text });
      element.addEventListener('click', run);
      actions.append(element);
    };
    button('Monster trainieren', () => this.startTraining('monster'));
    button('Techniker trainieren', () => this.startTraining('technician'));
    button('Beide trainieren', () => this.startTraining('both'));
    button('Training abbrechen', () => {
      this.training = null;
      this.trainingNote = 'Training abgebrochen.';
      this.refreshTuneLabels();
    });
    button('Auf Auslieferung zurück', () => {
      this.training = null;
      this.trainingNote = 'Ausgelieferte Gewichte wiederhergestellt.';
      this.applyTuning(clampTuning(null));
    });
    panel.append(actions);
    const line = el('div', 'orbital-tuning__status');
    line.setAttribute('role', 'status');
    this.trainingLine = line;
    panel.append(line);
    this.refreshTuneLabels();
    return panel;
  }

  private startTraining(side: TrainingSide): void {
    this.training = new TrainingRun(
      this.tuning(),
      side,
      40,
      TRAINING_DEFAULTS,
      Date.now() & 0xffff || 1,
    );
    this.trainingNote = 'Training läuft …';
    this.refreshTuneLabels();
  }

  private stepTraining(): void {
    const run = this.training;
    if (!run) return;
    // Zehn Millisekunden **je echtem Bild** und nicht je gerechnetem: Im
    // Zeitraffer läuft dieselbe Aktualisierung bis zu sechzehnmal, und achtzig
    // Millisekunden Training je Bild sind kein Training mehr, sondern ein
    // Ruckeln.
    const now = Date.now();
    if (now - this.trainedAt < 14) return;
    this.trainedAt = now;
    run.advance(10);
    const state = run.state;
    // **Einen unfairen Satz spielt die Tafel nicht ein** (`botTraining.FAIR_LIMIT`):
    // Wer bei Reglern am Anschlag anfängt, bekommt sonst nach vierzig
    // Schritten das Beste aus einer aussichtslosen Lage — und damit immer noch
    // eine Seite, die fast jede Runde gewinnt. Die Regler bleiben dann, wie
    // sie waren.
    if ((state.step > 0 || run.finished) && state.fair) this.host.retune?.(state.tuning);
    if (run.finished) {
      this.training = null;
      const rates = `Techniker gewinnt ${Math.round(state.duo * 100)} % zu zweit und ${Math.round(
        state.rate * 100,
      )} % mit Zentrale`;
      this.trainingNote = state.fair
        ? `Training fertig: ${rates} (${
            inBand({ duo: state.duo, crew: state.rate })
              ? 'in beiden Zielbändern'
              : 'noch neben einem Zielband'
          }), ${state.step} Schritte.`
        : `Training ohne fairen Satz beendet: ${rates} — eine Seite gewinnt öfter als ${Math.round(
            FAIR_LIMIT * 100,
          )} %. Die Gewichte bleiben, wie sie waren (${state.step} Schritte).`;
      this.log(`BOT-TRAINING: ${this.trainingNote}`);
    } else
      this.trainingNote = `Training ${Math.round(run.fraction * 100)} % · beste Quoten ${Math.round(
        state.duo * 100,
      )} % / ${Math.round(state.rate * 100)} %`;
    this.refreshTuneLabels();
  }

  private refreshTuneLabels(): void {
    if (!this.tunePanelReady) return;
    const tuning = this.tuning();
    for (const [key, label] of this.tuneLabels) {
      const [side, id] = key.split(':') as ['monster' | 'technician', string];
      const fields = side === 'monster' ? MONSTER_FIELDS : TECHNICIAN_FIELDS;
      const field = fields.find((one) => one.id === id);
      if (!field) continue;
      const value = (tuning[side] as unknown as Record<string, number>)[id]!;
      label.textContent = fieldText(field, value);
      const input = this.tuneInputs.get(key);
      if (input && document.activeElement !== input) input.value = String(value);
    }
    if (this.trainingLine) this.trainingLine.textContent = this.trainingNote;
  }

  /**
   * **Ein Geräusch des Monsters** — genau in dem Bild, in dem es seinen
   * Anlass hat (`monsterRoutine.ts`).
   */
  monsterCue(cue: MonsterCue, at: { x: number; z: number }): void {
    if (!cue) return;
    if (cue === 'breach') {
      this.burst('smoke', _pos.set(at.x, 1.1, at.z));
      this.burst('sparks', _pos.set(at.x, 1.45, at.z));
      this.log('Das Monster reißt die Kabine auf — Rauch und Funken.');
    }
    if (cue === 'scream') this.log('Das Monster schreit vor der Kabine.');
    if (!this.audioOn) return;
    // Ein geöffneter Schrank ist ein lauteres Klacken und kein eigenes Geräusch.
    const kind = cue === 'sniff' ? 'klack' : cue;
    this.audio.play(kind, at, this.crew.options.monster, cue === 'sniff' ? 1.6 : 1);
  }

  /**
   * **Eine Lampe flackert oder geht aus** (`rules/lamps.ts`) — das Sirren dort,
   * wo sie hängt. Es kommt zweimal: einmal, wenn die letzten Sekunden
   * anbrechen, und einmal, wenn es dunkel wird. Die erste Warnung ist der
   * Grund, warum es das Geräusch gibt: Man steht selten unter der Lampe, die
   * gleich ausgeht.
   */
  lampCue(at: { x: number; z: number }): void {
    if (!this.audioOn) return;
    this.audio.play('lamp', at);
  }

  /**
   * **Das Optionsmenü auf- oder zuklappen** und dabei neu schreiben — es
   * ist klein, und ein Menü, das beim Aufmachen einen alten Stand zeigt,
   * ist schlimmer als eines, das jedes Mal neu entsteht.
   */
  showOptions(open: boolean): void {
    this.optionsOpen = open;
    if (open) this.closePuzzle();
    if (open) renderOptions(this.optionsPanel, this.shipOptions());
    this.optionsRoot.hidden = !open;
  }

  /**
   * **Die Einträge des Schiffs**: Zuschauen, Zentrale, Menü, Verbindung, VR,
   * Ton, Runde verlassen — und **in der Bot-Runde das Tempo** (`speedKeys`).
   * Ob man das Schiff von oben oder aus den Augen sieht, steht nicht hier,
   * sondern in _Menü → Ansicht_ des Kerns.
   */
  private shipOptions(): OptionItem[] {
    const crew = this.crew;
    // **Ein Pausemenü** (`rules/roundFlow.ts`): oben, in welcher Runde man
    // ist; zuerst „Weiterspielen"; dann genau ein Weg, die Runde zu ändern;
    // die Ansicht; unten der Weg zu den Rollen. Der Eintrag „Zentrale" ist
    // weg — er führte an dieselbe Stelle wie „Rollen & Aufbau".
    const mode = this.roundMode();
    const items: OptionItem[] = [
      head(pauseTitle(mode)),
      note(MODE_TEXT[mode].line),
      key({ closeOptions: '' }, FLOW.resume),
      head('Runde'),
      ...this.roundKeys(mode),
      watchKey(crew.simulation),
      head(SHARED.view),
      note(`Realitätsnah · ${SHARED.playerView}`),
    ];
    if (this.host.setBlueprint)
      items.push(
        key(
          { blueprint: '' },
          'Grundriss-Vorlage',
          'Der Grundriss der Station als Bild auf dem Boden — Wände, Türen, Gänge',
          { pressed: !!this.host.blueprint?.() },
        ),
      );
    if (crew.simulation) items.push(...speedKeys(this.host.simulationSpeed?.() ?? 1));
    items.push(head(SHARED.open));
    items.push(
      key(
        { pagemenu: '' },
        SHARED.menu,
        'Das Weltmenü der Seite: Welt wechseln, VR, Einstellungen',
      ),
      key({ pagenet: '' }, SHARED.net, SHARED.netHint),
      // **Und der Weg in die Brille.** Er hing bis hierher am Streifen der
      // Seite (`index.html`, `#hud-vr`), und der ist in dieser Welt aus. Der
      // Knopf ist nicht abgebaut, nur versteckt — dieser Eintrag drückt ihn
      // stellvertretend, genau wie es das Telefon tut (`stationUi`).
      key({ pagevr: '' }, 'VR', 'Mit der Brille weiterspielen — dieselbe Runde, dasselbe Schiff'),
      ...soundKeys({
        effects: this.audioOn ? levelLabel(this.hearingAudio.levels.effects) : 'aus',
        ambient: this.audioOn ? levelLabel(this.hearingAudio.levels.ambient) : 'aus',
      }),
    );
    items.push(
      ...leaveKeys().filter((one) => one.kind === 'key' && one.data['leave'] !== undefined),
    );
    return items;
  }

  /** In welcher Runde man ist — Übung, echt, Vorführung, vorbei. */
  private roundMode(): RoundMode {
    return roundMode({
      phase: this.host.state().phase,
      test: this.crew.options.test,
      simulation: this.crew.simulation,
    });
  }

  /**
   * **Die Rundenknöpfe des Pausemenüs** — je Modus genau einer
   * (`roundFlow.pauseActions`). In der Vorführung ist es der Schalter
   * „Zuschauen" darunter, kein zweiter Knopf daneben.
   */
  private roundKeys(mode: RoundMode): OptionItem[] {
    if (mode === 'demo') return [];
    return pauseActions(mode).map((action) =>
      action === 'real'
        ? key({ start: '' }, FLOW.real, FLOW.realHint)
        : action === 'again'
          ? key({ start: '' }, FLOW.again, FLOW.realHint)
          : action === 'back'
            ? key({ stopround: '' }, FLOW.back, FLOW.practiceHint)
            : key({ stopround: '' }, FLOW.stop, FLOW.stopHint, { leave: true }),
    );
  }

  private optionsClick(event: Event): void {
    const pressed = clickedKey(event);
    if (!pressed) return;
    const data = pressed.dataset;
    if (data['watch'] !== undefined) this.toggleSimulation();
    else if (data['start'] !== undefined) this.host.start();
    else if (data['stopround'] !== undefined) this.host.stop?.();
    else if (data['blueprint'] !== undefined) {
      // Das Menü bleibt offen: Man will sehen, dass der Schalter umgelegt ist.
      this.host.setBlueprint?.(!this.host.blueprint?.());
      renderOptions(this.optionsPanel, this.shipOptions());
      return;
    } else if (data['speed'] !== undefined) {
      // Die Stufe wechselt, das Menü bleibt offen: Wer das Tempo stellt,
      // will sehen, welche Pille jetzt leuchtet, und vielleicht gleich die
      // nächste.
      this.host.setSimulationSpeed?.(Number(data['speed']));
      renderOptions(this.optionsPanel, this.shipOptions());
      return;
    } else if (data['stations'] !== undefined) this.host.stations?.();
    else if (data['pagemenu'] !== undefined) this.host.ctx.menu.toggle();
    else if (data['pagenet'] !== undefined) pressPageButton('net');
    else if (data['pagevr'] !== undefined) pressPageButton('vr');
    else if (data['audio'] === 'effects' || data['audio'] === 'ambient') {
      // Ein Regler, der auf „aus" steht, weil der ganze Ton aus ist, schaltet
      // ihn erst wieder an — sonst dreht man an etwas, das man nicht hört.
      if (!this.audioOn) {
        this.audioOn = true;
        this.audio.setEnabled(true);
        this.hearingAudio.setEnabled(true);
      } else this.hearingAudio.cycle(data['audio']);
      renderOptions(this.optionsPanel, this.shipOptions());
      return;
    } else if (data['leave'] !== undefined) this.host.stations?.();
    else if (data['closeOptions'] === undefined) return;
    this.showOptions(false);
    this.stamp = '';
    this.paint();
  }

  private readonly domClick = (event: Event): void => {
    const action = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
      ?.dataset.action;
    if (!action) return;
    this.host.ctx.rig.getHeadPosition(this.lastSoundAt);
    this.actionHand = null;
    const [kind, id, a, b] = action.split(':');
    if (kind === 'start') this.host.start();
    else if (kind === 'test') this.host.test();
    // Die drei Kacheln der Lobby, hier als Knöpfe: Spielen ist die Mission,
    // Trainieren der sichere Test, Zuschauen die Bot-Runde.
    else if (kind === 'intent') {
      if (id === 'watch') this.toggleSimulation();
      else if (id === 'train') this.host.test();
      else this.host.start();
    } else if (kind === 'stations') this.host.stations?.();
    else if (kind === 'fold') this.folded = !this.folded;
    else if (kind === 'options') this.showOptions(!this.optionsOpen);
    else if (kind === 'respawn') this.respawn();
    else if (kind === 'console') this.useConsole(id!);
    else if (kind === 'follow-bot') this.setFollowBot(!this.followBot);
    else if (kind === 'rooms' || kind === 'monster' || kind === 'light') this.commandAction(kind);
    else if (kind === 'heal') this.heal();
    else if (kind === 'drop') this.dropPart();
    else if (kind === 'leave') this.leaveLocker();
    else if (kind === 'menu') this.host.ctx.menu.toggle();
    else if (kind === 'open') this.openCabinet(id!);
    else if (kind === 'loot') this.takeLoot(id!);
    else if (kind === 'repair') this.repairInput(id!, Number(a), Number(b));
    else if (kind === 'locker') this.lockerDigit(id!, Number(a));
    else if (kind === 'door') this.host.door(id!);
    else if (kind === 'simulate') this.toggleSimulation();
    else if (kind === 'deck-light') this.host.setLighting?.({});
    else if (kind === 'visit' && this.crew.options.test) this.visit(id!);
    else if (kind === 'home') this.home();
    this.stamp = '';
    this.paint();
  };

  menu(): MenuEntry[] {
    const row = (id: string, text: string, sub: string, run: () => void): MenuEntry => ({
      id: `orbital:${id}`,
      label: text,
      sub,
      icon: 'cube',
      accent: SHIP.cyan,
      run,
    });
    const rows = [
      ...(this.comfort?.menu() ?? []),
      row(
        'sensor',
        `Linke Hand: ${HAND_LABEL[this.sensorMode]}`,
        'Greifbares Gerät · Radar / Röntgen / leere Hand',
        () => this.cycleSensor(),
      ),
      row('heal', `Medkit · Anzug ${this.crew.hp}/3`, 'Ein Medkit heilt einen Treffer', () =>
        this.heal(),
      ),
      row(
        'leave',
        'Schutzschrank verlassen',
        this.crew.hidden ? 'Du bist versteckt' : 'Kein Schutzschrank aktiv',
        () => this.leaveLocker(),
      ),
      row(
        'audio',
        `Ton: ${this.audioOn ? 'an' : 'aus'}`,
        'Maschinen, Schritte, Sensor und Türen',
        () => {
          this.audioOn = !this.audioOn;
          this.audio.setEnabled(this.audioOn);
          this.hearingAudio.setEnabled(this.audioOn);
        },
      ),
      row(
        'blueprint',
        `Grundriss-Vorlage: ${this.host.blueprint?.() ? 'an' : 'aus'}`,
        'Der Grundriss der Station als Bild auf dem Boden — Wände, Türen, Gänge',
        () => this.host.setBlueprint?.(!this.host.blueprint?.()),
      ),
      row(
        'ambient',
        `Ambiente: ${levelLabel(this.hearingAudio.levels.ambient)}`,
        'Brummen der Station, Dunkelheit, Knarren — aus, leise oder normal',
        () => {
          this.hearingAudio.cycle('ambient');
        },
      ),
    ];
    if (['won', 'lost'].includes(this.host.state().phase))
      rows.unshift(row('restart', FLOW.again, FLOW.realHint, () => this.host.start()));
    if (this.crew.options.test) {
      rows.push(
        row(
          'simulation',
          this.crew.simulation ? 'Bot-Runde beenden' : 'Bot-Runde anschauen',
          'Techniker sammelt Ersatzteile, repariert Systeme und kehrt heim · die Kamera folgt ihm',
          () => this.toggleSimulation(),
        ),
      );
      rows.push({
        id: 'orbital:visits',
        label: 'Testbesuch in einem Raum',
        sub: 'Reparaturen, Schränke und Ausrüstung ausprobieren',
        icon: 'cube',
        accent: SHIP.amber,
        children: this.host
          .spec()
          .rooms.map((r) =>
            row(`visit:${r.id}`, `${r.name} / ${roomCode(r.id)}`, MARKS[r.signature], () =>
              this.visit(r.id),
            ),
          ),
      });
    }
    rows.push(
      row('home', 'Zur Einsatzzentrale', 'In der Übungsrunde oder nach Rundenende', () => {
        if (this.crew.options.test || this.host.state().phase !== 'running') this.home();
        else this.host.say('Während der Mission zu Fuß zur Zentrale zurückkehren.');
      }),
    );
    return rows;
  }
  private visit(id: string): void {
    const room = this.host.spec().rooms.find((r) => r.id === id);
    if (!room || !this.crew.options.test) return;
    this.leaveLocker();
    const c = safeRoomSpawn(this.host.spec(), room.id);
    this.host.travel(new THREE.Vector3(c.x, 0, c.z));
  }
  private home(): void {
    this.leaveLocker();
    if (this.crew.simulation) this.toggleSimulation();
    this.host.travel(new THREE.Vector3(COMMAND_HOME.x, 0, COMMAND_HOME.z));
  }

  /** Wo der Techniker aus Zahlen steht — aus dem Kern der Welt (`flatKernel.ts`). */
  get botPose() {
    return this.crew.simulation ? (this.host.botPose?.() ?? null) : null;
  }

  get botPosition(): THREE.Vector3 | null {
    return this.crew.simulation ? (this.simulated?.root.position ?? null) : null;
  }

  /** Begins a complete, repeatable mission demonstration on the safe test deck. */
  startBotRound(): void {
    if (!this.crew.options.test) return;
    this.leaveLocker();
    const state = this.host.state();
    state.phase = 'running';
    state.time = 0;
    state.done = [];
    state.taken = [];
    state.dropped = [];
    state.lit = [];
    state.shut = [];
    state.fuse = false;
    // Eine neue Bot-Runde beginnt mit heilen Kabinen (`rules/roundRules.ts`).
    state.destroyed = [];
    this.crew.hp = 3;
    this.crew.opened = [];
    this.crew.inventory = [];
    this.crew.puzzles = {};
    this.crew.simulation = true;
    for (const panel of this.dom.querySelectorAll('details')) panel.open = false;
    this.setFollowBot(true);
    this.hiddenWas = false;
    if (!this.simulated) {
      this.simulated = buildActor('crew');
      this.simulated.root.name = 'simulated-astronaut';
    }
    this.root.add(this.simulated.root);
    this.messages.length = 0;
    // **Der Techniker aus Zahlen ist der der 2D-Runde** (`rules/technicianBot.ts`):
    // Der Kern der Welt setzt ihn im nächsten Bild an den Stock
    // (`HauntingWorld.stepKernel`, `crew.simulation`); hier wird nur gezeichnet.
    this.log(
      'BOT-RUNDE: Der Techniker sucht Ersatzteile, repariert drei Systeme und kehrt zurück.',
    );
    this.simulated.root.position.set(COMMAND_HOME.x, 0, COMMAND_HOME.z);
    if (this.host.ctx.renderer.xr.isPresenting)
      this.host.travel(new THREE.Vector3(COMMAND_HOME.x, 6, COMMAND_HOME.z + 5));
    else this.followBotCamera(0, true);
    this.host.ctx.refreshWorldMenu();
    this.stamp = '';
  }

  /**
   * **Ob die Kamera dem Techniker aus Zahlen folgt.** Solange sie folgt, steht
   * das Gestell still (`frozen`); die „Freie Kamera" am Bildschirm ist die
   * Figur selbst, die durch das Schiff läuft — der Freiflug ist mit der
   * gemalten Karte gegangen (`docs/plan-haunting-1m.md`). In der Brille
   * bleibt das Gestell in beiden Fällen still: Dort fliegen die Sticks.
   */
  private setFollowBot(follow: boolean): void {
    this.followBot = follow;
    const ctx = this.host.ctx;
    ctx.rig.frozen = follow || ctx.renderer.xr.isPresenting;
  }

  private toggleSimulation(): void {
    if (!this.crew.options.test) return;
    if (!this.crew.simulation) {
      this.startBotRound();
      return;
    }
    this.leaveBotRound();
  }

  /**
   * **Die Vorführung im Schiff beenden** — ohne sie gleich wieder als die
   * andere anzufangen. Die Welt braucht das, wenn der Zuschauer von innen nach
   * oben wechselt (`HauntingWorld.swapDemo`): Erst muss der Modelltechniker
   * weg, sonst läuft er unter der Karte weiter.
   */
  leaveBotRound(): void {
    if (!this.crew.simulation) return;
    this.crew.hidden = '';
    this.crew.simulation = false;
    this.simulated?.root.removeFromParent();
    this.host.ctx.rig.frozen = false;
    this.host.ctx.refreshWorldMenu();
    this.home();
  }
  private stepSimulation(dt: number): void {
    if (!this.crew.simulation || !this.simulated) return;
    const ctx = this.host.ctx;
    if (ctx.renderer.xr.isPresenting) {
      // In der Brille fliegt der Zuschauer mit den Sticks über das Deck.
      const left = ctx.input.get('left')?.thumbstick,
        right = ctx.input.get('right')?.thumbstick;
      ctx.camera.getWorldDirection(_direction);
      _direction.y = 0;
      _direction.normalize();
      ctx.rig.position.addScaledVector(_direction, -(left?.y ?? 0) * dt * 4);
      ctx.rig.position.x += -_direction.z * (left?.x ?? 0) * dt * 4;
      ctx.rig.position.z += _direction.x * (left?.x ?? 0) * dt * 4;
      ctx.rig.position.y += -(right?.y ?? 0) * dt * 12;
      ctx.rig.position.y = Math.max(0, Math.min(120, ctx.rig.position.y));
      ctx.rig.updateMatrixWorld(true);
    }
    const bot = this.simulated.root;
    const beforeX = bot.position.x,
      beforeZ = bot.position.z;
    bot.visible = !this.crew.hidden;
    const pose = this.botPose;
    if (pose) {
      bot.position.set(pose.x, 0, pose.z);
      bot.rotation.y = pose.yaw + Math.PI;
    }
    // **Das Tempo kommt aus dem Schritt** und nicht mehr aus der Wanduhr: Wie
    // weit der Bot seit dem letzten Bild gekommen ist, geteilt durch die Zeit,
    // ist die Zahl, aus der die Figur ihren Gang zieht. Vorher lief hier
    // `performance.now()` in eine Sinuskurve — eine zweite Uhr für dieselbe
    // Frage, und eine, die auch dann weitertickt, wenn die Runde steht.
    const step = Math.hypot(bot.position.x - beforeX, bot.position.z - beforeZ);
    this.simulated.update(dt, dt > 0 ? step / dt : 0);
    this.followBotCamera(dt);
  }
  /**
   * **Die Kamera folgt dem Techniker aus Zahlen.** Von oben folgt die Kamera
   * des Kerns dem Gestell (`core/TopDownCamera.ts`), also steht das Gestell
   * auf dem Bot; aus den Augen schwebt es schräg über ihm und schaut zu ihm
   * hin — wie bisher.
   */
  private followBotCamera(dt: number, immediately = false): void {
    const ctx = this.host.ctx;
    if (!this.followBot || !this.simulated || ctx.renderer.xr.isPresenting) return;
    const bot = this.simulated.root;
    if (ctx.topDown) {
      const k = immediately ? 1 : 1 - Math.exp(-6 * Math.max(0, dt));
      ctx.rig.position.x += (bot.position.x - ctx.rig.position.x) * k;
      ctx.rig.position.z += (bot.position.z - ctx.rig.position.z) * k;
      ctx.rig.position.y = 0;
      ctx.rig.updateMatrixWorld(true);
      return;
    }
    this.followTarget.copy(bot.position);
    this.followTarget.x += 8;
    this.followTarget.y += 12;
    this.followTarget.z += 10;
    ctx.rig.getHeadPosition(this.followEye);
    this.followEye.lerp(this.followTarget, immediately ? 1 : 1 - Math.exp(-3 * Math.max(0, dt)));
    ctx.rig.setHeadWorldPosition(this.followEye);
    this.followTarget.copy(bot.position).y += 1;
    ctx.camera.lookAt(this.followTarget);
    ctx.rig.updateMatrixWorld(true);
  }
  /** Eine Zeile ins Funkprotokoll der Bot-Runde — auch die Welt schreibt hinein (`HauntingWorld.relay`). */
  log(text: string): void {
    this.messages.push(text);
    if (this.messages.length > 4) this.messages.shift();
    this.host.say(text);
  }

  /**
   * **Der Blitz der Blendgranate** (`HauntingWorld.blastGrenade`): Funken und
   * Rauch, wo sie hochging, und wer nah dran steht, sieht kurz weiß
   * (`blindPlane`). Kein Licht — eines mehr übersetzte jeden Shader neu.
   */
  flashAt(at: THREE.Vector3): void {
    this.burst('sparks', at);
    this.burst('smoke', at);
    this.host.ctx.rig.getHeadPosition(_pos);
    const near = 1 - _pos.distanceTo(at) / 10;
    if (near > 0) this.blind = Math.max(this.blind, 0.4 + near * 0.5);
    this.sound('success');
  }
  private blind = 0;
  private readonly blindPlane = (() => {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    plane.name = 'grenade-flash';
    plane.position.z = -0.3;
    plane.renderOrder = 1000;
    plane.visible = false;
    return plane;
  })();
  private stepBlind(dt: number): void {
    if (!this.blindPlane.parent) this.host.ctx.camera.add(this.blindPlane);
    this.blind = Math.max(0, this.blind - dt * 1.6);
    this.blindPlane.visible = this.blind > 0.01;
    this.blindPlane.material.opacity = Math.min(1, this.blind);
  }

  burst(kind: string, at: THREE.Vector3): void {
    if (kind !== 'sparks' && kind !== 'smoke' && kind !== 'fire') return;
    this.effects.emit(kind, at);
    if (this.audioOn && kind === 'sparks') this.audio.play('spark', at);
  }
  private stepSound(dt: number, head: THREE.Vector3): void {
    if (!this.audioOn) return;
    this.audioTimer -= dt;
    this.effectTimer -= dt;
    const state = this.host.state();
    const room = roomAt(this.host.spec(), Math.floor(head.x / TILE), Math.floor(head.z / TILE));
    if (this.audioTimer <= 0) {
      const step = Math.min(0.1, dt + 0.05 - this.audioTimer);
      this.audioTimer = 0.05;
      this.host.ctx.camera.getWorldDirection(_direction);
      const frame = this.audioFrame;
      const travelled = this.hasAudioHead ? this.audioHead.distanceTo(head) : 0;
      frame.playerSpeed =
        !this.crew.simulation && travelled < 0.8 ? travelled / Math.max(0.02, step) : 0;
      frame.exertion = this.crew.simulation ? 0 : this.crew.exertion;
      this.audioHead.copy(head);
      this.hasAudioHead = true;
      frame.listener.x = head.x;
      frame.listener.z = head.z;
      frame.forward.x = _direction.x;
      frame.forward.z = _direction.z;
      frame.monster = state.monster;
      frame.kind = this.crew.options.monster;
      frame.active = state.monsterOn && !this.crew.simulation;
      // Der Herzschlag ist das Einzige, was bei einer Verfolgung über den
      // Abstand nach hinten Auskunft gibt: je näher, desto schneller.
      const chased =
        state.monster && this.crew.threat.mode === 'hunt' && !this.crew.hidden
          ? Math.max(0, 1 - Math.hypot(state.monster.x - head.x, state.monster.z - head.z) / 18)
          : 0;
      frame.chase = this.crew.options.test && !this.crew.simulation ? 0 : chased;
      frame.test = this.crew.options.test;
      frame.venting = this.crew.venting > 0;
      const engine = stationLayout(this.host.spec()).find((p) => p.id === 'console-engine');
      frame.machine = engine;
      frame.engineRepaired = state.done.includes('engine');
      // Schritte, Rufe und Herzschlag spielt das Paket Audio auf dem Hörmodell
      // der Karte (um Ecken, durch Wände gedämpft); `ShipAudio` behält die
      // übrigen Geräusche und bekommt dasselbe Modell für ihre Entfernung.
      const snapshot = this.host.mapSnapshot?.();
      frame.hearing = snapshot ? this.hearingAudio.lookup(snapshot, frame.listener) : undefined;
      frame.footsteps = !snapshot;
      if (snapshot) {
        this.hearingAudio.update(step, {
          snapshot,
          // Die Schritte zählt die Regie nach der Strecke des Kopfes; in
          // der Bot-Runde fliegt der Kopf nur zu, da geht niemand.
          listener: {
            at: frame.listener,
            forward: frame.forward,
            crouched: this.host.ctx.rig.crouch > 0.15,
            concealed: !!this.crew.hidden || this.crew.simulation,
          },
          kind: frame.kind,
          active: frame.active,
          monster: { pace: this.host.monsterPace?.(), chase: frame.chase },
        });
        frame.playerSpeed = 0;
        frame.chase = 0;
      }
      this.audio.update(step, frame);
    }
    if (room?.kind === 'werkstatt' && this.effectTimer <= 0 && !state.done.includes('engine')) {
      this.effectTimer = 4;
      const engine = stationLayout(this.host.spec()).find((p) => p.id === 'console-engine');
      if (engine) this.burst('smoke', _pos.set(engine.x, 0.6, engine.z));
    }
  }
  private sound(kind: 'door' | 'click' | 'success' | 'error' | 'step', gain = 0.035): void {
    // Das Monster hört das Hantieren auch bei stummgeschaltetem Ton.
    this.host.noise?.(
      this.lastSoundAt,
      kind === 'door' ? NOISE.door : kind === 'click' ? NOISE.click : NOISE.interact,
    );
    if (!this.audioOn) return;
    if (kind === 'door') {
      this.audio.play('door', this.lastSoundAt);
      this.comfort?.pulse('door', this.actionHand);
      return;
    }
    if (kind === 'success') this.comfort?.pulse('success', this.actionHand);
    if (kind === 'error') this.comfort?.pulse('error', this.actionHand);
    const from = kind === 'step' ? 65 : kind === 'error' ? 260 : kind === 'success' ? 620 : 480;
    playTone({
      type: kind === 'error' ? 'sawtooth' : 'sine',
      from,
      to: kind === 'success' ? 920 : from * 0.5,
      duration: 0.15,
      gain,
    });
  }
  dispose(): void {
    // The view owns the shelter return position and demo navigator. A role
    // change must release both before their state outlives those controllers.
    if (this.player) {
      this.leaveLocker();
      if (this.crew.simulation) this.toggleSimulation();
    }
    this.disposed = true;
    // **Die Akteure zuerst, und einzeln.** Sie tragen Figuren aus dem Regal,
    // deren Geometrie der Vorlage im Speicher und allen anderen Kopien gehört
    // (`core/kaykitModel.ts`); `disposeObject(this.root)` am Ende dieser
    // Methode kennt die Ausnahme nicht und gäbe sie allen weg.
    this.simulated?.dispose();
    this.simulated = null;
    if (this.player) {
      window.removeEventListener('keydown', this.keyDown);
      window.removeEventListener('keyup', this.keyUp);
      window.removeEventListener('blur', this.clearKeys);
    }
    if (this.ownsStance) {
      this.host.ctx.rig.updateDesktopCrouch(false, 1);
      this.ownsStance = false;
    }
    this.comfort?.dispose();
    this.crosshair.remove();
    this.torch.removeFromParent();
    this.heldLamp.disposeTool();
    this.scanner.removeFromParent();
    this.handheldXray.disposeTool();
    this.handheldRadar.disposeTool();
    this.leftLamp.disposeTool();
    // Das Teil in der Hand hängt in der Brille am Controller und nicht am
    // Streifen — wer nur den Streifen wegräumt, lässt es dort zurück.
    this.heldPart.removeFromParent();
    disposeObject(this.heldPart);
    disposeObject(this.heldMedkit);
    this.status.mesh.removeFromParent();
    disposeObject(this.status.mesh);
    this.hud.mesh.removeFromParent();
    disposeObject(this.hud.mesh);
    this.dom.remove();
    this.hudDom.remove();
    this.menuButton.remove();
    this.arrow.remove();
    this.handsDom.remove();
    this.choreDom.remove();
    this.puzzleRoot.remove();
    this.toast.dispose();
    this.dom.removeEventListener('click', this.domClick);
    document.body.classList.remove('orbital-on');
    this.optionsRoot.remove();
    this.compass?.dispose();
    this.compass = null;
    for (const target of this.targets) {
      this.host.ctx.pointer.remove(target);
      this.host.unusable?.(target);
    }
    for (const target of this.usableTargets) this.host.unusable?.(target);
    this.effects.dispose();
    this.audio.dispose();
    this.hearingAudio.dispose();
    this.stopGraphics();
    if (this.player) {
      this.host.ctx.wear(null);
      this.host.ctx.breathe?.(null);
      this.host.ctx.avatar.turnSlack = THREE.MathUtils.degToRad(38);
      this.host.ctx.dress?.(null);
      this.host.ctx.avatar.traverse((o) => o.layers.set(LAYER_SELF_ONLY));
      this.host.ctx.rig.frozen = false;
    }
    this.visor.removeFromParent();
    this.suit.removeFromParent();
    disposeObject(this.visor);
    disposeObject(this.suit);
    this.monsterProbe.removeFromParent();
    disposeObject(this.monsterProbe);
    this.blindPlane.removeFromParent();
    disposeObject(this.blindPlane);
    disposeObject(this.root);
    this.root.removeFromParent();
  }
}

function lootLabel(spec: HouseSpec, id: string): string {
  return (
    spec.tasks.find((t) => t.id === id)?.label ??
    {
      radar: 'Bewegungsradar',
      xray: 'Röntgenscanner',
      medkit: 'Medkit',
      'test-kit': 'Alle Werkzeuge + Medkit',
    }[id] ??
    id
  );
}
function disposeObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>(),
    materials = new Set<THREE.Material>(),
    textures = new Set<THREE.Texture>();
  // **An einem Modell aus dem Regal hört das Aufräumen auf**
  // (`userData.sharedAssets`, `core/kaykitModel.copyOf`): Seine Geometrie und
  // Textur gehören der Vorlage im Speicher und allen anderen Kopien.
  const visit = (object: THREE.Object3D): void => {
    if (object.userData.sharedAssets) return;
    for (const child of object.children) visit(child);
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : []) {
      materials.add(material);
      const map = (material as THREE.MeshBasicMaterial).map;
      if (map) textures.add(map);
    }
  };
  visit(root);
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  textures.forEach((t) => t.dispose());
}

/**
 * **Die Lüftungsschlitze des Schrankgeists**: sechs dunkle Stäbe in
 * Augenhöhe, innen an der Tür, mit Luft dazwischen. Sie sind das Einzige am
 * Schrank, das von innen undurchsichtig bleibt — genau das, was man durch
 * einen Spind sieht: Streifen von Licht.
 */
function buildLockerSlits(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'locker-slits';
  const material = new THREE.MeshBasicMaterial({ color: 0x0a0d12 });
  const width = LOCKER_SIZE.width - 0.3;
  const z = LOCKER_SIZE.depth / 2 - 0.03;
  for (let i = 0; i < 6; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.035, 0.01), material);
    bar.position.set(0, 1.42 + i * 0.075, z);
    group.add(bar);
  }
  group.visible = false;
  return group;
}

/** Ein Knopf der Tafel des Technikers: sein Text, und die Absicht als `data-action` (`onPanelClick`). */
/** Die Symbole des Kabelrätsels — dieselben wie auf dem Schirm der Konsole. */
const WIRE_SYMBOLS = ['▲', '●', '■', '◆'] as const;
/** Wie weit sich die Lampe von oben zum Boden neigt (rad): knapp 30°, der Kegel liegt dann 2–5 m vor den Füßen. */
const TORCH_TILT_TOP = -0.5;
/** Wo der rechte und der linke Streifen vor der Kamera hängen, wenn keine Hand sie hält. */
const TORCH_AT = { x: 0.24, y: -0.24, z: -0.4 };
const SCANNER_AT = { x: -0.3, y: -0.26, z: -0.52 };
/** So viel größer liegt ein Schirm in der Hand vor dem Auge — die Hand ist dort halb so groß. */
const SCANNER_IN_HAND = 1.6;
const _handTurn = new THREE.Quaternion();
const _viewTurn = new THREE.Quaternion();
const _screenAt = new THREE.Vector3();
/** Wie lange die Endkarte zählt, bevor es von selbst in die Einsatzzentrale geht (s). */
const END_SECONDS = 5;
/** Wie nah die Kamera von oben an den Toten heranfährt — ein Anteil des Abstands davor. */
const DEATH_ZOOM = 0.6;
/** Wie weit der Zielpfeil von oben neben der Figur steht, in CSS-Punkten. */
const ARROW_RING = 64;
const _arrowGoal = new THREE.Vector3();

function actionKey(text: string, action: string): HTMLButtonElement {
  return uiKey('', { text, data: { action } });
}

/** Das Türblatt der Station aus dem Regal: `Door_A` in Grau, so hoch wie der Bogen. */
const DOOR_LEAF = 'prototype-bits/Door_A_Metal.glb';
/** Wie weit ein Blatt aufschwingt — knapp eine Vierteldrehung. */
/**
 * Wie schnell ein Blatt auf- und zugleitet, als Anteil je Sekunde: 4 heißt
 * eine Viertelsekunde. Es waren 2,5 — gemeldet: _„In vr merkte ich, dass die
 * Türen für meinen Geschmack immer noch zu spät aufgehen."_
 */
const DOOR_SPEED = 4;
/** Wie weit ein Türhebel vor der Wandmitte hängt: die halbe Dicke der Wand aus dem Regal. */
const DOOR_LEVER_WALL = 0.14;
/** Wie hoch die Mitte eines Türhebels hängt: auf der Zarge über der Tür, unter dem Wegweiser (`signMesh.SIGN_BOTTOM`). */
const DOOR_LEVER_Y = PLAN_DOOR_H + 0.16;
