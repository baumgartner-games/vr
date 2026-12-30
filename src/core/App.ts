import {
  activeRenderer,
  chosenRenderer,
  createRenderer,
  drawStats,
  syncXrLayers,
  usingWebGPU,
} from './appRenderer';
import { RENDERER_LABELS, RENDERER_SUBS } from './rendererKind';
import { EdgeTint } from './edgeTint';
import { isAppleHandheld } from './install';
import * as THREE from 'three';
import { infoViewsMenu } from '../ui/infoViewMenu';
import { PlayerRig } from './PlayerRig';
import { XRInput } from './XRInput';
import { Pointer } from './Pointer';
import { FlatControls, type TouchPads } from './FlatControls';
import { HandVisuals } from './HandVisuals';
import { PlayerAvatar } from './PlayerAvatar';
import { SelfHelmet } from './selfHelmet';
import { FACE_KINDS, FACE_LABELS, FACE_SUBS, isImmersiveHat } from './figureParts';
import { FreeLocomotion } from './Locomotion';
import { GameMenu } from '../ui/GameMenu';
import { MenuNav } from '../ui/menuNav';
import { catalogRecall } from '../ui/menuRecall';
import { WORLD_BADGES, findMenuEntry, folderWorlds, groupMenu, worldKind } from '../ui/menuGroups';
import { PageMenu } from '../ui/PageMenu';
import { padNav } from '../ui/padNav';
import { ControlHints, hintsOn, setHintsOn } from '../ui/ControlHints';
import { WorldLoader } from '../ui/WorldLoader';
import { deviceSyncMenu } from './deviceSync';
import { WorldWelcome, setWelcomeOn, welcomeOn } from '../ui/WorldWelcome';
import { XRGuide } from '../ui/XRGuide';
import { introKeys } from './worldIntro';
import { hintDevice } from './controlHints';
import { LOADER_CAP_MS } from './loadProgress';
import { HAND_LABEL, ToolButton, toolEntries } from '../ui/ToolButton';
import {
  OUTFIT_DETAIL,
  OUTFIT_PAGE,
  OutfitDraft,
  isOutfitPage,
  outfitEntry,
} from '../ui/outfitMenu';
import { outfitClips, outfitModel } from '../ui/outfitModels';
import { PlayerCard } from '../ui/PlayerCard';
import { tabbedMenu } from '../ui/menuTabs';
import { XRPlayerCard } from '../ui/XRPlayerCard';
import { HoldMenu, type HoldSubject } from '../ui/HoldMenu';
import { TopDownCamera } from './TopDownCamera';
import { TOP_DOWN_TILT, TOP_DOWN_TILT_MAX, TOP_DOWN_TILT_MIN, topDownFit } from './topDownPose';
import { isCrane, screenTopDown } from './crane';
import { gameMode, onGameMode } from './gameMode';
import { BUILD_SCALE, buildFlight, onBuildFlight, setBuildFlight } from './buildFlight';
import {
  SCREEN_VIEW_LABELS,
  SCREEN_VIEW_SUBS,
  saveScreenView,
  screenView,
  type ScreenView,
} from './screenView';
import { NetSession } from '../net/NetSession';
import { CHAT_LIMIT, ChatLog, type ChatEntry } from '../net/chat';
import { RemoteAvatars } from '../net/RemoteAvatars';
import { Voice } from '../net/Voice';
import { BroadcastChannelTransport } from '../net/BroadcastChannelTransport';
import { TrysteroTransport, type TrysteroOptions } from '../net/TrysteroTransport';
import { SpectatorCamera, type SpectatorMode } from '../net/SpectatorCamera';
import { pickWatched } from '../net/watch';
import {
  normalizeRoomCode,
  randomRoomCode,
  rememberName,
  rememberRoom,
  rememberedName,
  rememberedRoom,
} from '../net/room';
import { KeyPanel, type KeyPanelRequest } from '../ui/KeyPanel';
import { AssetGate } from './assetGate';
import { detectFlatRole } from './device';
import { firstGamepad, readGamepad, type GamepadLike } from './gamepad';
import { PAD_BUTTONS, padButtonLabel, padKind, padSlotLabel, padSnapshot } from './gamepadReport';
import {
  ACTION_LABELS,
  KEY_ACTIONS,
  PAD_ACTIONS,
  assignSlot,
  bindKey,
  bindPad,
  deviceKey,
  indexOf,
  isDefaultConfig,
  keyLabel,
  keysFor,
  layoutSize,
  padSlotsFor,
  resetBindings,
  resetDevice,
  type InputConfig,
  type PadAction,
} from './inputMap';
import { clearInputConfig, inputConfig, saveInputConfig } from './inputStore';
import type { InputPress } from './FlatControls';
import { GraphicsQuality } from './GraphicsQuality';
import { QUEST_FRUSTUM, eyeBox, saveVrView, vrViewOn } from './vrView';
import { PovCalibrator } from './PovCalibrator';
import { FrameStats } from './FrameStats';
import { GpuTimer } from './gpuTimer';
import { XrStatsBadge } from './xrStatsBadge';
import { PositionHud } from './positionHud';
import { appearance, appearanceSummary, onAppearanceChange, saveAppearance } from './appearance';
import { HEADGEAR_LABELS, HEADGEAR_SUBS, nextHeadgear, type HeadgearKind } from './headgear';
import { FIGURE_PRESETS, figureLabel } from './avatarFigures';
import {
  SHADOW_MODE_LABELS,
  SHADOW_MODE_SUBS,
  SCREEN_PADS_LABELS,
  VISOR_BREATH_LABELS,
  VISOR_BREATH_SUBS,
  VISOR_BREATH_STYLE_LABELS,
  VISOR_BREATH_STYLE_SUBS,
  nextVisorBreath,
  nextVisorBreathStyle,
  SCREEN_PADS_SUBS,
  SQUISH_SCALE_LABELS,
  SQUISH_SCALE_SUBS,
  SQUISH_SPEED_LABELS,
  SQUISH_SPEED_SUBS,
  IDLE_SQUISH_SCALE_SUBS,
  IDLE_SQUISH_SPEED_SUBS,
  XR_SCALE_LABELS,
  XR_SCALE_SUBS,
  XR_RATE_LABELS,
  XR_RATE_SUBS,
  animationSummary,
  clearGraphics,
  graphics,
  graphicsSummary,
  nextShadowMode,
  nextWallOcclusion,
  WALL_OCCLUSION_LABELS,
  WALL_OCCLUSION_SUBS,
  nextScreenPads,
  nextSquishScale,
  nextSquishSpeed,
  nextXrScale,
  nextXrRate,
  onGraphicsChange,
  saveGraphics,
} from './graphicsSettings';
import { LevelBlur, levelBlurPlan } from './levelBlur';
import { DAY_MODE_LABELS, dayClock } from './dayClock';
import { BASE_EXPOSURE, WeatherXr } from './weatherXr';
import { ViewLights } from './viewLights';
import {
  SPOOKY_TOWN,
  WEATHER_FILTER_LABELS,
  WEATHER_FILTER_SUBS,
  WEATHER_FOG_LABELS,
  WEATHER_FOG_SUBS,
  WEATHER_TIME_LABELS,
  WEATHER_TIME_SUBS,
  DEFAULT_WEATHER,
  FOG_RANGE_DEFAULT,
  FOG_RANGE_MAX,
  FOG_RANGE_MIN,
  FOG_RANGE_STEP,
  clampFogRange,
  STREET_LIGHT_LABELS,
  STREET_LIGHT_SUBS,
  nextStreetLightMode,
  nextWeatherFilter,
  nextWeatherFog,
  nextWeatherTime,
  weatherActive,
  weatherLook,
  weatherSummary,
} from './weather';
import { applyAudioSettings } from './Audio';
import { audioSettings, audioSummary, saveAudioSettings } from './audioSettings';
import {
  fullscreenActive,
  fullscreenSupported,
  onFullscreenChange,
  toggleFullscreen,
} from './fullscreen';
import type { FrameSample } from './FrameStats';
import {
  DEFAULT_EYES,
  EYE_RANGE,
  KITCHEN_EYE_RANGE,
  eyeHeights,
  kitchenEyeScale,
  onPostureChange,
  saveEyeHeights,
  savePlayerPosture,
  seatedLift,
} from './posture';
import { DEFAULT_WORLD, WORLDS, WORLD_FOLDERS, findWorld } from '../worlds';
import { applyGearConfig, parseGearCode } from '../worlds/portal/tools/gearConfig';
import { MirrorRenderer } from '../worlds/shared/Mirror';
import { allowMultiDraw, multiDrawAllowed } from '../worlds/shared/modelBatch';
import { setImmersive } from './systemKeyboard';
import { PlayerGuides } from './playerGuides';
import type { PlayerRole, ToolChoice, World, WorldContext, WorldDefinition } from './types';
import type { MenuEntry } from '../ui/menu';
import { cssColor } from '../ui/PageMenu';
import type { Peer } from '../net/NetSession';
import type { TurnServerConfig } from '@trystero-p2p/core';

export interface AppHooks {
  onWorldChanged?(id: string, title: string): void;
  onSessionChanged?(presenting: boolean): void;
  /**
   * Das Menü als Seite ging auf oder zu (`ui/PageMenu.ts`) — der Knopf oben
   * links auf der Seite sagt es mit `aria-expanded` nach.
   */
  onMenuChanged?(open: boolean): void;
  onNotify?(message: string): void;
  /**
   * Eine Welt möchte den Bordstock der Seite loswerden oder wiederhaben
   * (`WorldContext.touchStick`). Was daraus folgt, entscheidet die Seite:
   * `true` heißt „entscheide wieder selbst", nicht „zeig ihn".
   */
  onTouchStick?(on: boolean): void;
  /** Connection state or the peer list changed — repaint the network panel. */
  onNetChanged?(): void;
  /**
   * Eine Welt ließ sich nicht laden. Was daraus folgt, entscheidet die Seite
   * und nicht die App: Der häufigste Grund ist ein Deploy, der die Chunks
   * unter der laufenden Seite ausgetauscht hat (`core/staleBuild.ts`), und die
   * einzige Antwort darauf ist die Adresszeile.
   */
  onWorldFailed?(id: string, error: unknown): void;
}

export interface ConnectOptions extends TrysteroOptions {
  /** Human readable room code; normalised before it reaches the relays. */
  room: string;
  /** Shown to the other players. */
  name?: string;
  /** Same-browser tabs instead of real peer-to-peer. Handy while developing. */
  local?: boolean;
}

/**
 * **Die Id des ersten Reiters im Inventar** — die Seite mit den Werkzeugen und
 * der Figur. Darf mit keiner Id des großen Menüs zusammenfallen
 * (`ui/menuGroups.MENU_GROUPS`).
 */
const INVENTORY_TAB = 'inventar';
/** Nah- und Fernebene der eigenen Augen, in Metern des Gestells (`syncFlight`). */
const CAMERA_NEAR = 0.05;
const CAMERA_FAR = 700;

const _head = new THREE.Matrix4();
const _headLocal = new THREE.Matrix4();
const _headPos = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _keyPosition = new THREE.Vector3();
const _keyRotation = new THREE.Quaternion();
const _keyOffset = new THREE.Vector3();

/**
 * Eine Sitzung, `immersive-ar` zuerst.
 *
 * Der Rückfall ist kein Notnagel, sondern der Normalfall auf allem, was keine
 * Kamera nach außen hat: `requestSession` wirft dort, und die VR-Sitzung
 * danach ist genau die, die es vorher schon gab.
 */
async function requestSession(xr: XRSystem, options: XRSessionInit): Promise<XRSession> {
  try {
    if (await xr.isSessionSupported('immersive-ar')) {
      return await xr.requestSession('immersive-ar', options);
    }
  } catch {
    // Unterstützt gemeldet, trotzdem abgelehnt — dann eben nicht.
  }
  return xr.requestSession('immersive-vr', options);
}

/** Die Seite hinter _VR-POV kalibrieren_ (`App.povMenu`). */
const POV_PAGE = 'gfx:pov-page';

export class App {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly rig: PlayerRig;
  readonly input: XRInput;
  readonly pointer: Pointer;
  readonly gameMenu: GameMenu;
  /**
   * **Das Menü als Seite** aus DOM, für alles ohne Brille — hinter dem Knopf
   * oben links, hinter `M`, ☰, `Tab`, `Y` und dem Werkzeugknopf. Welches
   * Gesicht gerade gilt (Seite oder Bildschirm in der Brille), entscheidet `GameMenu`.
   *
   * Es hat **Reiter** wie in _Die Sims_ (`ui/menuTabs.ts`): **Inventar** (die
   * Werkzeuge als Kacheln, rechts die eigene Figur mit _Aussehen anpassen_,
   * wie in Minecraft), Katalog, Welten, Bauen, Zusammen, Einstellungen — und
   * ist immer Vollbild. Das alte Menü mit acht Bereichen gibt es nicht mehr.
   */
  readonly pageMenu: PageMenu;
  /** Die Figur neben dem Inventar in der Brille. */
  private readonly xrCard: XRPlayerCard;
  /** Die Figur im Inventar (`ui/PlayerCard.ts`). */
  private readonly playerCard: PlayerCard | null;
  /** Die Wurzel mit Bereichen (`groupMenu`) — woraus die Reiter und das Werkzeugregal kommen. */
  private menuRoot: MenuEntry[] = [];
  /** Die Tastenhilfe unten im Bild — `null` ohne DOM (Tests). */
  private readonly hints: ControlHints | null =
    typeof document === 'undefined' ? null : new ControlHints();
  /**
   * **Der Ladebildschirm beim Weltwechsel** (`ui/WorldLoader.ts`) und die
   * **Willkommens-Karte** beim ersten Betreten (`ui/WorldWelcome.ts`) —
   * beide nur am Schirm, beide `null` ohne DOM (Tests).
   */
  private readonly loader: WorldLoader | null =
    typeof document === 'undefined' ? null : new WorldLoader();
  private readonly welcome: WorldWelcome | null =
    typeof document === 'undefined' ? null : new WorldWelcome();
  /**
   * **Dasselbe in der Brille** (`ui/XRGuide.ts`): Abblenden mit Ladetafel beim
   * Weltwechsel, die Willkommens-Tafel im Raum und die Beschriftung am
   * Controller.
   */
  private readonly xrGuide: XRGuide | null;
  /**
   * **Die Brille am Schirm nachstellen** — nur für die Bild-Schleife: Die
   * Tafeln der Brille (`xrGuide`) stehen dann in der Ansicht aus den Augen,
   * und Ladebildschirm, Willkommens-Karte und Tastenhilfe am Schirm schweigen,
   * wie sie es mit Brille täten. Aus der Konsole: `bgvr.xrPreview = true`.
   */
  xrPreview = false;
  /**
   * **VR-Ansicht** — _Aus den Augen_, gezeigt wie ein Auge der Quest 3
   * (`core/vrView.ts`, `applyVrView`): Sichtfeld und Seitenverhältnis eines
   * Auges, das Menü als Bildschirm davor, die Tafeln der Brille. Gesteuert
   * wird wie aus den Augen. Gemerkt im Browser.
   */
  private vrView = vrViewOn();
  /** **VR-POV kalibrieren** (`core/PovCalibrator.ts`, _Grafik_). */
  private readonly povCalibrator = new PovCalibrator();
  /** Ob unter _VR-POV kalibrieren_ der Code schon gezeigt wird. */
  private povShowCode = false;
  /** Das Sichtfeld aus den Augen ohne VR-Ansicht. */
  private readonly screenFov: number;
  /** Die Startseite — solange sie steht, schweigt die Tastenhilfe. */
  private readonly landingEl: HTMLElement | null =
    typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('#landing');
  /** Die Anmeldungen beim Fahrer der Menüs am Pad — abgemeldet in `dispose`. */
  private padScopes: Array<() => void> = [];
  /**
   * **Das Aussehen im Entwurf** — die Seite _Aussehen_ unter dem Reiter
   * _Inventar_ (`ui/outfitMenu.ts`). Sie gehört `App` und keiner Welt, genau
   * wie das Aussehen selbst (`core/appearance.ts`): Wer sich in der Testwelt
   * umzieht, läuft im Hub ebenso herum. Eine Welt macht sie über den
   * Weltkontext auf (`WorldContext.openOutfit`) und weiß sonst nichts von
   * ihr.
   */
  private readonly outfit = new OutfitDraft();
  /**
   * **_Halten einstellen_** (`ui/HoldMenu.ts`) — aufgeschlagen von der
   * Detailseite eines Möbels (`WorldContext.openHoldEditor`). Solange sie offen
   * ist, ist das Menü zu, und beim Schließen geht es an derselben Stelle wieder
   * auf.
   */
  readonly holdMenu: HoldMenu;
  /** Ob das Menü beim Schließen von _Halten einstellen_ wieder aufgehen soll. */
  private holdReopens = false;
  /** Der runde Knopf unten rechts (`index.html`, `#hud-tool`). */
  private readonly toolButton: ToolButton | null;
  /**
   * Welches Werkzeug der Knopf gerade zeigt — `undefined`, solange er gar
   * nichts zeigt. Ohne diesen Merker zeichnete er sich jedes Bild neu.
   */
  private toolShown: string | null | undefined = undefined;
  /**
   * **Die Ansicht _Von oben_** (`core/TopDownCamera.ts`) — dieselbe Szene, nur
   * aus einer festen Kamera schräg darüber. Wann sie das Bild ist, sagt
   * `topDown`.
   */
  private readonly topDownCamera: TopDownCamera;
  /**
   * **Die Augenhöhe in der Brille, für jede Welt** (`posture.kitchenEyeScale`)
   * — einmal gerechnet und danach nur, wenn jemand sie verstellt: Sie liest
   * den `localStorage`, und das je Bild wäre ein Dateizugriff für eine Zahl.
   */
  private xrEyeScale = kitchenEyeScale();
  private readonly offEyes = onPostureChange(() => {
    this.xrEyeScale = kitchenEyeScale();
  });
  readonly net = new NetSession();
  readonly spectator: SpectatorCamera;

  private readonly handVisuals: HandVisuals;
  private readonly avatar: PlayerAvatar;
  /** Der Helm um den eigenen Kopf in der Brille (`core/selfHelmet.ts`). */
  private readonly selfHelmet = new SelfHelmet();
  /** Der Hut, den die eigene Figur gerade trägt — auch ein geliehener. */
  private lookHat: HeadgearKind = 'none';
  /**
   * Was eine Welt dem Spieler gerade aufgesetzt hat (`WorldContext.wear`), oder
   * `null` — dann gilt die Einstellung (`core/appearance.ts`).
   */
  private worn: HeadgearKind | null = null;
  /** Die Figur, die eine Welt dem Spieler gerade geliehen hat (`WorldContext.dress`). */
  private dressed: string | null = null;
  /** Ob das Gerät eine VR-Sitzung anbietet (`setXrReady`). */
  private xrReady = false;
  /** 2D oder 3D am Bildschirm (`core/screenView.ts`). */
  private view: ScreenView = '3d';
  readonly avatars: RemoteAvatars;
  /** Die Stimmen der anderen, räumlich am Kopf ihres Sprechers (`net/Voice.ts`). */
  readonly voice: Voice;
  private readonly flat: FlatControls;
  private readonly hooks: AppHooks;
  /**
   * Die Spiegelbilder — bei der App und nicht bei einer Welt.
   *
   * Ein Spiegel ist ein Ding wie jedes andere: Er kommt als Handspiegel aus
   * dem Werkzeugregal oder als Standspiegel aus dem Beutel, und beide reisen
   * mit ihrem Träger durch jede Welt. Er sucht sich seine Flächen deshalb
   * selbst in der Szene (`worlds/shared/Mirror.ts`) — eine Welt, die von
   * Spiegeln wüsste, wäre eine Welt, in der man einen vergessen kann.
   */
  private readonly mirrors: MirrorRenderer;
  /**
   * **Von oben die Etagen darunter unscharf** (`core/levelBlur.ts`) — das
   * Häkchen unter _Grafik_, gemerkt, damit das Bild nicht je Frame den
   * Speicher liest.
   */
  private readonly levelBlur: LevelBlur;
  /** Die Statusleiste von iPhone und iPad in der Farbe der Welt (`core/edgeTint.ts`). */
  private readonly edgeTint: EdgeTint;
  /** Nebel und Nacht in der Brille, wo der Durchgang fehlt (`core/weatherXr.ts`). */
  private readonly weatherXr = new WeatherXr();
  /** Lichter im Maßstab des Gestells, im Weltbau der Brille (`core/viewLights.ts`). */
  private readonly viewLights = new ViewLights();
  private levelBlurOn = graphics().levelBlur;
  private levelBlurAboveOn = graphics().levelBlurAbove;
  private readonly stopLevelBlur: () => void;
  /**
   * Wie schön es aussieht — bei der App, weil ein Schatten keine Eigenschaft
   * einer Welt ist (`core/GraphicsQuality.ts`).
   */
  private readonly quality: GraphicsQuality;
  private readonly frameStats: FrameStats;
  /** Die Zeit der Grafikkarte je Bild (`gpuTimer.ts`) — nur, solange die Bildrate gezeigt wird. */
  private readonly gpuTimer: GpuTimer;
  /** Die letzte Messung der Grafikkarte in ms, `null`: keine. */
  private gpuMs: number | null = null;
  /** Die Bildrate in der Brille beim Spielen (`xrStatsBadge.ts`). */
  private readonly xrBadge = new XrStatsBadge();
  /** Wo man steht, als Zahl (`core/positionHud.ts`, _Grafik → Position zeigen_). */
  private readonly positionHud: PositionHud;
  /** Quest-3-Blickfeld und Mensch als Boxen (`core/playerGuides.ts`). */
  private readonly playerGuides = new PlayerGuides();

  private world: World | null = null;
  private worldMenu: MenuEntry[] = [];
  private worldId = '';
  private baseChildren = new Set<THREE.Object3D>();
  /**
   * Die Tastatur für alles, was in der Brille getippt wird — hier und nicht in
   * einer Welt, weil der Raum-Code zur Verbindung gehört und die überlebt jeden
   * Weltwechsel.
   */
  private readonly keys: KeyPanel;

  /**
   * Der Chat-Verlauf — bei der App und nicht bei einer Welt.
   *
   * Er überlebt jeden Weltwechsel und jedes Verbinden: wer aus der Brille einen
   * Konfig-Code herüberschickt, will ihn am PC auch dann noch lesen, wenn der
   * inzwischen in einer anderen Welt steht.
   */
  readonly chat = new ChatLog(CHAT_LIMIT, true);
  private loading: string | null = null;
  /** Welche Ladung gerade die gültige ist — siehe `goTo`. */
  private loadToken = 0;
  /**
   * **Was noch im Netz steht**, nachdem `goTo` zurückgekommen ist
   * (`core/assetGate.ts`). Er hängt sich an den Lade-Manager von three.js, und
   * zwar **hier im Feld** und nicht später: Er muss die erste Welle
   * mitbekommen, sonst hielte er eine laufende Ladung für Stille.
   */
  private readonly assets = new AssetGate(THREE.DefaultLoadingManager);
  private elapsed = 0;
  private lastTime = 0;
  private role: PlayerRole;
  /** Something changed a menu label or row; the tree is rebuilt next frame. */
  private menuDirty = false;
  /** Die Bildraten-Zeile des Grafik-Menüs — nachgeschrieben, solange das Menü offen ist. */
  private fpsEntry: MenuEntry | null = null;
  /** Dem Vollbild wieder zuhören aufhören — die Zeile darüber hängt daran (`fullscreenRow`). */
  private stopFullscreenWatch: (() => void) | null = null;
  /** Meldet das Zuhören am Spielmodus wieder ab (`core/crane.ts`). */
  private readonly stopGameModeWatch: () => void;
  /** Abmelden vom Weltbau (`core/buildFlight.ts`). */
  private readonly stopBuildFlightWatch: () => void;
  /** Dasselbe für die Zeile, die zeigt, was gerade am Pad anliegt (`inputsMenu`). */
  private liveInput: MenuEntry | null = null;
  /** Welche Zeile des Eingaben-Menüs gerade auf einen Druck wartet, wenn eine. */
  private learning: string | null = null;
  /** Und wie man dieses Warten wieder abstellt. */
  private stopLearning: (() => void) | null = null;
  private spectating = false;
  /**
   * In welcher Welt der Beobachtete zuletzt stand — `''`, solange niemandem
   * zugesehen wird. Der Merker, an dem `followWatched` einen **Wechsel**
   * erkennt statt bloß einen Unterschied.
   */
  private watchedWorld = '';

  constructor(
    canvas: HTMLCanvasElement,
    pads: TouchPads | HTMLElement | null,
    hooks: AppHooks = {},
  ) {
    this.hooks = hooks;
    this.role = detectFlatRole();

    this.renderer = createRenderer(chosenRenderer(), {
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      // Durchsichtig **können** muss der Puffer, sonst liegt im
      // Passthrough-Bild einer AR-Sitzung ein schwarzes Tuch über dem Zimmer.
      // Sein soll er es nicht: `alpha: true` stellt die Löschfarbe sonst auf
      // durchsichtig, und dann scheint zwischen zwei Welten die Webseite
      // durch.
      alpha: true,
    });
    this.renderer.setClearAlpha(1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = BASE_EXPOSURE;
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local-floor');
    // Verschiedene Modelle in einem Aufruf (`modelBatch.allowMultiDraw`) — nur,
    // wenn die Grafikkarte es kann; `?batch=instanced` schaltet es zum
    // Vergleichen ab.
    allowMultiDraw(
      !usingWebGPU() &&
        this.renderer.extensions.has('WEBGL_multi_draw') &&
        new URLSearchParams(location.search).get('batch') !== 'instanced',
    );

    this.camera = new THREE.PerspectiveCamera(
      70,
      window.innerWidth / window.innerHeight,
      CAMERA_NEAR,
      CAMERA_FAR,
    );
    this.screenFov = this.camera.fov;
    this.mirrors = new MirrorRenderer(this.renderer);
    this.levelBlur = new LevelBlur(this.renderer);
    this.edgeTint = new EdgeTint(isAppleHandheld(navigator));
    this.stopLevelBlur = onGraphicsChange(() => {
      const now = graphics();
      this.levelBlurOn = now.levelBlur;
      this.levelBlurAboveOn = now.levelBlurAbove;
      if (!this.levelBlurOn && !this.levelBlurAboveOn && !weatherActive(now)) {
        this.levelBlur.release();
      }
      // Der Blickwinkel von oben hängt am selben Zuhörer — eine Zeile, kein zweiter.
      this.topDownCamera.setTilt(now.topDownTilt);
      // Und die Bildrate im Bild: Auch eine Welt darf sie schalten (Hexland).
      this.frameStats.visible = now.showFps;
    });
    this.quality = new GraphicsQuality(this.renderer, this.scene);
    this.frameStats = new FrameStats();
    this.gpuTimer = new GpuTimer(this.renderer);
    this.camera.add(this.xrBadge.mesh);
    // Das Feld oben rechts hängt am Häkchen im Grafik-Menü — und F3 schaltet
    // dasselbe Häkchen, damit beide dasselbe sagen.
    this.frameStats.visible = graphics().showFps;
    this.positionHud = new PositionHud();
    this.positionHud.visible = graphics().showPosition;
    this.frameStats.onToggle = (on) => {
      saveGraphics({ showFps: on });
      this.menuDirty = true;
    };
    // One reset per complete frame, so diagnostics include mirrors and portals.
    this.renderer.info.autoReset = false;
    // **Die Szene selbst steht still.** Mit `matrixAutoUpdate` setzt three in
    // `scene.updateMatrixWorld()` vor jedem Bild `matrixWorldNeedsUpdate` an
    // der Wurzel, und das heißt `force` für den ganzen Baum: Jede Weltmatrix
    // wird neu multipliziert, auch unter `holdStill` und in jedem Stück im
    // Bündel (`modelBatch.skipFrozen` steigt bei `force` doch hinab). Gemessen
    // in der Brille (Quest 3, Haunting vor dem ersten Schrank) waren das rund
    // 2 500 Knoten je Bild. Was sich bewegt, trägt sein eigenes
    // `matrixAutoUpdate` und rechnet sich und alles darunter weiter selbst.
    this.scene.matrixAutoUpdate = false;
    this.rig = new PlayerRig(this.renderer, this.camera);
    this.scene.add(this.rig);

    this.input = new XRInput(this.renderer, this.rig);
    this.pointer = new Pointer(this.rig, canvas);
    this.xrGuide = typeof document === 'undefined' ? null : new XRGuide(this.camera, this.input);
    if (this.xrGuide) {
      this.rig.add(this.xrGuide);
      this.pointer.add(this.xrGuide.asPointerTarget());
    }
    this.topDownCamera = new TopDownCamera(canvas);
    // Wie steil sie schaut, steht unter _Grafik → Blickwinkel von oben_.
    this.topDownCamera.setTilt(graphics().topDownTilt);
    // Die Kamera von oben kennt zwei Dinge, die die Eingabe braucht: wo die
    // Figur auf dem Schirm steht (dahin zielt die Maus) und den Zoom auf den
    // Bumpern. Deshalb steht sie eine Zeile früher als die Steuerung.
    this.flat = new FlatControls(this.rig, canvas, pads, this.topDownCamera);

    this.handVisuals = new HandVisuals(this.input);
    this.rig.add(this.handVisuals);
    this.handVisuals.showControllers = graphics().showControllers;

    this.avatar = new PlayerAvatar();
    this.rig.add(this.avatar);

    // **Die Figur neben dem Inventar** — am Schirm eine Spalte mit eigener
    // kleiner Szene (`ui/PlayerCard.ts`), in der Brille ein kleines Modell
    // rechts neben dem Bildschirm (`ui/XRPlayerCard.ts`).
    this.playerCard =
      typeof document === 'undefined'
        ? null
        : new PlayerCard({
            page: INVENTORY_TAB,
            name: () => this.net.name,
            look: () => this.outfit.current,
            edits: isOutfitPage,
            dirty: () => this.outfit.dirty,
            onCustomize: () => this.openOutfit(),
            onDetail: () => this.openOutfit(OUTFIT_DETAIL),
            onSave: (name) => {
              this.outfit.save();
              // Der Name nur, wenn er sich geändert hat — `setPlayerName`
              // sagt ihn allen im Raum neu an.
              if (name && name !== this.net.name) this.setPlayerName(name);
              this.notify('Aussehen gespeichert');
            },
            onReset: () => this.outfit.reset(),
            onLeave: () => this.outfit.discard(),
          });
    // Jede Wahl unter _Aussehen_: die Figur daneben neu anziehen und den Baum
    // neu bauen, damit die gewählte Kachel markiert ist.
    this.outfit.onChange(() => {
      this.menuDirty = true;
      this.playerCard?.refresh();
      this.xrCard.refresh();
    });
    // **In der Brille dieselbe Figur unter _Aussehen_** — mit dem Entwurf,
    // Speichern und Zurücksetzen wie am Schirm (`ui/XRPlayerCard.ts`).
    this.xrCard = new XRPlayerCard({
      name: () => this.net.name,
      look: () => this.outfit.current,
      edits: isOutfitPage,
      dirty: () => this.outfit.dirty,
      onCustomize: () => this.openOutfit(),
      onSave: () => {
        this.outfit.save();
        this.notify('Aussehen gespeichert');
      },
      onReset: () => this.outfit.reset(),
      onLeave: () => this.outfit.discard(),
    });
    // **Ein Menü, mit Reitern, in der Brille wie am Schirm** — in der Brille
    // ein Bildschirm zwei Meter vor einem (`ui/XRMenu.ts`), gewünscht:
    // „Das menü kann dann genauso gerendert werden wie im web: Tab leisten
    // oben, oben rechts der close button."
    this.gameMenu = new GameMenu(this.pointer, {
      title: 'Menü',
      footer: 'Zielen + Trigger/A · B/Y zurück',
      tabs: true,
      aside: {
        pages: (page) => page === INVENTORY_TAB || isOutfitPage(page),
        card: this.xrCard,
      },
      // Der Weg durchs Menü merkt sich den **Katalog** über das Neuladen
      // hinaus (`ui/menuRecall.ts`) — alles andere fängt nach einem Neustart
      // wieder oben an.
      nav: new MenuNav(catalogRecall()),
    });
    this.rig.add(this.gameMenu);
    this.gameMenu.xr.useLayer(this.renderer, this.camera);
    this.pageMenu = new PageMenu({
      title: 'Menü',
      tabs: true,
      nav: this.gameMenu.nav,
      ...(this.playerCard ? { aside: this.playerCard } : {}),
      onToggle: (open) => {
        this.toolButton?.setOpen(open);
        this.hooks.onMenuChanged?.(open);
      },
    });
    this.gameMenu.attachPage(this.pageMenu);
    // Die Stücke in den Kacheln unter _Aussehen_ — in jeder Welt, auch in
    // einer, die selbst keine Modelle für das Menü hat.
    this.gameMenu.setExtraModels(
      (id) => outfitModel(id),
      (id, height) => outfitClips(id, height),
    );
    this.holdMenu = new HoldMenu({
      onToggle: (open) => {
        if (open || !this.holdReopens) return;
        this.holdReopens = false;
        this.pageMenu.toggle(true);
      },
    });
    const toolEl =
      typeof document === 'undefined'
        ? null
        : document.querySelector<HTMLButtonElement>('#hud-tool');
    this.toolButton = toolEl ? new ToolButton(toolEl, () => this.toggleToolMenu()) : null;
    this.toolButton?.show(false);
    // `Tab` und `Y` am Pad machen dieselbe Liste auf — abgehört wird beides an
    // der einen Stelle, an der Eingabe zusammenläuft (`FlatControls`).
    this.flat.onTools = () => this.toggleToolMenu();
    // **Das einheitliche Schema** (`docs/agents/steuerung.md`): `M` ist das
    // Menü, `V` und ⊟ die Ansicht — und solange ein Menü offen ist, gehören
    // Stock und Knöpfe ihm (`ui/padNav.ts`) und nicht den Beinen.
    this.flat.onMenu = () => this.toggleMenu();
    this.flat.onView = () => this.toggleScreenView();
    // Steuerkreuz ↑/↓: die Werkzeugleiste der Welt, wenn sie eine hat.
    this.flat.onToolStep = (step) => this.world?.toolStep?.(step) ?? false;
    // **Und die Menüs am Pad** (`ui/padNav.ts`): Fokus, `A`, `B`, ☰ — das
    // Menü über allem, die Werkzeugliste darunter.
    this.padScopes = [
      padNav.addScope({
        priority: 30,
        active: () => this.pageMenu.isOpen,
        root: () => this.pageMenu.sheetElement,
        back: () => this.pageMenu.goBack(),
        close: () => this.pageMenu.toggle(false),
        initial: () => this.pageMenu.padStart(),
        page: () => this.pageMenu.pageId,
        // `Y` macht zu, wie es `Tab` tut — und LB/RB wechseln den Reiter.
        closeOnTools: true,
        tab: (step) => this.pageMenu.stepTab(step),
      }),
      padNav.addScope({
        priority: 25,
        active: () => this.holdMenu.isOpen,
        root: () => this.holdMenu.element,
        close: () => this.holdMenu.toggle(false),
      }),
    ];
    padNav.paused = () => this.flat.capturing;
    this.flat.blocker = () => (this.pageMenu.isOpen ? 'menu' : null);
    this.view = screenView(this.role);
    // **Der Spielmodus schaltet die Ansicht mit** (`core/crane.ts`): Wer
    // einrichtet, ist der Kran und sieht am Schirm von oben; mit _Spielen_
    // kommt die eigene Wahl zurück.
    this.stopGameModeWatch = onGameMode(() => {
      this.applyView();
      this.menuDirty = true;
    });
    // **Weltbau schaltet die Ansicht auch** (`core/buildFlight.ts`): am
    // Schirm von oben, in der Brille wächst das Gestell (`syncFlight`).
    this.stopBuildFlightWatch = onBuildFlight(() => {
      this.applyView();
      this.menuDirty = true;
    });
    this.refreshMenu();

    // Der Name gilt ab sofort und nicht erst ab dem Verbinden: er steht im
    // Chat vor jeder Zeile, und die schreibt man auch allein.
    this.net.name = rememberedName() || defaultName(this.role);

    this.avatars = new RemoteAvatars(this.net);
    this.scene.add(this.avatars);
    this.scene.add(this.playerGuides);
    this.spectator = new SpectatorCamera(this.rig, canvas, this.pointer);
    this.spectator.onChange = () => this.hooks.onNetChanged?.();
    this.voice = new Voice(this.net);
    // Wer redet, trägt einen Punkt auf dem Namensschild — in einem Raum mit
    // vier Leuten ist das sonst geraten.
    this.avatars.isSpeaking = (id) => this.voice.speaking(id);
    this.voice.onChange = () => {
      this.menuDirty = true;
      this.hooks.onNetChanged?.();
    };

    this.net.onPeerJoin((peer) => this.notify(`${peer.name} ist dabei`));
    this.net.onPeerLeave((peer) => this.notify(`${peer.name} ist weg`));
    this.net.onPeersChanged(() => {
      this.menuDirty = true;
      this.hooks.onNetChanged?.();
    });
    this.net.onStatus(() => this.hooks.onNetChanged?.());
    this.net.onChat((message, from) => {
      const entry = this.chat.add({
        from,
        name: message.name || this.net.peers.get(from)?.name,
        text: message.text,
        kind: message.kind,
        note: message.note,
      });
      // Auf dem Schild am Handgelenk steht nur, *dass* etwas kam: eine Zeile
      // Konfig-Code dort zu lesen hilft niemandem, sie gehört auf den PC.
      if (entry) this.notify(chatNotice(entry));
      this.menuDirty = true;
    });

    this.keys = new KeyPanel();
    this.scene.add(this.keys);
    this.pointer.add(this.keys.asPointerTarget());

    // **Vollbild endet auch, ohne dass jemand die Zeile gedrückt hat**: `Esc`,
    // die Systemtaste eines Fernsehers, der Knopf oben rechts. Die Zeile im
    // Grafik-Menü sagt den Stand und nicht den letzten Klick, also wird sie
    // danach neu gebaut (`fullscreenRow`).
    if (typeof document !== 'undefined') {
      this.stopFullscreenWatch = onFullscreenChange(document, () => {
        this.menuDirty = true;
      });
    }

    // Der Hut sitzt sofort und bleibt sitzen: Wer ihn im Menü wechselt, sieht
    // ihn im Spiegel und die anderen im selben Augenblick.
    onAppearanceChange(() => this.applyAppearance());
    this.applyAppearance();

    this.baseChildren = new Set(this.scene.children);

    window.addEventListener('resize', this.onResize);
    this.renderer.xr.addEventListener('sessionstart', this.onSessionStart);
    this.renderer.xr.addEventListener('sessionend', this.onSessionEnd);

    this.renderer.setAnimationLoop(this.frame);
  }

  get context(): WorldContext {
    return {
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      rig: this.rig,
      input: this.input,
      pointer: this.pointer,
      avatar: this.avatar,
      hands: this.handVisuals,
      menu: this.gameMenu,
      net: this.net,
      avatars: this.avatars,
      role: this.role,
      topDown: this.topDown,
      crane: this.avatar.crane,
      viewCamera: this.topDown ? this.topDownCamera.camera : this.camera,
      topDownView: {
        get: () => this.topDownCamera.viewState,
        set: (state) => this.topDownCamera.setViewState(state),
        twist: (radians) => this.topDownCamera.twist(radians),
        tilt: (degrees) => {
          if (degrees !== undefined) this.topDownCamera.setTilt(degrees);
          return this.topDownCamera.tilt;
        },
        maxZoom: (meters) => this.topDownCamera.setMaxZoom(meters),
        lockTilt: (locked) => {
          this.topDownCamera.tiltLocked = locked;
        },
      },
      pad: this.flat.padFrame,
      elapsed: this.elapsed,
      frame: () => this.frameStats.latest,
      goTo: (id: string) => void this.goTo(id),
      reload: () => void this.reloadWorld(),
      join: (room: string) => void this.joinRoom(room),
      touchStick: (on: boolean) => this.hooks.onTouchStick?.(on),
      notify: (message: string) => this.notify(message),
      refreshWorldMenu: () => {
        this.worldMenu = this.world?.menu?.() ?? [];
        this.menuDirty = true;
      },
      say: (text, options) => void this.say(text, options),
      wear: (kind) => this.wear(kind),
      dress: (figure) => this.dress(figure),
      breathe: (mode) => (this.selfHelmet.breath = mode),
      openOutfit: () => this.openOutfit(),
      openNetwork: () => this.openNetwork(),
      openMenu: (id, options) => this.openMenuAt(id, options),
      openHoldEditor: (subject) => this.openHoldEditor(subject),
    };
  }

  /**
   * Ob Verbindungen über einen `BroadcastChannel` laufen sollen statt über
   * WebRTC — zwei Tabs im selben Browser, zum Entwickeln (`?net=local`).
   */
  preferLocal = false;

  get currentWorldId(): string {
    return this.worldId;
  }

  /**
   * Loads a world, disposing the previous one.
   *
   * **Es ist immer nur eine Ladung gültig**, und zwar die letzte. Eine Welt
   * kommt über einen dynamischen Import, und der dauert; wer im Menü zweimal
   * hintereinander tippt, hat zwei davon unterwegs. Ohne die Marke unten
   * räumte die zweite die Welt der ersten ab, während deren `init` noch mitten
   * im Aufbauen war — heraus kam eine halbe Welt, in der nichts mehr
   * funktionierte, und der Weg dorthin war ein doppelter Tipper.
   */
  /**
   * **Die Welt, in der man steht, noch einmal laden** — für _Zurücksetzen_.
   *
   * `goTo` mit derselben Id täte nichts (schon da); also vergisst die App erst,
   * wo sie ist, und lädt dann wie beim Hineingehen. Die alte Welt wird dabei
   * wie sonst auch erst abgeräumt, wenn die neue geladen ist.
   */
  async reloadWorld(): Promise<void> {
    const id = this.worldId;
    if (!id || this.loading !== null) return;
    this.worldId = '';
    await this.goTo(id, true);
  }

  /** `again`: dieselbe Welt neu aufbauen (`reloadWorld`) — sagt der Ladebildschirm dazu. */
  async goTo(id: string, again = false): Promise<void> {
    const definition = findWorld(id) ?? findWorld(DEFAULT_WORLD)!;
    if (this.loading === definition.id) return;
    if (this.worldId === definition.id) {
      // Schon da. Ist trotzdem etwas anderes unterwegs, ist das hier ein
      // Abbruch: Die Marke hochzählen genügt, die laufende Ladung tauscht dann
      // nichts mehr aus.
      if (this.loading !== null) {
        this.loadToken++;
        this.loading = null;
      }
      return;
    }

    const token = ++this.loadToken;
    this.loading = definition.id;
    this.notify(`Lade ${definition.title} …`);
    // **Der Ladebildschirm** — nur im Spiel am Schirm: Auf der Startseite sagt
    // der Knopf, wie weit es ist, und in der Brille gibt es kein DOM im Bild.
    const landing = this.landingEl !== null && !this.landingEl.hidden;
    const xr = this.renderer.xr.isPresenting || this.previewingXR;
    const showLoader = this.loader !== null && !xr && !landing;
    if (showLoader) this.loader.begin(definition, again);
    // **In der Brille blendet es ab** (`ui/XRGuide.ts`) — mit einer Tafel im
    // Raum statt des Bildschirms; auch vor der ersten Welt nicht, wenn die
    // Brille schon auf ist (dann steht keine Startseite davor).
    const showXR = this.xrGuide !== null && xr;
    if (showXR) this.xrGuide.begin(definition);

    try {
      const next = await definition.load();
      // Inzwischen wollte jemand woandershin. Die geladene Welt wird einfach
      // fallen gelassen — `init` lief nie, sie hängt an nichts.
      if (token !== this.loadToken) return;
      // In der Brille wird erst getauscht, wenn es dunkel ist.
      if (showXR) {
        await this.xrGuide.whenDark();
        if (token !== this.loadToken) return;
      }
      this.loader?.set('aufbau', 0, 0);
      this.xrGuide?.set('aufbau', 0, 0);
      this.unloadWorld();

      this.worldId = definition.id;
      this.frameStats.setWorld(definition.id);
      // Eine neue Welt fängt mit Norden oben an — ihre Karten und Schilder
      // sind so gezeichnet (`TopDownCamera.turn`).
      this.topDownCamera.resetHeading();
      this.topDownCamera.forgetGhosts();
      // Und mit dem Zoom, der die Welt ins Bild bringt — falls sie einen will.
      this.topDownCamera.startZoom(
        definition.topDownSpan === undefined
          ? null
          : topDownFit(
              definition.topDownSpan,
              window.innerWidth / Math.max(1, window.innerHeight),
              this.topDownCamera.tilt,
            ),
      );
      this.resizeWebBuffer();
      this.world = next;
      await next.init(this.context);
      this.worldMenu = next.menu?.() ?? [];
      this.worldTabFresh = true;

      this.net.setWorld(definition.id);
      // Neue Lichter, neuer Himmel: Die Grafikstufe legt sich noch einmal
      // über das, was gerade aufgebaut wurde.
      this.quality.worldChanged();
      this.refreshMenu();
      this.hooks.onWorldChanged?.(definition.id, definition.title);
      this.notify(definition.title);
      if (!this.renderer.xr.isPresenting) this.flat.syncFromRig();
      // Eine neue Welt heißt einen neuen Standort — die Kamera von oben setzt
      // sich dabei neu auf, statt quer über die Karte dorthin zu fliegen
      // (`applyView` → `TopDownCamera.reset`).
      this.applyView();
      if (showLoader) {
        // Die Modelle kommen nach `init` (`assetsSettled`); so lange zählt
        // der Balken sie mit, und dann blendet der Schirm aus.
        this.loader.set('modelle', this.assets.loaded, this.assets.total);
        void this.assets.settle({ cap: LOADER_CAP_MS, quiet: 400 }).then(() => {
          if (token === this.loadToken) this.loader?.finish();
        });
      }
      if (showXR) {
        this.xrGuide.set('modelle', this.assets.loaded, this.assets.total);
        void this.assets.settle({ cap: LOADER_CAP_MS, quiet: 400 }).then(() => {
          if (token === this.loadToken) this.xrGuide?.finish();
        });
      }
    } catch (error) {
      this.loader?.cancel();
      this.xrGuide?.cancel();
      console.error(`[app] Welt "${id}" konnte nicht geladen werden`, error);
      this.notify(`Fehler beim Laden von ${definition.title}`);
      this.hooks.onWorldFailed?.(definition.id, error);
    } finally {
      if (token === this.loadToken) this.loading = null;
    }
  }

  /**
   * **Ob die Startladung der Welt durch ist** — die ehrliche Fassung von
   * „geladen".
   *
   * `goTo` kommt zurück, sobald `World.init` gebaut hat; die Modelle einer
   * Welt kommen danach (die Küche holt ihre Möbel mit `void import(…)`, der
   * Koch ebenso). Wer den Knopf auf der Startseite freigibt, sobald `goTo`
   * aufgelöst hat, gibt ihn frei, während die halbe Welt noch im Netz steht.
   * Also wird hier gewartet, bis der Lade-Manager von three.js eine Weile
   * nichts mehr zu tun hatte (`core/assetGate.ts`).
   *
   * `true` heißt „still geworden", `false` „der Deckel war schneller, es lädt
   * noch". Abgelehnt wird **nie**: Eine Datei, die nicht kommt, meldet sich
   * beim Lade-Manager trotzdem ab, und die Welt steht mit ihrem gebauten
   * Ersatz da.
   *
   * @param cap   Der Deckel in Millisekunden — wie lange höchstens gewartet wird.
   * @param quiet So lange muss es still bleiben, bis „fertig" gilt.
   */
  assetsSettled(cap: number, quiet = 1000): Promise<boolean> {
    return this.assets.settle({ cap, quiet });
  }

  /**
   * Starts an immersive session; resolves once the headset takes over.
   *
   * Gefragt wird **zuerst nach `immersive-ar`**, und zwar für jede Welt: eine
   * AR-Sitzung sieht, solange eine Welt ihren Himmel malt, exakt aus wie eine
   * VR-Sitzung — sie kann nur zusätzlich etwas, das eine VR-Sitzung nicht
   * nachträglich lernt. Der AR-Knopf im Eingaberaum blendet die Welt weg, und
   * dahinter steht dann das echte Zimmer statt eines schwarzen Nichts. Wo es
   * `immersive-ar` nicht gibt — Brillen ohne Kamerabild, ältere Browser —,
   * läuft alles wie bisher weiter.
   */
  async enterVR(): Promise<void> {
    if (!navigator.xr) throw new Error('WebXR steht in diesem Browser nicht zur Verfügung.');
    const options: XRSessionInit = {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'layers'],
    };
    const session = await requestSession(navigator.xr, options);
    await this.renderer.xr.setSession(session);
  }

  async endVR(): Promise<void> {
    await this.renderer.xr.getSession()?.end();
  }

  /**
   * Joins a room. Everybody who types the same code lands in the same session;
   * the handshake runs over a public relay network, the game traffic does not.
   */
  async connect(options: ConnectOptions): Promise<void> {
    const room = normalizeRoomCode(options.room);
    if (!room) throw new Error('Bitte einen Raum-Code angeben.');

    this.net.role = this.role;
    this.net.name = options.name?.trim() || defaultName(this.role);
    const { room: _room, name: _name, local, ...transportOptions } = options;
    const turnConfig = transportOptions.turnConfig ?? envTurnConfig();
    const transport = local
      ? new BroadcastChannelTransport()
      : new TrysteroTransport({ ...transportOptions, ...(turnConfig ? { turnConfig } : {}) });
    await this.net.connect(transport, room);
    this.menuDirty = true;
  }

  /**
   * Eine Zeile in den Chat — an alle im Raum, und in den eigenen Verlauf.
   *
   * Beides zusammen, weil beides gemeint ist: was man abschickt, will man auch
   * selbst noch dastehen sehen. Allein im Raum geht nichts hinaus und die Zeile
   * bleibt trotzdem stehen — dieselbe Regel wie überall sonst hier, es läuft
   * immer, als wäre man in einem Raum.
   *
   * @param note wofür ein `code` gilt; bei getipptem Text ohne Bedeutung.
   * @returns der Eintrag, oder `null`, wenn nach dem Putzen nichts übrig war.
   */
  say(text: string, options: { kind?: 'text' | 'code'; note?: string } = {}): ChatEntry | null {
    const entry = this.chat.add({
      name: this.net.name,
      text,
      kind: options.kind,
      note: options.note,
      mine: true,
    });
    if (!entry) return null;
    // Geschickt wird der **geputzte** Text: was hier steht, steht drüben.
    const heard = this.net.sendChat(entry.text, { kind: entry.kind, note: entry.note });
    // Bei einem Code sagt der Absender selbst, was er verschickt hat — zwei
    // Meldungen übereinander liest niemand.
    if (!heard && entry.kind === 'text') {
      this.notify('Niemand verbunden — die Zeile steht nur bei dir');
    }
    this.menuDirty = true;
    this.hooks.onNetChanged?.();
    return entry;
  }

  /**
   * Einen Konfig-Code aus dem Chat **übernehmen** — auf Knopfdruck, nicht
   * automatisch.
   *
   * Der Eingaberaum wendet ankommende Codes von sich aus an; das ist dort der
   * Sinn der Sache, zwei Leute justieren gemeinsam. Überall sonst kam ein Code
   * bisher an, stand im Verlauf und tat nichts — ohne dass irgendwo stand,
   * warum. Jetzt liegt neben der Zeile ein Knopf. Automatisch überall wäre die
   * schlechtere Antwort: Was ein anderer schickt, soll einem nicht ungefragt
   * die Ausrüstung umstellen, während man gerade fliegt.
   *
   * @returns ob der Code lesbar war.
   */
  applyChatCode(entry: ChatEntry): boolean {
    const config = entry.kind === 'code' ? parseGearCode(entry.text) : null;
    if (!config) {
      this.notify('Kein gültiger Konfig-Code');
      return false;
    }
    const summary = applyGearConfig(config);
    // Was schon in einer Hand liegt, liest seine Zahlen nie wieder nach — die
    // Welt muss es ihm sagen.
    this.world?.reloadGear?.();
    this.menuDirty = true;
    this.notify(`Übernommen: ${summary}`);
    return true;
  }

  disconnect(): void {
    this.net.disconnect();
    this.spectator.setMode('free');
    this.spectator.setTarget(null);
    this.menuDirty = true;
  }

  /**
   * Watch a player — the same call behind the wrist menu and the flat panel.
   * Somebody standing in another world is followed there first; you cannot
   * watch a room you are not in. The same goes for a world they switch to
   * later on: `followWatched` keeps the view with them.
   */
  spectate(peerId: string | null, mode?: SpectatorMode): void {
    this.spectator.setTarget(peerId);
    if (mode) this.spectator.setMode(mode);
    else if (peerId && this.spectator.settings.mode === 'free') this.spectator.setMode('third');
    // Hinterher gefragt und nicht vorher: Ohne ausgesuchte Id gilt der erste
    // VR-Spieler, und auch dem soll man dorthin folgen, wo er steht.
    this.followWatched(this.watched);
    this.menuDirty = true;
    this.hooks.onNetChanged?.();
  }

  /**
   * **Wem zugesehen wird** — die Wahl allein, ohne Rücksicht auf die Welt
   * (`net/watch.ts`). Auch wer gerade durch ein Portal in eine andere Welt
   * gegangen ist, steht hier noch.
   */
  get watched(): Peer | null {
    return pickWatched(
      [...this.net.peers.values()],
      this.spectator.settings.targetId,
      this.net.world,
    );
  }

  /**
   * Derselbe, solange er **hier** steht: Nur von ihm gibt es eine Pose, in die
   * sich eine Kamera setzen kann. Steht er woanders, wird seine Welt geladen
   * (`followWatched`), und bis sie steht, gibt es nichts zu übernehmen.
   */
  get spectatorTarget(): Peer | null {
    const peer = this.watched;
    return peer && peer.world === this.net.world ? peer : null;
  }

  /**
   * **Wer zusieht, geht mit.**
   *
   * Ein Weltwechsel ist in VR ein Schritt durch ein Portal, und wer dabei
   * zusieht, sah bisher zu, wie sein Bild stehenblieb: Der andere war
   * plötzlich in einer Welt, die hier nicht geladen ist, seine Posen kamen
   * weiter an und gehörten zu nichts mehr, was man sehen kann. Also wird die
   * Welt hier nachgeladen — dieselbe Antwort wie beim Aussuchen eines
   * Spielers, nur eben auch dann, wenn er sie **später** wechselt.
   *
   * Gehandelt wird auf den **Wechsel** und nicht auf den Unterschied: Gemerkt
   * wird die Welt, in der der Beobachtete zuletzt stand, und erst eine andere
   * löst etwas aus. Das ist mehr als eine Sparmaßnahme in der Bildschleife —
   * ein Unterschied allein zöge einen auch dann wieder zurück, wenn man selbst
   * gerade im Menü eine andere Welt gewählt hat, und aus dem Mitgehen würde
   * ein Festhalten. Und lässt sich die Welt nicht laden, bleibt es bei einem
   * Versuch statt einem je Bild.
   */
  private followWatched(peer: Peer | null): void {
    // Ohne Zusehen gibt es nichts mitzugehen — und beim nächsten Einschalten
    // fängt es wieder mit dem Wechsel dorthin an, wo der andere steht.
    const world = peer && this.spectator.following ? peer.world : '';
    if (world === this.watchedWorld) return;
    this.watchedWorld = world;
    if (!world || world === this.net.world) return;
    void this.goTo(world);
  }

  toggleMenu(force?: boolean): void {
    this.gameMenu.toggle(force);
  }

  /**
   * **Die Spiel-Sicht als Menü öffnen** — der Knopf oben rechts, wo es keine
   * Brille gibt (`main.ts`, `#hud-vr`), und die Zeile im Grafik-Menü.
   */
  openViewMenu(): void {
    this.gameMenu.openSubmenu('view');
  }

  /**
   * **Ob dieses Gerät eine VR-Sitzung anbietet** — gesetzt von der Seite,
   * sobald `detectXRSupport` geantwortet hat (`main.ts`); bis dahin nein.
   */
  setXrReady(ready: boolean): void {
    if (this.xrReady === ready) return;
    this.xrReady = ready;
    this.menuDirty = true;
  }

  /**
   * **2D oder 3D am Bildschirm** — die Wahl der Startseite
   * (`core/screenView.ts`), hier als Zustand.
   */
  get screenView(): ScreenView {
    return this.view;
  }

  /**
   * **Die Tastenhilfe** (`ui/ControlHints.ts`) — was gerade welcher Knopf tut,
   * für das Gerät, mit dem zuletzt bedient wurde. Nicht in der Brille (dort
   * gibt es kein DOM im Bild), nicht auf der Startseite und nicht, solange
   * die Zuschauerkamera den Schirm hat.
   */
  private updateHints(presenting: boolean): void {
    const landing = this.landingEl;
    const hidden =
      presenting ||
      !this.world ||
      this.spectating ||
      this.holdMenu.isOpen ||
      (landing !== null && !landing.hidden);
    if (this.loader?.open) {
      if (presenting) this.loader.cancel();
      else if (this.assets.loading) {
        this.loader.set('modelle', this.assets.loaded, this.assets.total);
      }
      this.loader.tick();
    }
    this.updateWelcome(hidden || this.loader?.open === true || this.flat.blocker() !== null);
    if (hidden) {
      this.hints?.update(null);
      return;
    }
    const menu = this.flat.blocker();
    this.hints?.update({
      device: hintDevice(padNav.device, this.flat.screenPadsShown),
      view: this.flat.topDown ? (this.flat.crane ? 'crane' : 'topDown') : 'firstPerson',
      menu,
      // Das Inventar geht in jeder Welt auf, auch ohne Werkzeuge.
      tools: true,
      useCandidate: this.rig.useCandidate,
      carrying: this.rig.carrying,
      armed: this.rig.armed,
      canJump: this.rig.canJump,
      padKind: padNav.kind,
      config: inputConfig(),
      zone: this.world?.hintZone?.() ?? null,
    });
  }

  /**
   * **Die Willkommens-Karte** (`ui/WorldWelcome.ts`): einmal je Welt, sobald
   * man sie sieht — nicht hinter der Startseite, nicht unter dem
   * Ladebildschirm, nicht hinter einem Menü.
   */
  private updateWelcome(covered: boolean): void {
    if (!this.welcome) return;
    const world = this.worldId ? (findWorld(this.worldId) ?? null) : null;
    const device = hintDevice(padNav.device, this.flat.screenPadsShown);
    this.welcome.update(
      world,
      !covered,
      (tips) => introKeys(tips, { device, padKind: padNav.kind, config: inputConfig() }),
      device,
    );
  }

  /**
   * **Der Weg ins Spiel in der Brille** (`ui/XRGuide.ts`): Blende und
   * Ladetafel zählen die Modelle mit wie der Ladebildschirm am Schirm; die
   * Willkommens-Tafel und die Beschriftung am Controller lesen dieselben
   * Einstellungen wie ihre Gegenstücke (`welcomeOn`, `hintsOn`).
   */
  private updateXRGuide(dt: number, presenting: boolean): void {
    const guide = this.xrGuide;
    if (!guide) return;
    if (guide.transit && this.assets.loading && this.loading === null) {
      guide.set('modelle', this.assets.loaded, this.assets.total);
    }
    guide.update(dt, _headLocal, {
      presenting,
      menuOpen: this.gameMenu.isOpen,
      world: this.world && this.worldId ? (findWorld(this.worldId) ?? null) : null,
      zone: this.world?.hintZone?.() ?? null,
      rigFlags: {
        useCandidate: this.rig.useCandidate,
        carrying: this.rig.carrying,
        armed: this.rig.armed,
        canJump: this.rig.canJump,
      },
      hintsOn: hintsOn(),
      welcomeOn: welcomeOn(),
    });
  }

  /** Die andere der beiden Ansichten — `V` und ⊟ am Pad (`FlatControls.onView`). */
  toggleScreenView(): void {
    // Wo es nur _von oben_ gibt (`World.onlyTopDown`), gibt es nichts zu
    // wechseln — und die Wahl für die nächste Welt bleibt, wie sie war.
    if (this.world?.onlyTopDown && !this.renderer.xr.isPresenting) return;
    this.setScreenView(this.view === '2d' ? '3d' : '2d');
  }

  setScreenView(view: ScreenView): void {
    if (this.view === view) return;
    this.view = view;
    saveScreenView(view);
    this.applyView();
    this.menuDirty = true;
    this.notify(`Ansicht: ${SCREEN_VIEW_LABELS[view]}`);
  }

  /**
   * **Ob die Ansicht von oben gerade das Bild ist.**
   *
   * Vier Dinge müssen zusammenkommen: Es ist _Von oben_ gewählt — oder man
   * ist gerade der Kran, der beim Einrichten über der Küche schwebt
   * (`core/crane.ts`) —, die Brille
   * ist ab (darin gibt es nur die eine Ansicht), die Welt bringt keine eigene
   * mit (Haunting hat seine Runde von oben schon — `World.ownsFlat`), und man
   * schaut niemandem zu. **Zuschauen ist selbst eine Kamera**
   * (`net/SpectatorCamera.ts`): Wer über die Schulter eines anderen sieht,
   * will dessen Bild und nicht sich selbst von oben; solange das läuft, hat
   * diese Ansicht Pause und kommt danach von allein zurück.
   */
  get topDown(): boolean {
    return (
      (screenTopDown(this.view, gameMode()) || buildFlight() || !!this.world?.onlyTopDown) &&
      !this.renderer.xr.isPresenting &&
      !this.world?.ownsFlat &&
      !this.spectating
    );
  }

  /**
   * Die Ansicht anwenden: die Kamera von oben aufsetzen oder absetzen, die
   * Tasten auf Weltrichtungen umstellen und den eigenen Körper dazuschalten.
   */
  private applyView(): void {
    const on = this.topDown;
    this.flat.topDown = on;
    // Und der Strahl vom Schirm ruht: Von oben ist der Klick der Trigger der
    // rechten Hand und kein Zeiger aus dem Kopf (`core/Pointer.topDown`).
    this.pointer.topDown = on;
    // Von oben sieht man sich selbst — Kopf nach vorn und Fäuste dran.
    this.avatar.headFollowsRig = on;
    // **Von oben und beim Einrichten ist man der Kran** (`core/crane.ts`) —
    // der Koch tritt ab, samt seinen Händen.
    const crane = on && isCrane(gameMode());
    this.avatar.setCrane(crane, this.rig.getHeadMatrix(_head));
    // Und als Kran fahren die Tasten das Bild, der Zeiger stellt den Kran
    // (`FlatControls.crane`).
    this.flat.crane = crane;
    this.avatar.showHands = on && !crane;
    if (on) this.topDownCamera.reset();
    else if (!this.renderer.xr.isPresenting) this.flat.syncFromRig();
    this.applyVrView();
  }

  /**
   * **Den Werkzeug-Knopf nachziehen** — jedes Bild, aber gezeichnet nur, wenn
   * sich wirklich etwas geändert hat.
   *
   * Er steht in **jeder** Bildschirmansicht, sobald die Welt Werkzeuge
   * anbietet, und in der Brille nie: Dort ist das Regal am Handgelenk, und
   * ein zweiter Weg zum selben Ding wäre ein zweiter Ort, an dem man sucht.
   *
   * Das Menü dahinter geht auch ohne Werkzeuge auf (`Tab`) — nur der Knopf
   * bleibt dann weg.
   */
  private updateToolButton(presenting: boolean): void {
    const button = this.toolButton;
    const choice = presenting ? null : (this.world?.toolChoice?.() ?? null);
    if (!choice) {
      button?.show(false);
      // Die Werkzeuge sind weg (eine Welt ohne): Das Inventar zeigt es.
      if (this.toolShown !== undefined) this.menuDirty = true;
      this.toolShown = undefined;
      return;
    }
    if (!button) return;
    button.show(true);
    if (choice.current === this.toolShown) return;
    this.toolShown = choice.current;
    const option = choice.options.find((entry) => entry.id === choice.current);
    button.set(option?.icon ?? null, option?.label ?? HAND_LABEL, cssColor(option?.accent));
    // Das Inventar zieht mit — sonst zeigte sein Rahmen noch auf das, was
    // eben abgelegt wurde.
    this.menuDirty = true;
  }

  /** Die Kacheln des Inventars, samt dem, was ein Tipp auslöst (`ui/ToolButton.ts`). */
  private toolPage(choice: ToolChoice): MenuEntry[] {
    return toolEntries(choice, (id) => {
      choice.choose(id);
      this.toolShown = undefined;
      // Welches Gesicht das Menü auch trägt — Seite oder Bildschirm.
      this.gameMenu.toggle(false);
    });
  }

  /**
   * **Der erste Reiter: das Inventar** — oder `null` ohne Welt (Startseite).
   *
   * Am Schirm die Hand und die Werkzeuge der Bildschirmhand
   * (`World.toolChoice`): ein Tipp wählt und schließt. **In der Brille kommen
   * die Werkzeuge aus dem Regal** (`tools`): Greifen oder `A` legt eines in
   * die Hand, der Trigger geht in seine Einstellungen — wie am Handgelenk
   * bisher, nur als Kacheln. Daneben steht in beiden die Figur
   * (`PageMenuOptions.aside`, `XRMenuOptions.aside`).
   */
  private inventoryEntry(): MenuEntry | null {
    if (!this.world) return null;
    const presenting = this.renderer.xr.isPresenting;
    const shelf = presenting ? findMenuEntry(this.menuRoot, 'tools')?.children : undefined;
    const choice = presenting ? null : (this.world.toolChoice?.() ?? null);
    const tools: MenuEntry[] = shelf?.length
      ? shelf
      : choice
        ? this.toolPage(choice)
        : [
            {
              id: 'tool:none',
              label: 'Keine Werkzeuge',
              caption: 'Diese Welt gibt keine in die Hand',
              icon: 'hand',
              accent: 0x6f7d99,
            },
          ];
    // **_Aussehen_ als Seite unter dem Inventar**, aber nicht als Kachel
    // zwischen den Werkzeugen (`MenuEntry.hidden`): Hinein geht es über
    // _Aussehen anpassen_ an der Figur — am Schirm wie in der Brille, dort
    // mit denselben Kacheln samt Vorschau (gewünscht: _„die einzelnen hut und
    // co optionen nicht als elemente sondern als kacheln mit vorschau"_).
    const outfit = [outfitEntry(this.outfit, () => (this.menuDirty = true))];
    return {
      id: INVENTORY_TAB,
      label: 'Inventar',
      sub: 'Werkzeuge und deine Figur',
      icon: 'bag',
      accent: 0x5ee0a0,
      grid: true,
      take: Boolean(shelf?.length),
      children: [...tools, ...outfit],
    };
  }

  /**
   * **`Tab`, `Y`, der Werkzeugknopf**: das Menü auf dem Inventar auf — oder
   * zu, wenn es offen ist. Immer auf dem Inventar, wie `E` in Minecraft; die
   * anderen Reiter merken sich trotzdem, wo man in ihnen stand.
   */
  private toggleToolMenu(): void {
    if (this.pageMenu.isOpen) {
      this.pageMenu.toggle(false);
      return;
    }
    if (!this.world || this.renderer.xr.isPresenting) return;
    if (this.menuDirty) this.refreshMenu();
    // In der VR-Ansicht ist der Bildschirm das Menü (`applyVrView`).
    if (this.gameMenu.presenting) {
      if (this.gameMenu.isOpen) this.gameMenu.toggle(false);
      else this.gameMenu.openSubmenu(INVENTORY_TAB);
      return;
    }
    this.pageMenu.openTab(INVENTORY_TAB);
  }

  notify(message: string): void {
    this.gameMenu.setStatus(message);
    this.hooks.onNotify?.(message);
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('resize', this.onResize);
    this.stopFullscreenWatch?.();
    this.stopFullscreenWatch = null;
    this.stopGameModeWatch();
    this.stopBuildFlightWatch();
    this.renderer.xr.removeEventListener('sessionstart', this.onSessionStart);
    this.renderer.xr.removeEventListener('sessionend', this.onSessionEnd);
    this.unloadWorld();
    this.selfHelmet.dispose();
    this.povCalibrator.dispose();
    this.keys.dispose();
    this.flat.dispose();
    this.topDownCamera.dispose();
    this.offEyes();
    this.avatar.dispose();
    this.gameMenu.dispose();
    this.hints?.dispose();
    this.loader?.dispose();
    this.welcome?.dispose();
    for (const off of this.padScopes) off();
    this.padScopes = [];
    this.pageMenu.dispose();
    this.playerCard?.dispose();
    this.xrCard.dispose();
    this.holdMenu.dispose();
    this.toolButton?.dispose();
    this.handVisuals.dispose();
    this.avatars.dispose();
    this.voice.dispose();
    this.spectator.dispose();
    this.mirrors.dispose();
    this.stopLevelBlur();
    this.levelBlur.dispose();
    this.quality.dispose();
    this.frameStats.dispose();
    this.positionHud.dispose();
    this.net.disconnect();
    this.renderer.dispose();
  }

  // --- internals ----------------------------------------------------------

  private unloadWorld(): void {
    // **Weltbau gehört der Welt, in der man abgehoben hat** — gelandet wird
    // noch in ihr, solange ihre Physik den Körper nachziehen kann.
    setBuildFlight(false);
    this.syncFlight(false);
    if (this.world) {
      try {
        this.world.dispose(this.context);
      } catch (error) {
        console.warn('[app] dispose fehlgeschlagen', error);
      }
    }
    this.world = null;
    this.worldId = '';
    this.worldMenu = [];
    // Was in der alten Welt in Reichweite stand, steht in der neuen nicht
    // mehr da: Sonst benutzte `A` beim Ankommen ins Leere, statt zu springen.
    this.rig.useCandidate = false;
    this.toolShown = undefined;

    // **Die Hände gehören keiner Welt.** Zwei Dinge blenden sie aus — die
    // Drohne, die die Sicht aus dem Körper trägt, und der Kreis im
    // Eingaberaum, in dem man die echte Hand ans Werkzeug legt. Beides ist
    // eine Sperre, und eine Sperre, die beim Verlassen der Welt hängen
    // bleibt, nimmt die Hände in die nächste mit: man steht dann in einer
    // fremden Welt und hat keine. Jede Welt fängt deshalb mit Händen an.
    this.handVisuals.hidden = false;

    // Safety net: drop anything the world forgot to remove.
    for (const child of [...this.scene.children]) {
      if (!this.baseChildren.has(child)) this.scene.remove(child);
    }
    this.scene.background = null;
    this.scene.fog = null;
    this.scene.environment = null;
    // A crouch is a drop of the whole rig; carrying it into the next world
    // would put the new spawn point half a metre into the floor.
    this.rig.standUp();
    this.rig.setLocomotion(new FreeLocomotion());
    this.pointer.clear();
    this.gameMenu.attachPointer();
    // **Die Willkommens-Tafel der Brille gehört auch keiner Welt**, und ihr
    // Zeigerziel räumt `clear` genauso mit weg wie das der Tastatur. Es
    // stand bis hierhin nur einmal im Konstruktor — nach dem ersten
    // Weltwechsel ging die Tafel mit Trigger nicht mehr zu, nur noch von
    // selbst („die Texte konnte ich in der Brille nicht anfassen").
    if (this.xrGuide) this.pointer.add(this.xrGuide.asPointerTarget());
    // Die Tastatur gehört nicht der Welt: sie überlebt den Wechsel, ihr
    // Zeigerziel aber nicht — das räumt `clear` mit weg.
    this.keys.close();
    this.pointer.add(this.keys.asPointerTarget());
  }

  private refreshMenu(): void {
    this.menuDirty = false;
    // **Die Spiele zuerst, die Prüfstände zuletzt** — und jede Welt sagt mit
    // einem Schildchen, was sie ist (`ui/menuGroups.worldKind`).
    // **Mit dem Vorschaubild der Startseite** (`MenuEntry.image`): Im Reiter
    // _Welten_ stehen sie als Karten wie dort (`ui/landingWorlds.ts`).
    const image = (world: WorldDefinition): string | undefined =>
      world.preview ? `${import.meta.env.BASE_URL ?? '/'}${world.preview}` : undefined;
    const row = (world: WorldDefinition): MenuEntry => ({
      id: `world:${world.id}`,
      label: world.title,
      sub: world.tagline,
      accent: world.accent,
      ...(image(world) ? { image: image(world)! } : {}),
      badge: WORLD_BADGES[worldKind(world)],
      selected: world.id === this.worldId,
      run: () => this.selectWorld(world.id),
    });
    // **Ein Ordner ist eine Zeile, die aufgeht** (`WorldDefinition.folder`):
    // _Test_ mit den Prüfständen darin. Er trägt das Schildchen, das alle
    // seine Welten tragen, und ist markiert, solange man in einer davon ist.
    const worlds: MenuEntry[] = folderWorlds(WORLDS, WORLD_FOLDERS).map((item) => {
      if (item.kind === 'world') return row(item.world);
      const kinds = new Set(item.worlds.map((world) => worldKind(world)));
      const badge = kinds.size === 1 ? WORLD_BADGES[[...kinds][0]!] : undefined;
      return {
        id: `world:folder:${item.folder.id}`,
        label: item.folder.title,
        sub: item.folder.tagline,
        accent: item.folder.accent,
        ...(badge ? { badge } : {}),
        selected: item.worlds.some((world) => world.id === this.worldId),
        // Ein Ordner zeigt das Bild seiner ersten Welt — wie seine Karte
        // auf der Startseite — und schlägt sich als Raster auf.
        ...(item.worlds[0] && image(item.worlds[0]) ? { image: image(item.worlds[0])! } : {}),
        grid: true,
        take: false,
        children: item.worlds.map(row),
      };
    });
    const here = WORLDS.find((world) => world.id === this.worldId);

    // **Eine flache Liste, und die Ordnung macht eine Tabelle daraus**
    // (`ui/menuGroups.ts`): Welten, App-Menüs und alles, was die Welt
    // mitbringt, gehen gleichberechtigt hinein; in welchen Hauptbereich
    // etwas gehört — und welche Zeile aus ihrem Menü in die Werkstatt
    // wandert —, steht dort an einer Stelle.
    const flat: MenuEntry[] = [
      ...worlds,
      this.viewMenu(),
      this.buildFlightEntry(),
      this.networkMenu(),
      this.movementMenu(),
      this.inputsMenu(),
      this.appearanceMenu(),
      this.graphicsMenu(),
      this.audioMenu(),
      ...deviceSyncMenu(() => {
        this.menuDirty = true;
      }),
      ...this.helpLinks(),
      ...this.worldMenu,
    ];
    const grouped = groupMenu(flat, {
      // _Diese Welt_ heißt, wie die Welt heißt, und trägt ihre Farbe.
      overrides: here
        ? {
            spielen: { sub: `Gerade: ${here.title} · Welt wählen, Ansicht` },
            welt: {
              label: here.title,
              sub: here.tagline,
              accent: here.accent,
              badge: WORLD_BADGES[worldKind(here)],
            },
          }
        : {},
    });

    this.menuRoot = grouped;
    // **Und aus den Bereichen werden Reiter** (`ui/menuTabs.ts`): Inventar,
    // Katalog, Welten, Bauen, Zusammen, Einstellungen. In der Brille liegt das
    // Werkzeugregal im Inventar und steht deshalb nicht noch einmal unter
    // _Bauen_; am Schirm schon — dort hat jedes Werkzeug seine Einstellungen.
    const root = tabbedMenu(grouped, {
      inventory: this.inventoryEntry(),
      hideInBuild: this.renderer.xr.isPresenting ? ['tools'] : [],
    });
    // **Der Reiter der Welt** (`World.menuTab`) steht ganz vorn — und ist der,
    // auf dem das Menü nach dem Betreten aufgeht.
    const own = this.world?.menuTab?.() ?? null;
    if (own) root.unshift(own);

    // Rebuilding while the menu is open is normal here: the peer list and the
    // spectator switches change under the player's nose. The menu keeps the
    // page and the scroll position through it, open or closed.
    this.gameMenu.setRoot(root);
    if (own && this.worldTabFresh) this.gameMenu.nav.showTab(own.id, false);
    this.worldTabFresh = false;
  }

  /** Ob die Welt gerade erst betreten ist — dann schlägt das Menü ihren Reiter auf. */
  private worldTabFresh = false;

  /**
   * **Die Seiten neben dem Spiel**, unter _Steuerung & Hilfe_ — die
   * Eingabeseite, die Werkzeugseite und der KayKit-Editor (`inputs.html`,
   * `tools.html`, `kaykit-editor.html`).
   *
   * Nur am Schirm: In der Brille hieße ein neuer Tab, die Sitzung zu
   * verlassen, und das tut niemand mit einem Menüpunkt, der „Hilfe" heißt.
   * Geöffnet wird daneben (`_blank`), damit die Welt stehen bleibt.
   */
  private helpLinks(): MenuEntry[] {
    if (this.renderer.xr.isPresenting || typeof window === 'undefined') return [];
    const open = (page: string): void => {
      window.open(`./${page}`, '_blank', 'noopener');
    };
    return [
      {
        id: 'help:inputs',
        label: 'Controller und Tasten prüfen',
        sub: 'Was ankommt, Knopf für Knopf · neuer Tab',
        icon: 'controller',
        accent: 0x9fe3ff,
        run: () => open('inputs.html'),
      },
      {
        id: 'help:tools',
        label: 'Werkzeuge, Welten und Beutel ansehen',
        sub: 'Alles, was es gibt, mit Vorschau · neuer Tab',
        icon: 'tools',
        accent: 0x9fe3ff,
        run: () => open('tools.html'),
      },
      {
        id: 'help:kaykit-editor',
        label: 'KayKit-Editor',
        sub: 'Größe und Lage der Möbel, belegte Zellen · neuer Tab',
        icon: 'cube',
        accent: 0x9fe3ff,
        run: () => open('kaykit-editor.html'),
      },
    ];
  }

  /**
   * **Von oben oder aus den Augen** — dieselbe Welt, andere Kamera, mitten im
   * Spiel umschaltbar.
   *
   * Zu wählen gibt es nur, wo es etwas zu wählen gibt: In der Brille steht man
   * in der Welt, da ist eine Kamera von oben kein Blickwinkel, sondern ein
   * Widerspruch. Und Haunting bringt seine eigene mit (`World.ownsFlat`) —
   * die schaltet dort das Zahnrad der Runde um, nicht dieses Menü.
   *
   * **Raster, Ebenen, Editor und _Plan zurücksetzen_ standen hier**, solange
   * von oben eine eigene Kachelwelt lag, die man malen konnte. Was man von
   * oben sieht, ist jetzt die Welt selbst, und gebaut wird sie im Bauplatz
   * (`editor/WorldEditor.ts`).
   */
  /**
   * **Weltbau** — eine Zeile im Reiter _Bauen_, ein Haken (`core/buildFlight.ts`).
   * In der Brille fliegt man darüber, am Schirm sieht man von oben.
   */
  private buildFlightEntry(): MenuEntry {
    const on = buildFlight();
    const presenting = this.renderer.xr.isPresenting;
    return {
      id: 'build-flight',
      label: 'Weltbau',
      sub: on
        ? presenting
          ? 'An · linker Stick fliegt, rechter Stick hoch und runter, quer dreht'
          : 'An · von oben · antippen landet wieder'
        : 'Die Welt von oben, in der Brille darüber fliegen — die Welt bleibt groß',
      icon: 'worlds',
      accent: 0x39d0ff,
      checked: on,
      run: () => {
        const now = setBuildFlight(!buildFlight());
        this.notify(
          now
            ? this.renderer.xr.isPresenting
              ? 'Weltbau · linker Stick fliegt, rechter Stick hoch und runter'
              : 'Weltbau · von oben'
            : 'Weltbau aus · zurück am Boden',
        );
      },
    };
  }

  private viewMenu(): MenuEntry {
    const onlyTop = !!this.world?.onlyTopDown;
    const flat = this.view === '2d' || onlyTop;
    const presenting = this.renderer.xr.isPresenting;
    const available = !presenting && !this.world?.ownsFlat;
    return {
      id: 'view',
      // **Spiel-Sicht** — gewünscht: _„Spiel Sicht einstellung: VR, Aus den
      // Augen, Von Oben"_. Dieselbe Seite öffnet der Knopf oben rechts, wo
      // es keine Brille gibt (`openViewMenu`), und das Grafik-Menü verweist
      // hierher.
      label: 'Spiel-Sicht',
      // Die Wahl bleibt, auch wenn sie gerade nicht gilt: Der Kran sieht von
      // oben (`core/crane.ts`), und das soll hier stehen und nicht verwundern.
      sub: !available
        ? 'Hier gibt es nur die eine'
        : onlyTop
          ? `${SCREEN_VIEW_LABELS['2d']} · hier gibt es nur diese`
          : !flat && isCrane(gameMode())
            ? `${SCREEN_VIEW_LABELS[this.view]} · als Kran von oben`
            : SCREEN_VIEW_LABELS[this.view],
      icon: 'worlds',
      accent: 0x9fe3ff,
      children: [
        {
          id: 'view:vr',
          label: 'VR',
          sub: presenting
            ? 'Du bist in der Brille · antippen beendet VR'
            : this.xrReady
              ? 'In die Brille — die Welt um dich herum'
              : 'Dieses Gerät meldet keine VR-Brille',
          icon: 'worlds',
          accent: 0xffb347,
          selected: presenting,
          run: () => {
            if (presenting) void this.endVR();
            else if (this.xrReady)
              this.enterVR().catch((error: unknown) =>
                console.warn('[xr] Sitzung konnte nicht gestartet werden', error),
              );
            else this.notify('Dieses Gerät meldet keine VR-Brille');
          },
        },
        // **Ohne Brille: die VR-Ansicht** (`core/vrView.ts`) — aus den Augen,
        // gezeigt wie in der Quest 3, gesteuert wie aus den Augen. Gewünscht:
        // _„Es ist nur eine option wie aus den augen dargestellt werden
        // soll"_. Metas Emulator mit eigener Steuerung gibt es weiter über
        // die Adresse (`?xr=sim`, `core/xrEmulator.ts`).
        // Wo es am Schirm nur _von oben_ gibt (`World.onlyTopDown`), fehlen
        // die beiden Wege aus den Augen ganz.
        ...(presenting || onlyTop
          ? []
          : [
              {
                id: 'view:vr-view',
                label: 'VR-Ansicht',
                sub: this.vrView
                  ? 'An · aus den Augen wie in der Quest 3 · antippen schaltet aus'
                  : 'Aus den Augen wie in der Quest 3: Sichtfeld eines Auges, Menü als Bildschirm',
                caption: 'Nur die Darstellung — gesteuert wird wie aus den Augen',
                icon: 'worlds' as const,
                accent: 0xffb347,
                checked: this.vrView,
                run: () => this.setVrView(!this.vrView),
              },
            ]),
        ...(onlyTop
          ? []
          : [
              {
                id: 'view:3d',
                label: SCREEN_VIEW_LABELS['3d'],
                sub: SCREEN_VIEW_SUBS['3d'],
                icon: 'worlds' as const,
                accent: 0x4aa8ff,
                selected: !presenting && !flat,
                run: () => {
                  if (this.vrView) this.setVrView(false);
                  this.setScreenView('3d');
                },
              },
            ]),
        {
          id: 'view:2d',
          label: SCREEN_VIEW_LABELS['2d'],
          sub: available
            ? onlyTop
              ? 'In dieser Welt die einzige Sicht am Schirm'
              : SCREEN_VIEW_SUBS['2d']
            : 'Hier nicht: die Brille ist auf, oder die Welt hat eine eigene',
          icon: 'worlds',
          accent: 0x5ee0a0,
          selected: !presenting && flat,
          run: () => this.setScreenView('2d'),
        },
      ],
    };
  }

  /**
   * **Die Eingaben: was ankommt, und was es tun soll.**
   *
   * Der Anlass war ein Backbone am iPhone, das den unteren Gesichtsknopf als
   * `buttons[1]` meldet — getauscht gegenüber dem Standard-Mapping. Wer dort
   * unten drückt, benutzt nichts, und im Spiel ist das nicht zu erkennen,
   * geschweige denn zu richten. Die Eingabeseite (`/inputs.html`) zeigt es;
   * dieses Menü **ändert** es, an Ort und Stelle, ohne die Welt zu verlassen.
   *
   * Drei Zeilen, und die erste ist die wichtigste: **was gerade anliegt**. Sie
   * wird wie die Bildraten-Zeile im Grafik-Menü nachgeschrieben, ohne den Baum
   * neu zu bauen (`render`) — ein Neubau je Bild wäre selbst ein Ruckler, und
   * ohne Rückmeldung stellt man blind ein.
   *
   * Eingestellt wird überall gleich: Zeile antippen, dann den Knopf oder die
   * Taste drücken, die es tun soll (`FlatControls.captureNext` — abgehört wird
   * nichts Neues, der Druck geht nur einmal woanders hin). Und überall steht
   * der Weg zurück daneben, weil eine Einstellung ohne Rückweg eine Falle ist.
   */
  private inputsMenu(): MenuEntry {
    const config = inputConfig();
    const pad = firstGamepad(
      typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
        ? navigator.getGamepads()
        : null,
    ) as (GamepadLike & { id?: string }) | null;
    const key = deviceKey(pad?.id);
    const count = pad?.buttons.length ?? 0;
    const accent = 0x4aa8ff;

    /** Die Zeile, die mitschreibt, was anliegt — `render` hält sie aktuell. */
    this.liveInput = {
      id: 'input:live',
      label: livePadLabel(pad, config),
      sub: pad
        ? 'Drück etwas — hier steht, was ankommt'
        : 'Ein Pad meldet sich erst, wenn daran ein Knopf gedrückt wurde',
      icon: 'controller',
      accent: pad ? 0x5ee0a0 : 0x6f7d99,
    };

    /**
     * Eine Zeile, die auf einen Druck wartet. Wartet schon eine, wird die
     * abgelöst: Zwei Zeilen, die beide den nächsten Knopf wollen, wären ein
     * Knopf, der zwei Dinge tut.
     */
    const learn = (
      id: string,
      label: string,
      sub: string,
      want: 'pad' | 'key',
      take: (press: InputPress) => void,
    ): MenuEntry => ({
      id,
      label: this.learning === id ? `${label} — jetzt drücken` : label,
      sub: this.learning === id ? 'Noch einmal antippen bricht ab' : sub,
      icon: 'settings',
      accent: this.learning === id ? 0xffc857 : accent,
      run: () => {
        this.stopLearning?.();
        if (this.learning === id) {
          this.learning = null;
          this.menuDirty = true;
          return;
        }
        this.learning = id;
        this.menuDirty = true;
        this.stopLearning = this.flat.captureNext((press) => {
          this.learning = null;
          this.stopLearning = null;
          // Ein Druck der falschen Sorte wird nicht eingebaut, sondern gesagt:
          // Wer eine Taste sucht und einen Knopf drückt, hat sich vertan, und
          // eine stumm verschluckte Eingabe erklärt das nicht.
          if (press.kind !== want) {
            this.notify(want === 'pad' ? 'Das war eine Taste, kein Knopf' : 'Das war ein Knopf');
          } else take(press);
          this.menuDirty = true;
        });
      },
    });

    const save = (next: InputConfig, said: string): void => {
      saveInputConfig(next);
      this.notify(said);
    };

    /** Was welcher Knopf am Pad tut. */
    const padRows: MenuEntry[] = PAD_ACTIONS.map((action) =>
      learn(
        `input:pad:${action}`,
        `${ACTION_LABELS[action].label}: ${padBindingText(config, action, key, count)}`,
        ACTION_LABELS[action].sub,
        'pad',
        (press) => {
          if (press.kind !== 'pad') return;
          if (!press.slot) {
            this.notify(`Knopf ${press.index} sitzt auf keiner bekannten Stelle`);
            return;
          }
          save(
            bindPad(inputConfig(), action, press.slot),
            `${ACTION_LABELS[action].label}: ${padButtonLabel(press.index, padKind(pad?.id))}`,
          );
        },
      ),
    );

    /** Und welche Taste. */
    const keyRows: MenuEntry[] = KEY_ACTIONS.map((action) =>
      learn(
        `input:key:${action}`,
        `${ACTION_LABELS[action].label}: ${keysFor(config, action).map(keyLabel).join(' · ') || 'keine Taste'}`,
        ACTION_LABELS[action].sub,
        'key',
        (press) => {
          if (press.kind !== 'key') return;
          save(
            bindKey(inputConfig(), action, press.code),
            `${ACTION_LABELS[action].label}: ${keyLabel(press.code)}`,
          );
        },
      ),
    );

    /**
     * **Die Gerätekarte**: eine Zeile je Stelle, und die Nummer daneben. Sie
     * gibt es nur mit Pad — ohne eines wäre sie achtzehn Zeilen über ein Gerät,
     * das niemand in der Hand hat.
     */
    const layout = config.layouts[key] ?? {};
    const mapRows: MenuEntry[] = pad
      ? PAD_BUTTONS.map((spec) => {
          const at = indexOf(layout, spec.slot, layoutSize(count));
          return learn(
            `input:map:${spec.slot}`,
            `${spec.labels[padKind(pad.id)]}: ${at === null ? 'kein Knopf' : `buttons[${at}]`}`,
            'Drück den Knopf, der wirklich hier sitzt',
            'pad',
            (press) => {
              if (press.kind !== 'pad') return;
              save(
                assignSlot(inputConfig(), key, press.index, spec.slot, count),
                `buttons[${press.index}] sitzt ${spec.labels[padKind(pad.id)]}`,
              );
            },
          );
        })
      : [];

    const changed = !isDefaultConfig(config);
    return {
      id: 'input',
      label: 'Eingaben',
      sub: changed ? 'Eigene Belegung' : 'Tastatur und Controller · Standard',
      icon: 'controller',
      accent,
      children: [
        this.liveInput,
        {
          // **Die Tastenhilfe** unten im Bild (`ui/ControlHints.ts`) — ab Werk
          // an, und hier aus: Wer die Knöpfe kennt, braucht die Zeile nicht.
          id: 'input:hints',
          label: 'Tastenhilfe',
          // In der Brille hängt sie am Controller (`ui/XRGuide.ts`).
          sub: this.renderer.xr.isPresenting
            ? 'Am Controller: die zwei, drei Knöpfe, die hier zählen'
            : 'Unten im Bild: welcher Knopf gerade was tut',
          icon: 'controller',
          accent,
          checked: hintsOn(),
          run: () => {
            setHintsOn(!hintsOn());
            this.notify(`Tastenhilfe ${hintsOn() ? 'an' : 'aus'}`);
            this.menuDirty = true;
          },
        },
        {
          // **Die Willkommens-Karte** beim ersten Betreten einer Welt
          // (`ui/WorldWelcome.ts`). Wieder an heißt: alle Welten grüßen neu.
          id: 'input:welcome',
          label: 'Willkommen je Welt',
          sub: this.renderer.xr.isPresenting
            ? 'Beim ersten Betreten eine Tafel vor dir, mit den Knöpfen'
            : 'Beim ersten Betreten: was man hier tut, und die Knöpfe dazu',
          icon: 'controller',
          accent,
          checked: welcomeOn(),
          run: () => {
            setWelcomeOn(!welcomeOn());
            this.notify(`Willkommen je Welt ${welcomeOn() ? 'an' : 'aus'}`);
            this.menuDirty = true;
          },
        },
        {
          id: 'input:bindings',
          label: 'Belegung am Pad',
          sub: 'Welcher Knopf was tut',
          icon: 'controller',
          accent,
          children: [
            ...padRows,
            {
              id: 'input:pad:reset',
              label: 'Pad und Tastatur auf Standard',
              sub: 'Die Gerätekarten bleiben — ein Treiberfehler ist kein Geschmack',
              icon: 'reset',
              accent: 0xffc857,
              run: () => {
                save(resetBindings(inputConfig()), 'Belegung auf Standard');
                this.menuDirty = true;
              },
            },
          ],
        },
        {
          id: 'input:keys',
          label: 'Belegung an der Tastatur',
          sub: 'Welche Taste was tut',
          icon: 'settings',
          accent,
          children: keyRows,
        },
        ...(pad
          ? [
              {
                id: 'input:map',
                label: 'Karte dieses Geräts',
                sub: 'Wenn ein Knopf woanders sitzt, als er meldet',
                icon: 'controller',
                accent,
                children: [
                  ...mapRows,
                  {
                    id: 'input:map:reset',
                    label: 'Karte dieses Geräts vergessen',
                    sub: 'Zurück auf das Standard-Mapping',
                    icon: 'reset',
                    accent: 0xffc857,
                    run: () => {
                      save(resetDevice(inputConfig(), key), 'Gerätekarte zurückgesetzt');
                      this.menuDirty = true;
                    },
                  },
                ],
              } satisfies MenuEntry,
            ]
          : []),
        {
          id: 'input:reset',
          label: 'Alles auf Standard',
          sub: changed ? 'Belegungen und Gerätekarten' : 'Es ist schon alles Standard',
          icon: 'reset',
          accent: changed ? 0xff6b5e : 0x6f7d99,
          run: () => {
            clearInputConfig();
            this.notify('Eingaben auf Standard');
            this.menuDirty = true;
          },
        },
      ],
    };
  }

  /**
   * How the body moves: sprinting on the left stick, ducking on the right one.
   * Both live here rather than in a world, because both are the engine's — a
   * world may change the ground under the player, never their legs.
   */
  private movementMenu(): MenuEntry {
    const rig = this.rig;
    const cycle = (): void => {
      this.menuDirty = true;
    };

    return {
      id: 'move',
      label: 'Bewegung',
      sub: `${rig.posture === 'sit' ? 'Sitzend' : 'Stehend'} · Sprint ${
        rig.sprintToggle ? 'umschalten' : 'halten'
      } · Ducken ${rig.crouchToggle ? 'umschalten' : 'halten'}`,
      icon: 'settings',
      accent: 0x5ee0a0,
      children: [
        {
          id: 'move:posture',
          label: rig.posture === 'sit' ? 'Haltung: Sitzen' : 'Haltung: Stehen',
          // The one thing WebXR cannot measure: a headset reports the head
          // above the room floor and has no idea whether there is a chair
          // under it. Sitting lifts the view back to standing height, so
          // counters, karts and horizons stay the size they were built at.
          sub: 'Sitzend wird die Sicht auf Stehhöhe angehoben',
          icon: 'settings',
          accent: 0x5ee0a0,
          run: () => {
            rig.posture = rig.posture === 'sit' ? 'stand' : 'sit';
            savePlayerPosture(rig.posture);
            this.notify(rig.posture === 'sit' ? 'Sitzende Haltung' : 'Stehende Haltung');
            cycle();
          },
        },
        this.eyeMenu(),
        {
          id: 'move:sprint-mode',
          label: rig.sprintToggle ? 'Sprint: Umschalten' : 'Sprint: Halten',
          sub: 'Linken Stick reindrücken',
          icon: 'settings',
          accent: 0x5ee0a0,
          run: () => {
            rig.sprintToggle = !rig.sprintToggle;
            this.notify(rig.sprintToggle ? 'Sprint schaltet um' : 'Sprint wird gehalten');
            cycle();
          },
        },
        {
          id: 'move:sprint-speed',
          label: `Sprint-Tempo ${rig.sprintFactor.toFixed(1)}×`,
          sub: 'Nochmal drücken für die nächste Stufe',
          icon: 'settings',
          accent: 0x5ee0a0,
          run: () => {
            rig.sprintFactor = rig.sprintFactor >= 2.4 ? 1.4 : rig.sprintFactor + 0.25;
            cycle();
          },
        },
        {
          id: 'move:walk-facing',
          label:
            rig.walkFacing === 'head'
              ? 'Laufrichtung: Blickrichtung'
              : 'Laufrichtung: beim Loslaufen gemerkt',
          // Wer beim Gehen über die Schulter schaut, will nachsehen und nicht
          // abbiegen. Gemerkt heißt: Die Richtung steht, bis der Stick
          // losgelassen wird — der Kopf ist derweil frei (`walkFrame.ts`).
          sub: 'Ob der Kopf beim Gehen den Weg mitdreht',
          icon: 'settings',
          accent: 0x5ee0a0,
          run: () => {
            rig.walkFacing = rig.walkFacing === 'head' ? 'start' : 'head';
            this.notify(
              rig.walkFacing === 'head'
                ? 'Laufrichtung folgt dem Blick'
                : 'Laufrichtung wird beim Loslaufen gemerkt',
            );
            cycle();
          },
        },
        {
          id: 'move:crouch-mode',
          label: rig.crouchToggle ? 'Ducken: Umschalten' : 'Ducken: Halten',
          sub: 'Rechten Stick reindrücken',
          icon: 'settings',
          accent: 0x5ee0a0,
          run: () => {
            rig.crouchToggle = !rig.crouchToggle;
            this.notify(rig.crouchToggle ? 'Ducken schaltet um' : 'Ducken wird gehalten');
            cycle();
          },
        },
        {
          id: 'move:crouch-depth',
          label: `Duck-Tiefe ${Math.round(rig.crouchDepth * 100)} cm`,
          sub: 'Wie tief es nach unten geht',
          icon: 'settings',
          accent: 0x5ee0a0,
          run: () => {
            rig.crouchDepth = rig.crouchDepth >= 0.75 ? 0.3 : rig.crouchDepth + 0.15;
            cycle();
          },
        },
      ],
    };
  }

  /**
   * **Wie hoch man in der Brille schaut — in jeder Welt gleich.**
   *
   * Gewünscht: _„die vr kamera höhe default auf allen welten soll so sein wie
   * in der welt restaurant"_. Das Restaurant (und die Küche der Testwelt)
   * stauchten den Spieler bisher als einzige auf die eingestellte Augenhöhe
   * (`EyeHeights.kitchen`, voreingestellt 115 cm, `PlayerRig.eyeScale`); jetzt
   * tut es die App für jede Welt, vor dem Rig und damit noch in diesem Bild.
   *
   * Nur **in der Brille** und **nicht von oben**: Am Bildschirm setzt das Spiel
   * die Kamera selbst, und die Ansicht von oben hängt an keiner Kopfhöhe.
   */
  /**
   * **Weltbau in der Brille** (`core/buildFlight.ts`): abheben, wenn er an
   * ist und man in der Brille steht, und landen, sobald eines davon nicht
   * mehr stimmt — auch beim Zuschauen, das das Gestell selbst trägt.
   */
  private syncFlight(presenting: boolean): void {
    const wanted = buildFlight() && presenting && !this.spectating;
    if (wanted !== this.rig.flying) {
      if (wanted) this.rig.startFlight(BUILD_SCALE);
      else this.rig.endFlight();
    }
    // **Die Nahebene schrumpft mit** — die Brille rechnet sie in Metern des
    // Gestells, und das ist im Weltbau zehnmal so groß: Aus 5 cm wurden
    // 50 cm Welt, und wer sich über ein Möbel beugte, sah es verschwinden.
    // Die Fernebene geht im selben Maß zurück, damit die Tiefe so fein
    // aufgelöst bleibt wie am Boden (und reicht dann immer noch 700 m weit).
    // Je Bild nachgesehen, weil das Gestell im Skalier-Flug sein Maß ändert
    // (`PlayerRig.flightScales`).
    const scale = this.rig.flying ? this.rig.scale.x : 1;
    if (this.camera.near === CAMERA_NEAR / scale) return;
    this.camera.near = CAMERA_NEAR / scale;
    this.camera.far = CAMERA_FAR / scale;
    this.camera.updateProjectionMatrix();
  }

  private fitEyes(presenting: boolean): void {
    this.rig.eyeScale = presenting && !this.topDown ? this.xrEyeScale : 1;
  }

  /**
   * Wie hoch der Spieler steht und wie hoch er sitzt.
   *
   * Der Ausgleich für den Sessel hing lange an einer einzigen getippten Zahl —
   * 1,65 m für alle. Man merkt das nicht am Horizont, sondern am Tisch: ein
   * echter Schreibtisch mit 78 cm passt dann nicht auf einen virtuellen, der
   * auf 78 cm steht, weil der Boden unter dem Spieler um die Differenz falsch
   * liegt. Also zwei eigene Zahlen — und weil eine Augenhöhe etwas ist, das
   * die Brille besser weiß als der Mensch darin, gibt es zu jeder ein
   * **Jetzt messen**: hinstellen, drücken, fertig.
   *
   * **Die dritte Zahl misst niemand** — sie ist ein Wunsch und kein Körpermaß:
   * aus welcher Höhe man in der **Küche** schauen will. Die Küche ist mit
   * Absicht klein gebaut (`core/kitchenFit.ts`), und wer dort mit seinen
   * echten 1,65 m steht, schaut auf eine Puppenstube herab. Deshalb steht sie
   * ohne *Jetzt messen* hier — die Brille kann zu ihr nichts beitragen — und
   * mit einem eigenen, engeren Bereich (`KITCHEN_EYE_RANGE`).
   */
  private eyeMenu(): MenuEntry {
    const rig = this.rig;
    const accent = 0x5ee0a0;
    /** Die rohe Kopfhöhe der Brille über dem Zimmerboden, in Zentimetern. */
    const measured = (): number => Math.round(rig.camera.position.y * 100);
    const apply = (): void => {
      rig.seatHeight = seatedLift();
      rig.flatEyeHeight = eyeHeights().stand / 100;
      this.menuDirty = true;
    };

    /** Eine Raste in Fünferschritten — mit dem Bereich, der zu ihr gehört. */
    const knob = (
      key: keyof ReturnType<typeof eyeHeights>,
      title: string,
      sub: string,
      range: { min: number; max: number } = EYE_RANGE,
    ): MenuEntry => ({
      id: `move:eye-${key}`,
      label: `${title}: ${eyeHeights()[key]} cm`,
      sub: `${sub} · ${range.min} bis ${range.max} cm · +5 pro Druck`,
      icon: 'settings',
      accent,
      run: () => {
        const now = eyeHeights()[key];
        // Oben angekommen wieder unten anfangen: eine Raste, die am Ende
        // stehen bleibt, lässt einen die ganze Reihe rückwärts suchen.
        const next = now + 5 > range.max ? range.min : now + 5;
        const values = saveEyeHeights({ [key]: next });
        apply();
        this.notify(`${title}: ${values[key]} cm`);
      },
    });

    const step = (key: 'stand' | 'sit', title: string, sub: string): MenuEntry[] => [
      knob(key, title, sub),
      {
        id: `move:eye-${key}-measure`,
        label: `${title} jetzt messen`,
        sub: this.renderer.xr.isPresenting
          ? `Die Brille sagt gerade ${measured()} cm`
          : 'Geht nur mit aufgesetzter Brille',
        icon: 'reset',
        accent: 0x9fe3ff,
        run: () => {
          if (!this.renderer.xr.isPresenting) {
            this.notify('Dafür muss die Brille auf sein');
            return;
          }
          const values = saveEyeHeights({ [key]: measured() });
          apply();
          this.notify(`${title}: ${values[key]} cm gemessen`);
        },
      },
    ];

    return {
      id: 'move:eyes',
      label: 'Augenhöhe',
      sub: `Stehend ${eyeHeights().stand} cm · sitzend ${eyeHeights().sit} cm · Brille ${eyeHeights().kitchen} cm`,
      icon: 'settings',
      accent,
      children: [
        ...step('stand', 'Stehend', 'Augen über dem Zimmerboden, aufrecht'),
        ...step('sit', 'Sitzend', 'Dasselbe im Sessel'),
        knob(
          'kitchen',
          'In der Brille',
          'Worauf die Sicht in jeder Welt gestaucht wird',
          KITCHEN_EYE_RANGE,
        ),
        {
          id: 'move:eye-reset',
          label: 'Augenhöhen zurücksetzen',
          sub: `Zurück auf ${DEFAULT_EYES.stand}, ${DEFAULT_EYES.sit} und ${DEFAULT_EYES.kitchen} cm`,
          icon: 'reset',
          accent: 0xffc857,
          run: () => {
            saveEyeHeights({ ...DEFAULT_EYES });
            apply();
            this.notify('Augenhöhen zurückgesetzt');
          },
        },
      ],
    };
  }

  /**
   * **Aussehen** — was die anderen von einem sehen.
   *
   * Sie steht neben *Bewegung* und *Grafik* und aus demselben Grund: Eine
   * Figur gehört dem Spieler und keiner Welt. Wer im Hub eine Kochmütze
   * aufsetzt, trägt sie im Gokart auch, und alle im Raum sehen sie
   * (`net/NetSession.ts`).
   *
   * **Drei Zeilen, jede schaltet im Kreis** — Figur, Hut und Kopf. Bis Oktober 2026
   * waren es Kopf, Hut und Körper des Kochs; den gibt es als Wahl nicht mehr.
   * Was gewählt ist, steht im Untertitel, und in aller Kürze noch einmal unter
   * der Überschrift (`appearanceSummary`). Am Schirm steht dasselbe als
   * Kacheln unter dem Reiter _Inventar_ (`ui/outfitMenu.ts`).
   */
  private appearanceMenu(): MenuEntry {
    const accent = 0x5ee0a0;
    const look = appearance();

    const cycle = (id: string, label: string, sub: string, step: () => string): MenuEntry => ({
      id,
      label,
      sub,
      icon: 'npc',
      accent,
      run: () => {
        const chosen = step();
        this.menuDirty = true;
        this.notify(`${label}: ${chosen}`);
      },
    });

    return {
      id: 'look',
      label: 'Aussehen',
      sub: appearanceSummary(look),
      icon: 'npc',
      accent,
      children: [
        // Kopf und Jacke gehörten dem Koch, und den gibt es als Wahl nicht
        // mehr (`avatarFigures.FIGURE_CHEF`) — geschaltet wird die Figur.
        cycle('look:figure', 'Figur', figureLabel(look.figure), () => {
          const at = FIGURE_PRESETS.findIndex((kind) => kind.path === look.figure);
          const figure = FIGURE_PRESETS[(at + 1) % FIGURE_PRESETS.length]!;
          saveAppearance({ figure: figure.path });
          return figure.label;
        }),
        cycle('look:hat', 'Hut', HEADGEAR_SUBS[look.hat], () => {
          const hat = nextHeadgear(look.hat);
          saveAppearance({ hat });
          return HEADGEAR_LABELS[hat];
        }),
        // Der Kopf einer anderen Figur, getrennt vom Hut (`figureParts`).
        cycle('look:face', 'Kopf', FACE_SUBS[look.face], () => {
          const at = FACE_KINDS.indexOf(look.face);
          const face = FACE_KINDS[(at + 1) % FACE_KINDS.length]!;
          saveAppearance({ face });
          return FACE_LABELS[face];
        }),
      ],
    };
  }

  /**
   * **Was auf dem Kopf sitzt** — die Einstellung, oder was eine Welt darüber
   * gelegt hat (`WorldContext.wear`).
   *
   * Ein Ort und nicht zwei: Der eigene Körper trägt es (sichtbar im Spiegel und
   * durch ein Portal), und dieselbe Sorte geht als Ansage an alle im Raum. Wer
   * das an zwei Stellen setzte, hätte irgendwann einen Spieler mit zwei
   * verschiedenen Hüten, je nachdem, wen man fragt.
   */
  /**
   * **_Aussehen_ aufmachen** — je Ansicht auf einem anderen Weg
   * (`WorldContext.openOutfit`; die Garderobe, `worlds/elements/coatRack.ts`).
   *
   * Am Bildschirm ist es die Seite _Aussehen_ unter dem Reiter _Inventar_,
   * mit der Figur daneben (`ui/outfitMenu.ts`) — derselbe Weg wie über
   * _Aussehen anpassen_ an der Figur. **In der Brille dieselbe Seite** auf
   * dem Bildschirm vor einem, die Figur als kleines Modell in der Spalte
   * rechts (`ui/XRPlayerCard.ts`) — kein zweiter Renderer. Vorher sprang die
   * Brille auf drei Zeilen unter den Einstellungen; gewünscht: _„soll wie im
   * web auch der charakter rechts weiterhin angezeigt werden"_.
   */
  private openOutfit(page = OUTFIT_PAGE): void {
    if (!this.world) return;
    // Die Seite gibt es erst im frischen Baum (`inventoryEntry`).
    if (this.menuDirty) this.refreshMenu();
    this.gameMenu.openSubmenu(page);
  }

  /**
   * **_Verbindung_ aufmachen** (`WorldContext.openNetwork`) — dieselbe Seite
   * wie im Reiter _Zusammen_, am Bildschirm und in der Brille.
   */
  private openNetwork(): void {
    this.openMenuAt('net');
  }

  /** Eine Seite des Menüs nach ihrer Id (`WorldContext.openMenu`). */
  private openMenuAt(id: string, options: { bare?: boolean } = {}): void {
    if (!this.world) return;
    if (this.menuDirty) this.refreshMenu();
    this.gameMenu.openSubmenu(id, options);
  }

  /**
   * **_Halten einstellen_ aufmachen** (`ui/HoldMenu.ts`) — nur am Schirm; in
   * der Brille gibt es die Detailseite, von der aus man hierher kommt, gar
   * nicht. Das Menü geht dafür zu (seine Detailseite hält sonst einen zweiten
   * WebGL-Kontext offen) und beim Schließen an derselben Stelle wieder auf.
   */
  private openHoldEditor(subject: HoldSubject): void {
    if (this.renderer.xr.isPresenting) return;
    this.holdReopens = this.pageMenu.isOpen;
    this.pageMenu.toggle(false);
    this.holdMenu.show(subject);
  }

  private wear(kind: HeadgearKind | null): void {
    this.worn = kind;
    this.applyAppearance();
  }

  private dress(figure: string | null): void {
    this.dressed = figure;
    this.applyAppearance();
  }

  private applyAppearance(): void {
    const own = appearance();
    const look = { ...own, hat: this.worn ?? own.hat, figure: this.dressed ?? own.figure };
    this.avatar.setLook(look);
    this.lookHat = look.hat;
    const known = this.net.look;
    if (
      known.hat === look.hat &&
      known.head === look.head &&
      known.body === look.body &&
      known.figure === look.figure &&
      known.face === look.face
    ) {
      return;
    }
    this.net.look = look;
    // Das Aussehen steht in der Vorstellung und nicht in der Pose: einmal
    // ansagen reicht, zwanzigmal in der Sekunde wäre Unfug.
    this.net.announce();
  }

  /**
   * **Ton** — drei Schalter unter _Einstellungen_: alles, nur die Musik, nur
   * die Effekte (`core/audioSettings.ts`). Sie wirken sofort auf die Schienen
   * des gemeinsamen Kontexts (`Audio.applyAudioSettings`) und gelten, wie die
   * Grafik, für das Gerät und nicht für die Welt.
   */
  private audioMenu(): MenuEntry {
    const accent = 0xff8fb8;
    const settings = audioSettings();
    const toggle = (key: 'sound' | 'music' | 'effects', on: string, off: string): (() => void) => {
      return () => {
        const next = saveAudioSettings({ [key]: !audioSettings()[key] });
        applyAudioSettings(next);
        this.notify(next[key] ? on : off);
        this.menuDirty = true;
      };
    };
    return {
      id: 'audio',
      label: 'Ton',
      sub: audioSummary(settings),
      icon: 'settings',
      accent,
      children: [
        {
          id: 'audio:sound',
          label: 'Ton',
          sub: 'Alles, was klingt — auch die Stimmen der anderen',
          icon: 'settings',
          accent,
          checked: settings.sound,
          run: toggle('sound', 'Ton an', 'Ton aus'),
        },
        {
          id: 'audio:music',
          label: 'Musik',
          sub: 'Das Radio und alles, was sonst Musik ist',
          ...(settings.sound ? {} : { caption: 'Solange der Ton aus ist, bleibt es still' }),
          icon: 'settings',
          accent,
          checked: settings.music,
          run: toggle('music', 'Musik an', 'Musik aus'),
        },
        {
          id: 'audio:effects',
          label: 'Effekte',
          sub: 'Schüsse, Schritte, Küche, Türen, Knöpfe',
          ...(settings.sound ? {} : { caption: 'Solange der Ton aus ist, bleibt es still' }),
          icon: 'settings',
          accent,
          checked: settings.effects,
          run: toggle('effects', 'Effekte an', 'Effekte aus'),
        },
      ],
    };
  }

  /**
   * **Grafik** — die experimentelle Seite.
   *
   * Sie steht hier oben neben *Bewegung* und nicht in den Einstellungen einer
   * Welt, und zwar aus demselben Grund: Eine Welt darf den Boden unter dem
   * Spieler ändern, nie aber seine Augen. Wer im Hub die Schatten ausschaltet,
   * will es im Gokart genauso — und der Hub hat gar keine Weltmenüs, in die
   * eine Grafikeinstellung passte. Was jede Zeile anstellt, steht in
   * `core/graphicsSettings.ts`.
   */
  private graphicsMenu(): MenuEntry {
    const accent = 0xb98bff;
    const settings = graphics();
    // **Die Bildrate steht im Menü** — auch in der Brille, wo das F3-Feld
    // unsichtbar ist. Die Zeile wird alle halbe Sekunde nachgeschrieben,
    // solange das Menü offen ist (`frame`), ohne das ganze Menü neu zu bauen.
    this.fpsEntry = {
      id: 'gfx:fps',
      label: fpsLabel(this.frameStats.latest, this.gpuMs),
      // Mit offenem Menü misst die Brille ein anderes Bild (ohne Foveated
      // Rendering, `GraphicsQuality.setMenuOpen`) — beim Spielen zeigt das
      // Schild unten im Blick die echte Zahl (`xrStatsBadge.ts`).
      sub: 'Mittel der letzten halben Sekunde · CPU: JavaScript samt Zeichenbefehlen · GPU: Grafikkarte, wo die Brille es misst · beim Spielen unten links im Blick',
      icon: 'settings',
      accent: 0x6f7d99,
    };

    return {
      id: 'gfx',
      label: 'Grafik',
      sub: graphicsSummary(settings),
      icon: 'palette',
      accent,
      // Experimentell und als solches beschriftet: Was auf einer Quest 2 noch
      // flüssig ist, weiß niemand vorher, und der Renderer ist ein Versuch.
      badge: 'EXP',
      children: [
        {
          id: 'gfx:view',
          label: 'Spiel-Sicht',
          sub: this.renderer.xr.isPresenting ? 'VR' : SCREEN_VIEW_LABELS[this.view],
          caption: 'VR, aus den Augen oder von oben',
          icon: 'worlds',
          accent: 0x9fe3ff,
          run: () => this.openViewMenu(),
        },
        this.fpsEntry,
        {
          id: 'gfx:fps-hud',
          label: 'Bildrate im Bild',
          sub: 'Das kleine Feld oben rechts, auch am Telefon',
          caption: 'Am Schreibtisch auch mit F3',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.showFps,
          run: () => {
            const next = saveGraphics({ showFps: !graphics().showFps });
            this.frameStats.visible = next.showFps;
            this.menuDirty = true;
          },
        },
        {
          id: 'gfx:sky',
          label: 'Himmel',
          sub: 'Die Himmelskuppel der Welt · aus: in der Brille der eigene Raum',
          caption: 'Auch im Hexland-Menü',
          icon: 'settings',
          accent: 0x9fd0ff,
          checked: settings.sky,
          run: () => {
            saveGraphics({ sky: !graphics().sky });
            this.menuDirty = true;
          },
        },
        {
          id: 'gfx:controllers',
          label: 'Controller einblenden',
          sub: 'Die echten Quest-Controller unter den Händen — zum Vergleichen',
          caption: 'Nur in der Brille',
          icon: 'controller',
          accent: 0x6f7d99,
          checked: settings.showControllers,
          run: () => {
            const next = saveGraphics({ showControllers: !graphics().showControllers });
            this.handVisuals.showControllers = next.showControllers;
            this.menuDirty = true;
          },
        },
        {
          // **Wo man steht, als Zahl** — `core/positionHud.ts`. Das Feld
          // oben links unter dem Menüknopf; mit Metern, Kachel, Ebene und der
          // Adresse `?at=…`, die genau dorthin führt.
          id: 'gfx:position',
          label: 'Position zeigen',
          sub: 'x, z und Höhe in Metern · Kachel, Ebene und ?at=-Adresse',
          caption: 'Oben links · am Schirm und auf dem Telefon',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.showPosition,
          run: () => {
            const next = saveGraphics({ showPosition: !graphics().showPosition });
            this.positionHud.visible = next.showPosition;
            this.menuDirty = true;
          },
        },
        {
          // **Die Gitterlinien der eigenen Ebene** — gezeichnet von
          // `worlds/grid/GridWorld.ts`, und nur dort: Eine Welt ohne Kacheln
          // hat keine Kanten zu zeigen, und das Häkchen bleibt dort ohne
          // Wirkung, statt eine zweite Erklärung zu brauchen.
          id: 'gfx:grid-lines',
          label: 'Gitterlinien',
          sub: 'Die Kacheln der Ebene, auf der du stehst',
          caption: 'Hilft beim Bauen — in Welten ohne Gitter passiert nichts',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.gridLines,
          run: () => {
            saveGraphics({ gridLines: !graphics().gridLines });
            this.menuDirty = true;
          },
        },
        {
          // **Die Felder, auf denen die Figuren logisch stehen** — gezeichnet
          // von `worlds/grid/footprintView.ts`, in den Welten auf dem Gitter.
          id: 'gfx:cell-footprints',
          label: 'Belegte Felder',
          sub: 'Jede halbe Kachel auf dem Boden · grün frei, rot belegt, Pfeile an Treppen · dazu 2×2 unter jeder Figur',
          caption: 'Werkstattansicht — in Welten ohne Gitter passiert nichts',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.cellFootprints,
          run: () => {
            saveGraphics({ cellFootprints: !graphics().cellFootprints });
            this.menuDirty = true;
          },
        },
        {
          // **Die Umrisse der Physik** — gezeichnet von
          // `physics/HitboxView.ts`, in jeder Welt, die Physik hat. Sie liegen
          // ohne Tiefenprüfung über allem: Ein Umriss, den das Möbel verdeckt,
          // zu dem er gehört, beantwortet keine Frage.
          id: 'gfx:hitboxes',
          label: 'Hitboxen (3D)',
          sub: 'Die Körper der Physik als Drahtgitter · mit dem Kreis um den Spieler',
          caption: 'Liegt über allem · Werkstattansicht, kostet Bildrate',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.hitBoxes,
          run: () => {
            const next = saveGraphics({ hitBoxes: !graphics().hitBoxes });
            this.menuDirty = true;
            this.notify(next.hitBoxes ? 'Hitboxen (3D) an' : 'Hitboxen (3D) aus');
          },
        },
        {
          // **Die Zellen des Gitters** — gezeichnet von
          // `worlds/grid/cellHitboxView.ts`: rot belegt, grün frei, rote
          // Linien für geschlossene Kanten. Das, woran Spieler und NPCs
          // wirklich hängen bleiben, seit Wände nur noch über das Gitter
          // blocken. Steht als einzige Werkstattansicht im Grafik-Menü selbst
          // (`ui/menuGroups.ts`).
          id: 'gfx:grid-hitboxes',
          label: 'Hitboxen (2D-Gitter)',
          sub: 'Bodenkacheln der Etage · rot belegt, grün frei · rote Linie auf dem Boden: Wand · Pfeile an Treppen',
          caption: 'Liegt über allem · Werkstattansicht — in Welten ohne Gitter passiert nichts',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.gridHitBoxes,
          run: () => {
            const next = saveGraphics({ gridHitBoxes: !graphics().gridHitBoxes });
            this.menuDirty = true;
            this.notify(next.gridHitBoxes ? 'Hitboxen (2D) an' : 'Hitboxen (2D) aus');
          },
        },
        {
          // **Was das Wand-Ghosting sieht** — gezeichnet von
          // `worlds/grid/ghostView.ts`, von oben und in jeder Gitterwelt. Gelb
          // kann verdecken, rot ist gerade durchsichtig, weiß ist die Spalte
          // der Figur, in der gefragt wird.
          id: 'gfx:ghost-boxes',
          label: 'Ghosting zeigen',
          sub: 'Von oben: welche Wände durchsichtig werden können (gelb) und sind (rot)',
          caption: 'Liegt über allem · Werkstattansicht, nur in der Ansicht von oben',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.ghostBoxes,
          run: () => {
            const next = saveGraphics({ ghostBoxes: !graphics().ghostBoxes });
            this.menuDirty = true;
            this.notify(next.ghostBoxes ? 'Ghosting zeigen an' : 'Ghosting zeigen aus');
          },
        },
        {
          // **Die Figur ist von oben nie verdeckt** (`core/occluderGhost.ts`,
          // gerufen von `TopDownCamera.cut`): Was zwischen ihr und der Kamera
          // steht, wird durchsichtig — in jeder Welt. Ab Werk an.
          id: 'gfx:figure-ghost',
          label: 'Figur nie verdeckt',
          sub: 'Von oben: was vor der Figur steht, wird durchsichtig · Baumkronen, Regale, Dächer',
          caption: 'Nur in der Ansicht von oben',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.figureGhost,
          run: () => {
            const next = saveGraphics({ figureGhost: !graphics().figureGhost });
            this.menuDirty = true;
            this.notify(next.figureGhost ? 'Figur nie verdeckt an' : 'Figur nie verdeckt aus');
          },
        },
        {
          // **Die unsichtbaren Griffe** — gezeichnet von `core/handleView.ts`,
          // überall dort, wo ein Ding welche angemeldet hat
          // (`core/grabHandles.ts`). Ein Werkzeug zum Einmessen: Man sieht, wo
          // die Hand andockt, und erst dann lässt sich eine Zahl beurteilen.
          id: 'gfx:handles',
          label: 'Griffe zeigen',
          sub: 'Die unsichtbaren Griffstellen als Achsenkreuz · Pfannenstiel, Tellerrand, Feuerlöscher',
          caption: 'Zum Einmessen · ab Werk aus',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.showHandles,
          run: () => {
            const next = saveGraphics({ showHandles: !graphics().showHandles });
            this.menuDirty = true;
            this.notify(next.showHandles ? 'Griffe sichtbar' : 'Griffe unsichtbar');
          },
        },
        {
          // **Wohin die Brille schaut** — `core/playerGuides.ts`: das
          // Blickfeld einer Quest 3 als gerundeter Kegel am Kopf, aus dem
          // eingestellten Rand (`core/questView.ts`), und die beiden Augen.
          id: 'gfx:vr-frustum',
          label: 'Quest-3-Blickfeld',
          sub: 'Der eingestellte Rand als runder Kegel am Kopf · mit beiden Augen',
          caption: 'Von oben, im Spiegel und durchs Portal zu sehen · ab Werk aus',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.showVrFrustum,
          run: () => {
            const next = saveGraphics({ showVrFrustum: !graphics().showVrFrustum });
            this.menuDirty = true;
            this.notify(next.showVrFrustum ? 'Quest-3-Blickfeld an' : 'Quest-3-Blickfeld aus');
          },
        },
        {
          // **Was der Spieler sieht, von oben** — `core/playerGuides.ts`: ein
          // Licht vom Kopf aus, so weit wie das Sichtfeld der Quest 3, wie
          // eine schwache Taschenlampe.
          id: 'gfx:highlight-view',
          label: 'Sichtfeld hervorheben',
          sub: 'Hellt auf, was der Spieler mit der Quest 3 sehen würde',
          caption: 'Von oben, im Spiegel und durchs Portal zu sehen · ab Werk aus',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.highlightView,
          run: () => {
            const next = saveGraphics({ highlightView: !graphics().highlightView });
            this.menuDirty = true;
            this.notify(next.highlightView ? 'Sichtfeld hervorgehoben' : 'Sichtfeld normal');
          },
        },
        {
          // **Der Mensch als Boxen** — `core/playerGuides.ts`: in echter
          // Augenhöhe, mit Gürtelband, die Hände fast auf dem Boden.
          id: 'gfx:body-model',
          label: 'Mensch als Boxen',
          sub: 'Kopf, Rumpf, Arme, Beine in echter Augenhöhe · Gürtel orange',
          caption: 'Von oben, im Spiegel und durchs Portal zu sehen · ab Werk aus',
          icon: 'settings',
          accent: 0x6f7d99,
          checked: settings.showBodyModel,
          run: () => {
            const next = saveGraphics({ showBodyModel: !graphics().showBodyModel });
            this.menuDirty = true;
            this.notify(next.showBodyModel ? 'Mensch als Boxen an' : 'Mensch als Boxen aus');
          },
        },
        // **Wie die Info-Ansichten zeichnen** — ein Optionsfeld je Ansicht,
        // überall dasselbe (`ui/infoViewMenu.ts`). Eine Zeile hier, damit ein
        // neues Hauptmenü sie mit einem Griff woanders einhängen kann.
        infoViewsMenu((message) => {
          this.menuDirty = true;
          this.notify(message);
        }),
        this.tiltMenu(accent),
        {
          // **Was mit den Wänden des eigenen Raums passiert** — von oben
          // (`worlds/grid/roomWalls.ts`, `wallCut.ts`): durchsichtig (ab
          // Werk) oder abgeschnitten wie in den Sims.
          id: 'gfx:walls',
          label: `Wände vorn: ${WALL_OCCLUSION_LABELS[settings.wallOcclusion]}`,
          sub: WALL_OCCLUSION_SUBS[settings.wallOcclusion],
          caption:
            'Durchsichtig ↔ Sims · nur Wände im eigenen Raum, ohne obere Außen- und Seitenwände',
          icon: 'settings',
          accent,
          run: () => {
            const next = saveGraphics({
              wallOcclusion: nextWallOcclusion(graphics().wallOcclusion),
            });
            this.menuDirty = true;
            this.notify(`Wände vorn: ${WALL_OCCLUSION_LABELS[next.wallOcclusion]}`);
          },
        },
        {
          // **Der Schalter, den der Besitzer wollte**: Schatten wie in
          // Overcooked, ohne dafür die ganze Zeichnung dazuzunehmen. Er steht
          // über dem Modus, weil er der ist, an dem man wirklich dreht —
          // hinauf für das Bild, hinunter für die Bildrate.
          //
          // **Seit dem Kreis zwei Werte**: Aus und Einfach (Kreis). Die echte
          // Schattenkarte der Sonne (`full`) steht darunter als eigene Zeile
          // und wird von `ui/menuGroups.ts` in die Werkstatt geholt.
          id: 'gfx:shadows',
          label: `Schatten: ${SHADOW_MODE_LABELS[settings.shadows]}`,
          sub: SHADOW_MODE_SUBS[settings.shadows],
          caption: 'Aus ↔ Einfach (Kreis) · der erste Regler, wenn die Bildrate klemmt',
          icon: 'settings',
          accent,
          run: () => {
            const next = saveGraphics({ shadows: nextShadowMode(graphics().shadows) });
            this.menuDirty = true;
            this.notify(`Schatten: ${SHADOW_MODE_LABELS[next.shadows]}`);
          },
        },
        {
          // Die alten, echten Schattenkarten der Sonne — nur noch zum
          // Vergleichen, deshalb in der Werkstatt (`MENU_PLACEMENT`).
          id: 'gfx:shadows-full',
          label: 'Schatten voll (Schattenkarten)',
          sub: SHADOW_MODE_SUBS.full,
          caption: 'Werkstatt · aus heißt zurück zum Kreis',
          icon: 'settings',
          accent,
          checked: settings.shadows === 'full',
          run: () => {
            const next = saveGraphics({
              shadows: graphics().shadows === 'full' ? 'simple' : 'full',
            });
            this.menuDirty = true;
            this.notify(`Schatten: ${SHADOW_MODE_LABELS[next.shadows]}`);
          },
        },
        {
          // **Die Etagen darunter unscharf** — `core/levelBlur.ts`. Gewünscht,
          // _„um den Höhen-/Ebenen-Effekt besser zu zeigen"_.
          id: 'gfx:level-blur',
          label: 'Blur: untere Stockwerke',
          sub: 'Von oben: was unter deiner Etage liegt, verschwimmt mit der Tiefe',
          caption: 'Nur in der Ansicht von oben und ab der ersten Etage · kostet einen Durchgang',
          icon: 'settings',
          accent,
          checked: settings.levelBlur,
          run: () => {
            const next = saveGraphics({ levelBlur: !graphics().levelBlur });
            this.menuDirty = true;
            this.notify(next.levelBlur ? 'Untere Stockwerke unscharf' : 'Untere Stockwerke scharf');
          },
        },
        {
          // **Und die Etagen darüber** — dasselbe Bild, nach oben gespiegelt.
          // Von oben sieht man sie nur, wo nicht aufgeschnitten wird.
          id: 'gfx:level-blur-above',
          label: 'Blur: obere Stockwerke',
          sub: 'Von oben: was über deiner Etage steht, verschwimmt',
          caption: 'Zu sehen draußen im Hausbau oder mit ⌂ Außen in der Ebenen-Leiste',
          icon: 'settings',
          accent,
          checked: settings.levelBlurAbove,
          run: () => {
            const next = saveGraphics({ levelBlurAbove: !graphics().levelBlurAbove });
            this.menuDirty = true;
            this.notify(
              next.levelBlurAbove ? 'Obere Stockwerke unscharf' : 'Obere Stockwerke scharf',
            );
          },
        },
        {
          // **Was man loslässt, fällt sichtbar** — `worlds/portal/dropFall.ts`.
          // Nur das Bild; wo es landet, steht sofort fest.
          id: 'gfx:drop-physics',
          label: 'Simulierte Physik-Optik',
          // Beim Bauen nie (`PortalWorld.building`): Dort wird hingestellt.
          sub: 'Beim Spielen: Losgelassenes fällt aus der Hand und kippt an seinen Platz · nie beim Bauen',
          caption: 'Nur das Bild · wo es steht, ist dasselbe wie ohne',
          icon: 'settings',
          accent,
          checked: settings.dropPhysics,
          run: () => {
            const next = saveGraphics({ dropPhysics: !graphics().dropPhysics });
            this.menuDirty = true;
            this.notify(next.dropPhysics ? 'Physik-Optik an' : 'Physik-Optik aus');
          },
        },
        this.weatherMenu(accent),
        this.animationMenu(accent),
        this.visorMenu(accent),
        ...this.povMenu(accent),
        {
          // **Welcher Renderer zeichnet** (`core/rendererKind.ts`). Ein
          // Renderer lässt sich nicht im laufenden Bild tauschen — die Zeile
          // speichert die Wahl und lädt die Seite neu; eine VR-Sitzung endet
          // dabei. Gewünscht: _„Kannst du in Einstellungen es Einbauen dass
          // ich wechseln kann dazwischen"_.
          id: 'gfx:renderer',
          label: `Renderer: ${RENDERER_LABELS[activeRenderer()]}`,
          sub: RENDERER_SUBS[activeRenderer()],
          caption: 'WebGL ↔ Multiview · lädt die Seite neu, eine VR-Sitzung endet',
          icon: 'sphere',
          accent,
          run: () => {
            const next = activeRenderer() === 'webgl' ? 'webgpu' : 'webgl';
            saveGraphics({ renderer: next });
            this.notify(`Renderer: ${RENDERER_LABELS[next]} · lädt neu …`);
            // `?renderer=` in der Adresse ginge vor — also fort damit.
            const url = new URL(location.href);
            url.searchParams.delete('renderer');
            setTimeout(() => location.replace(url.toString()), 400);
          },
        },
        {
          id: 'gfx:xr-scale',
          label: `Brille: Auflösung ${XR_SCALE_LABELS[settings.xrScale]}`,
          sub: XR_SCALE_SUBS[settings.xrScale],
          caption: 'Voll → Mittel → Flüssig · gilt ab der nächsten VR-Sitzung, nur in der Brille',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({ xrScale: nextXrScale(graphics().xrScale) });
            this.menuDirty = true;
            this.notify(
              `Brille: Auflösung ${XR_SCALE_LABELS[next.xrScale]} · ab der nächsten Sitzung`,
            );
          },
        },
        {
          // **Die Bildwiederholrate der Brille** (`GraphicsSettings.xrRate`) —
          // gilt sofort, auch mitten in der Sitzung (`GraphicsQuality.applyRate`).
          id: 'gfx:xr-rate',
          label: `Brille: Bildwiederholrate ${XR_RATE_LABELS[settings.xrRate]}`,
          // Und womit sie gerade wirklich läuft — eine Brille, die 120 Hz
          // nicht kann oder nicht freigegeben hat, bleibt darunter.
          sub: `${XR_RATE_SUBS[settings.xrRate]}${runningRate(this.renderer)}`,
          caption: '120 → 90 → 72 Hz → wie die Brille will · nur in der Brille',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({ xrRate: nextXrRate(graphics().xrRate) });
            this.menuDirty = true;
            this.notify(`Brille: Bildwiederholrate ${XR_RATE_LABELS[next.xrRate]}`);
          },
        },
        {
          // **Die Hilfetipps** — dieselbe Einstellung wie _Steuerung & Hilfe →
          // Eingaben → Tastenhilfe_ (`hintsOn`), nur noch einmal dort, wo man
          // nach „was steht da im Bild" sucht. Gewünscht: _„menü einstellungen:
          // grafik: hilfetipps ausblenden"_. Auch in der Brille: Dort schaltet
          // sie die Beschriftung am Controller (`ui/XRGuide.ts`).
          id: 'gfx:hints',
          label: 'Hilfetipps',
          sub: this.renderer.xr.isPresenting
            ? 'Am Controller: die zwei, drei Knöpfe, die hier zählen'
            : 'Unten im Bild: welcher Knopf gerade was tut',
          caption: 'Dieselbe Zeile wie Eingaben → Tastenhilfe',
          icon: 'controller',
          accent,
          checked: hintsOn(),
          run: () => {
            setHintsOn(!hintsOn());
            this.notify(`Hilfetipps ${hintsOn() ? 'an' : 'aus'}`);
            this.menuDirty = true;
          },
        },
        // **Nur am Schirm**: Stöcke auf dem Glas und Vollbild gibt es in der
        // Brille nicht — am Handgelenk wären es zwei Zeilen, die nichts tun
        // (beim Prüfen des Handgelenkmenüs aufgefallen, wie die Links in
        // einen neuen Tab unter _Steuerung & Hilfe_).
        ...(this.renderer.xr.isPresenting
          ? []
          : [
              {
                // **Wann die Stöcke auf dem Glas liegen** (`index.html`,
                // `#touch`). Die Zeile stellt nur die Frage; die Antwort
                // rechnet `core/screenPads.ts`, und angewendet wird sie in
                // `main.ts` — auch sofort, denn `saveGraphics` sagt allen
                // Bescheid, die zuhören.
                id: 'gfx:screen-pads',
                label: `Bildschirm-Steuerung: ${SCREEN_PADS_LABELS[settings.screenPads]}`,
                sub: SCREEN_PADS_SUBS[settings.screenPads],
                caption: 'Automatisch → An → Aus · in der Brille und in eigenen Welten nie',
                icon: 'settings' as const,
                accent,
                run: () => {
                  const next = saveGraphics({
                    screenPads: nextScreenPads(graphics().screenPads),
                  });
                  this.menuDirty = true;
                  this.notify(`Bildschirm-Steuerung: ${SCREEN_PADS_LABELS[next.screenPads]}`);
                },
              },
              ...this.fullscreenRow(accent),
            ]),
        {
          id: 'gfx:reset',
          label: 'Standard',
          sub: 'Alle Grafik-Einstellungen zurücksetzen · das Bild, das dieses Projekt immer hatte',
          icon: 'reset',
          accent: 0xffc857,
          run: () => {
            clearGraphics();
            this.menuDirty = true;
            this.notify('Grafik zurückgesetzt');
          },
        },
      ],
    };
  }

  /**
   * **Animationen** — eine Seite unter _Grafik_, und inzwischen stehen zwei
   * Bewegungen darauf.
   *
   * Eine eigene Seite und nicht zwei weitere Zeilen im Grafik-Menü, und das
   * ist Absicht: Die Zeilen darüber beantworten alle dieselbe Frage — was
   * kostet das Bild, und was zeigt es. Wie sich eine **Figur** bewegt, ist
   * eine andere, und sie wird nicht bei einer bleiben. Wer sie hier
   * hereinbringt, hängt sie an diese Seite und nicht an das Ende einer Liste,
   * die dann keine mehr ist.
   *
   * **Squishy Movement** ist die erste: Die Figur staucht und streckt sich
   * beim Laufen (`core/squish.ts`). Darunter **zwei** Faktoren, die im Kreis
   * schalten — **Stärke** (wie weit) und **Tempo** (wie oft) —, denn wie viel
   * davon gut aussieht, ist Geschmack und keine Rechnung, und diese Frage
   * beantwortet man am besten, indem man einmal durchklickt und hinsieht.
   * Zwei Zeilen und nicht eine: Ein Regler, der beides zugleich stellt, kann
   * ein zu schnelles Federn nur kleiner machen und nicht langsamer.
   *
   * **Darunter dieselben drei Zeilen noch einmal, für das Stehen**: _Atmen im
   * Stehen_, Stärke, Tempo. Genau dieselbe Aufteilung, weil es genau dieselbe
   * Frage ist — nur eben an einer Figur, die gerade nichts tut. Und genau
   * deshalb sind es sechs Zeilen und nicht vier: Ein gemeinsamer Schalter für
   * beide Bewegungen nähme einem die Wahl, im Stand zu leben und beim Laufen
   * ruhig zu bleiben, und ein gemeinsamer Regler für die Stärke machte aus
   * „tief atmen" ein „wie ein Gummiball laufen".
   *
   * **Und alle vier Regler gehen dieselbe Leiter**: ×0,25 bis ×2 in
   * Vierteln, acht Drücke im Kreis (`core/graphicsSettings.SQUISH_SCALES`).
   * Vier Regler mit drei verschiedenen Leitern wären vier, die man einzeln
   * lernen muss.
   */
  /**
   * **Visier / Atem** — der Beschlag im immersiven Helm des Space Rangers
   * (`core/selfHelmet.ts`, `core/visorBreath.ts`, `core/visorFog.ts`).
   * Gewünscht: _„simuliere: visiere/atem (aus, leicht, stark, beschlagen)"_,
   * dazu _„atem_art: ganz flächig/realistisch"_. Zwei Zeilen, jede schaltet
   * im Kreis (die dritte, _Rechnerisch ↔ Bild_, ist weg: nur noch das Bild,
   * `core/visorFog.ts`); zu sehen nur mit
   * _Helm des Space Rangers · Immersiv_ aus den eigenen Augen.
   */
  /**
   * **VR-POV kalibrieren** (`core/PovCalibrator.ts`) — gewünscht: _„im menü
   * grafik (vr pov kalibrieren) […] beim anwählen will ich dann starten"_.
   * Die Zeile fängt sofort an und stellt das Menü auf die Seite dahinter
   * (`POV_PAGE`, ohne Kachel): Wer ☰ drückt, landet dort — _„in der mitte
   * beim menü auf schließen oder auf ‚konfig code anzeigen'"_.
   */
  private povMenu(accent: number): MenuEntry[] {
    const active = this.povCalibrator.active;
    const code = this.povCalibrator.code;
    return [
      {
        id: 'gfx:pov',
        label: 'VR-POV kalibrieren',
        sub: active
          ? 'Läuft · ☰ für Code und Schließen'
          : 'Rand (gelb) und sicherer Bereich (grün) einstellen, gespiegelt',
        caption: 'Linker Stick verschiebt, rechter wählt, A fügt hinzu, B löscht',
        icon: 'settings',
        accent,
        run: () => this.startPov(),
      },
      {
        id: POV_PAGE,
        label: 'VR-POV kalibrieren',
        sub: active ? 'Läuft' : 'Aus',
        icon: 'settings',
        accent,
        hidden: true,
        children: [
          active
            ? {
                id: 'gfx:pov-go',
                label: 'Weiter kalibrieren',
                sub: 'Menü zu, die Sticks gehören wieder den Punkten',
                icon: 'settings',
                accent,
                run: () => this.gameMenu.toggle(false),
              }
            : {
                id: 'gfx:pov-start',
                label: 'Kalibrieren starten',
                sub: 'Mit der zuletzt eingestellten Form',
                icon: 'settings',
                accent,
                run: () => this.startPov(),
              },
          {
            id: 'gfx:pov-code',
            label: this.povShowCode ? `Code: ${code}` : 'Konfig-Code anzeigen',
            sub: this.povShowCode
              ? 'Zum Abtippen und Weitergeben · lässt sich zurückrechnen'
              : 'Ein kurzer Code für die eingestellte Form',
            icon: 'settings',
            accent: 0xffe14a,
            run: () => {
              this.povShowCode = true;
              this.menuDirty = true;
              this.notify(`VR-POV-Code: ${this.povCalibrator.code}`);
            },
          },
          {
            id: 'gfx:pov-reset',
            label: 'Auf Vorgabe zurücksetzen',
            sub: 'Der eingestellte Rand der Quest 3 und die Ecke des sicheren Bereichs',
            icon: 'settings',
            accent,
            run: () => {
              this.povCalibrator.reset();
              this.povShowCode = false;
              this.menuDirty = true;
            },
          },
          ...(active
            ? [
                {
                  id: 'gfx:pov-close',
                  label: 'Schließen',
                  sub: 'Kalibrieren beenden · die Form bleibt gemerkt',
                  icon: 'settings' as const,
                  accent: 0xff6b6b,
                  run: () => {
                    this.povCalibrator.stop();
                    this.menuDirty = true;
                    this.gameMenu.toggle(false);
                    this.notify('VR-POV kalibrieren beendet');
                  },
                },
              ]
            : []),
        ],
      },
    ];
  }

  /** Kalibrieren anfangen, das Menü auf seine Seite stellen und zumachen. */
  private startPov(): void {
    this.povCalibrator.start(this.camera);
    this.povShowCode = false;
    this.menuDirty = true;
    this.refreshMenu();
    this.gameMenu.openSubmenu(POV_PAGE);
    this.gameMenu.toggle(false);
    this.notify('VR-POV kalibrieren · ☰ öffnet Code und Schließen');
  }

  /**
   * **Wetter** — Nebel, Tageszeit und Filter über dem fertigen Bild
   * (`core/weather.ts`). Gewünscht: _„eine Atmosphäre schaffen wie in den
   * beigefügten Bildern … als ‚Wetter' einfach bezeichnen? Nebel und Tageszeit
   * und Filter?"_ Drei Zeilen, die je weiterschalten, eine Abkürzung zum Bild
   * (_Spukstadt_) und eine zurück auf klar.
   */
  /**
   * **Sichtweite im Nebel** — eine Seite mit ±5 m, wie der Blickwinkel von
   * oben. Gewünscht: _„Ggf etwas weiter als 11m auch ggf. zum einstellen +-m
   * Nebel. Default bei Nebel 20m"_.
   */
  private fogRangeMenu(accent: number, changed: (message: string) => void): MenuEntry {
    const range = graphics().fogRange;
    const step = (delta: number): MenuEntry => ({
      id: `gfx:fog-range${delta > 0 ? '+' : '-'}`,
      label: `${delta > 0 ? 'Weiter' : 'Näher'} ${delta > 0 ? '+' : '−'}${Math.abs(delta)} m`,
      sub: `Jetzt ${range} m · ${FOG_RANGE_MIN}–${FOG_RANGE_MAX} m`,
      icon: 'sphere',
      accent,
      run: () => {
        const next = saveGraphics({ fogRange: clampFogRange(graphics().fogRange + delta) });
        changed(`Sichtweite im Nebel: ${next.fogRange} m`);
      },
    });
    return {
      id: 'gfx:fog-range',
      label: `Sichtweite im Nebel: ${range} m`,
      sub: 'Ab hier ist der Nebel voll — bei Dicht ist dahinter nichts mehr zu sehen',
      caption: `±${FOG_RANGE_STEP} m · ab Werk ${FOG_RANGE_DEFAULT} m`,
      icon: 'sphere',
      accent,
      children: [
        step(FOG_RANGE_STEP),
        step(-FOG_RANGE_STEP),
        {
          id: 'gfx:fog-range-reset',
          label: `Zurück auf ${FOG_RANGE_DEFAULT} m`,
          icon: 'sphere',
          accent,
          run: () => {
            saveGraphics({ fogRange: FOG_RANGE_DEFAULT });
            changed(`Sichtweite im Nebel: ${FOG_RANGE_DEFAULT} m`);
          },
        },
      ],
    };
  }

  private weatherMenu(accent: number): MenuEntry {
    const settings = graphics();
    const changed = (message: string): void => {
      this.menuDirty = true;
      this.notify(message);
    };
    return {
      id: 'gfx:weather',
      label: 'Wetter',
      sub: weatherSummary(settings),
      caption: 'Nebel, Tageszeit und Filter · nur am Schirm, nicht in der Brille',
      icon: 'sphere',
      accent,
      children: [
        {
          id: 'gfx:weather-spooky',
          label: 'Spukstadt',
          sub: 'Nacht, lila Nebel und lila Filter auf einmal',
          caption: 'Die Abkürzung zur Stimmung aus den Vorlagen',
          icon: 'sphere',
          accent,
          run: () => {
            saveGraphics({ ...SPOOKY_TOWN });
            changed('Wetter: Spukstadt');
          },
        },
        {
          id: 'gfx:weather-fog',
          label: `Nebel: ${WEATHER_FOG_LABELS[settings.weatherFog]}`,
          sub: WEATHER_FOG_SUBS[settings.weatherFog],
          caption: 'Aus → Dunst → Dicht → Spuk',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({ weatherFog: nextWeatherFog(graphics().weatherFog) });
            changed(`Nebel: ${WEATHER_FOG_LABELS[next.weatherFog]}`);
          },
        },
        this.fogRangeMenu(accent, changed),
        {
          id: 'gfx:weather-time',
          // Hat die Welt einen Tageslauf (`core/dayClock.ts`), stellt der die
          // Uhr — die Zeile sagt es, statt still nichts zu tun.
          label: dayClock.active
            ? 'Tageszeit: folgt dem Tageslauf der Welt'
            : `Tageszeit: ${WEATHER_TIME_LABELS[settings.weatherTime]}`,
          sub: dayClock.active
            ? `Diese Welt: ${DAY_MODE_LABELS[dayClock.settings.mode]} · umstellen unter Welten → Tageslauf`
            : WEATHER_TIME_SUBS[settings.weatherTime],
          caption: 'Tag → Abend → Nacht',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({ weatherTime: nextWeatherTime(graphics().weatherTime) });
            changed(`Tageszeit: ${WEATHER_TIME_LABELS[next.weatherTime]}`);
          },
        },
        {
          id: 'gfx:weather-filter',
          label: `Filter: ${WEATHER_FILTER_LABELS[settings.weatherFilter]}`,
          sub: WEATHER_FILTER_SUBS[settings.weatherFilter],
          caption: 'Aus → Vignette → Noir → Lila',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({
              weatherFilter: nextWeatherFilter(graphics().weatherFilter),
            });
            changed(`Filter: ${WEATHER_FILTER_LABELS[next.weatherFilter]}`);
          },
        },
        {
          // **Der Hauptschalter aller Lampen** — `core/Lamps.ts`. Automatisch
          // heißt: jede Lampe, wie sie eingestellt ist (ab Werk: bei Nacht).
          id: 'gfx:weather-lights',
          label: `Lampen: ${STREET_LIGHT_LABELS[settings.streetLights]}`,
          sub: STREET_LIGHT_SUBS[settings.streetLights],
          caption: 'Automatisch → An → Aus · einzelne Lampen: Rechtsklick im Einrichten/Baukasten',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({
              streetLights: nextStreetLightMode(graphics().streetLights),
            });
            changed(`Lampen: ${STREET_LIGHT_LABELS[next.streetLights]}`);
          },
        },
        {
          id: 'gfx:weather-clear',
          label: 'Klar',
          sub: 'Kein Nebel, Tag, kein Filter — das Bild von vorher',
          icon: 'sphere',
          accent,
          run: () => {
            saveGraphics({ ...DEFAULT_WEATHER });
            changed('Wetter: klar');
          },
        },
      ],
    };
  }

  private visorMenu(accent: number): MenuEntry {
    const settings = graphics();
    return {
      id: 'gfx:visor',
      label: 'Visier / Atem',
      sub: `${VISOR_BREATH_LABELS[settings.visorBreath]} · ${VISOR_BREATH_STYLE_LABELS[settings.visorBreathStyle]}`,
      caption: 'Beschlag im immersiven Helm des Space Rangers',
      icon: 'sphere',
      accent,
      children: [
        {
          id: 'gfx:visor-breath',
          label: `Visier / Atem: ${VISOR_BREATH_LABELS[settings.visorBreath]}`,
          sub: VISOR_BREATH_SUBS[settings.visorBreath],
          caption: 'Aus → Leicht → Stark → Beschlagen · nur mit dem immersiven Helm',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({ visorBreath: nextVisorBreath(graphics().visorBreath) });
            this.menuDirty = true;
            this.notify(`Visier / Atem: ${VISOR_BREATH_LABELS[next.visorBreath]}`);
          },
        },
        {
          id: 'gfx:visor-breath-style',
          label: `Atem-Art: ${VISOR_BREATH_STYLE_LABELS[settings.visorBreathStyle]}`,
          sub: VISOR_BREATH_STYLE_SUBS[settings.visorBreathStyle],
          caption: 'Ganz flächig ↔ Realistisch',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({
              visorBreathStyle: nextVisorBreathStyle(graphics().visorBreathStyle),
            });
            this.menuDirty = true;
            this.notify(`Atem-Art: ${VISOR_BREATH_STYLE_LABELS[next.visorBreathStyle]}`);
          },
        },
      ],
    };
  }

  /**
   * **Wie steil die Ansicht _Von oben_ schaut** — eine Seite mit vier Knöpfen
   * (±5°, ±10°), einem zurück auf die Vorgabe und, nur am Schirm, dem Schalter
   * für das freie Kippen mit der rechten Maustaste (`FlatControls`).
   * Gewünscht: _„bei Ansicht von oben noch den Winkel anpassen / einstellen
   * können"_. Gerechnet wird in `core/topDownPose.ts` (`clampTilt`, 20–90°).
   */
  private tiltMenu(accent: number): MenuEntry {
    const settings = graphics();
    const tilt = settings.topDownTilt;
    const step = (delta: number): MenuEntry => ({
      id: `gfx:tilt${delta > 0 ? '+' : '-'}${Math.abs(delta)}`,
      label: `${delta > 0 ? 'Steiler' : 'Flacher'} ${delta > 0 ? '+' : '−'}${Math.abs(delta)}°`,
      sub: `Jetzt ${tilt}° · ${TOP_DOWN_TILT_MIN}° flach bis ${TOP_DOWN_TILT_MAX}° senkrecht`,
      icon: 'settings',
      accent,
      run: () => {
        const next = saveGraphics({ topDownTilt: graphics().topDownTilt + delta });
        this.menuDirty = true;
        this.notify(`Blickwinkel von oben: ${next.topDownTilt}°`);
      },
    });
    return {
      id: 'gfx:tilt',
      label: `Blickwinkel von oben: ${tilt}°`,
      sub: 'Wie steil die Kamera auf die Figur schaut · ab Werk 55°',
      caption: `±5° und ±10° · ${TOP_DOWN_TILT_MIN}° flach bis ${TOP_DOWN_TILT_MAX}° senkrecht`,
      icon: 'settings',
      accent,
      children: [
        step(10),
        step(-10),
        step(5),
        step(-5),
        {
          id: 'gfx:tilt-reset',
          label: `Zurück auf ${TOP_DOWN_TILT}°`,
          sub: 'Der Winkel, unter dem die Ansicht von oben immer stand',
          icon: 'settings',
          accent,
          run: () => {
            const next = saveGraphics({ topDownTilt: TOP_DOWN_TILT });
            this.menuDirty = true;
            this.notify(`Blickwinkel von oben: ${next.topDownTilt}°`);
          },
        },
        // **Nur am Schirm**: Eine Maus hat die Brille nicht.
        ...(this.renderer.xr.isPresenting
          ? []
          : [
              {
                id: 'gfx:tilt-drag',
                label: 'Rechtsklick ziehen: kippen und drehen',
                sub: 'Rechte Maustaste halten: hoch/runter kippt, links/rechts dreht das Bild',
                caption:
                  'Nur von oben und nur mit der Maus · als Kran bleibt rechts die Abrissbombe',
                icon: 'settings' as const,
                accent,
                checked: settings.dragView,
                run: () => {
                  const next = saveGraphics({ dragView: !graphics().dragView });
                  this.menuDirty = true;
                  this.notify(
                    next.dragView
                      ? 'Rechtsklick kippt und dreht das Bild'
                      : 'Rechtsklick kippt und dreht nicht mehr',
                  );
                },
              },
            ]),
      ],
    };
  }

  private animationMenu(accent: number): MenuEntry {
    const settings = graphics();
    return {
      id: 'gfx:anim',
      label: 'Animationen',
      sub: animationSummary(settings),
      icon: 'npc',
      accent,
      children: [
        {
          id: 'gfx:squish',
          label: 'Squishy-Bewegung',
          sub: 'Die Figur staucht und streckt sich beim Laufen',
          caption: 'Squash and Stretch · zu sehen von oben, im Spiegel und durch ein Portal',
          icon: 'npc',
          accent,
          checked: settings.squish,
          run: () => {
            const next = saveGraphics({ squish: !graphics().squish });
            this.menuDirty = true;
            this.notify(next.squish ? 'Squishy-Bewegung an' : 'Squishy-Bewegung aus');
          },
        },
        {
          id: 'gfx:squish-scale',
          label: `Stärke: ${SQUISH_SCALE_LABELS[settings.squishScale]}`,
          sub: SQUISH_SCALE_SUBS[settings.squishScale],
          caption: '×0,25 bis ×2 in Vierteln · wie weit die Figur federt',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({ squishScale: nextSquishScale(graphics().squishScale) });
            this.menuDirty = true;
            this.notify(`Squishy-Stärke ${SQUISH_SCALE_LABELS[next.squishScale]}`);
          },
        },
        {
          // **Und wie oft** — die zweite Frage, und sie hat eine eigene Zeile
          // bekommen, weil die erste Fassung sie mit der Stärke beantworten
          // musste: Ein Federn je Schritt war zu schnell, und wer es ruhiger
          // wollte, konnte nur den Ausschlag kleiner machen, bis man gar
          // nichts mehr sah.
          id: 'gfx:squish-speed',
          label: `Tempo: ${SQUISH_SPEED_LABELS[settings.squishSpeed]}`,
          sub: SQUISH_SPEED_SUBS[settings.squishSpeed],
          caption: '×0,25 bis ×2 in Vierteln · wie oft sie es tut, gemessen am Schritt',
          icon: 'stopwatch',
          accent,
          run: () => {
            const next = saveGraphics({ squishSpeed: nextSquishSpeed(graphics().squishSpeed) });
            this.menuDirty = true;
            this.notify(`Squishy-Tempo ${SQUISH_SPEED_LABELS[next.squishSpeed]}`);
          },
        },
        {
          // **Und dasselbe noch einmal für das Stehen.** Drei Zeilen, genau
          // die drei darüber — Schalter, Stärke, Tempo —, und das ist keine
          // Verdopplung aus Bequemlichkeit: Wer die Figur beim Laufen federn
          // sieht und im Stand zur Statue erstarren, sieht genau an der
          // Stelle, an der er sie am längsten ansieht, dass sie tot ist. Die
          // Rechnung dahinter ist dieselbe, nur flacher und langsamer
          // (`core/squish.ts`, `IDLE_AMPLITUDE` und `IDLE_PERIOD`).
          id: 'gfx:idle-squish',
          label: 'Atmen im Stehen',
          sub: 'Die Figur hebt und senkt sich, während sie wartet',
          caption: 'Idle Squish · dieselbe Stauchung, nur flacher und langsamer',
          icon: 'npc',
          accent,
          checked: settings.idleSquish,
          run: () => {
            const next = saveGraphics({ idleSquish: !graphics().idleSquish });
            this.menuDirty = true;
            this.notify(next.idleSquish ? 'Atmen an' : 'Atmen aus');
          },
        },
        {
          id: 'gfx:idle-squish-scale',
          label: `Stärke: ${SQUISH_SCALE_LABELS[settings.idleSquishScale]}`,
          sub: IDLE_SQUISH_SCALE_SUBS[settings.idleSquishScale],
          caption: '×0,25 bis ×2 in Vierteln · wie tief die Figur atmet',
          icon: 'sphere',
          accent,
          run: () => {
            const next = saveGraphics({
              idleSquishScale: nextSquishScale(graphics().idleSquishScale),
            });
            this.menuDirty = true;
            this.notify(`Atem-Stärke ${SQUISH_SCALE_LABELS[next.idleSquishScale]}`);
          },
        },
        {
          id: 'gfx:idle-squish-speed',
          label: `Tempo: ${SQUISH_SPEED_LABELS[settings.idleSquishSpeed]}`,
          sub: IDLE_SQUISH_SPEED_SUBS[settings.idleSquishSpeed],
          caption: '×0,25 bis ×2 in Vierteln · ein Atemzug je drei Sekunden bei ×1',
          icon: 'stopwatch',
          accent,
          run: () => {
            const next = saveGraphics({
              idleSquishSpeed: nextSquishSpeed(graphics().idleSquishSpeed),
            });
            this.menuDirty = true;
            this.notify(`Atem-Tempo ${SQUISH_SPEED_LABELS[next.idleSquishSpeed]}`);
          },
        },
      ],
    };
  }

  /**
   * **Vollbild als Zeile im Menü** — keine Einstellung, sondern eine Handlung.
   *
   * Die beiden Knöpfe dafür gibt es längst (`index.html`, `#landing-full` und
   * `#hud-full`), und trotzdem fehlte etwas: Auf einem Telefon im Querformat
   * ist der Streifen mit dem Knopf genau das, was die Adresszeile verdeckt, und
   * wer das Menü offen hat, sucht nicht nach einem Knopf darunter. Dieselbe
   * Handlung steht deshalb auch hier — und damit in der Brille und auf der
   * Seite gleich, weil beide denselben Baum zeichnen.
   *
   * **Nichts davon liegt im Speicher.** Vollbild ist ein Zustand des Browsers,
   * kein Wert: `Esc` beendet es, die Systemtaste eines Fernsehers auch, und ein
   * gemerktes „ja" könnte beim nächsten Laden niemand einlösen — eine
   * Vollbildanfrage braucht eine frische Geste. Die Zeile liest deshalb jedes
   * Mal den Stand und beschriftet sich danach.
   *
   * **Wo der Browser es nicht erlaubt, steht die Zeile gar nicht erst da** —
   * dieselbe Entscheidung wie bei den zwei Knöpfen: Eine Zeile, die eine
   * Fähigkeit behauptet und nichts tut, ist schlimmer als keine.
   */
  private fullscreenRow(accent: number): MenuEntry[] {
    const doc = typeof document === 'undefined' ? null : document;
    if (!doc || !fullscreenSupported(doc, doc.documentElement)) return [];
    const on = fullscreenActive(doc);
    return [
      {
        id: 'gfx:fullscreen',
        label: on ? 'Vollbild beenden' : 'Vollbild',
        sub: on
          ? 'Zurück zum Fenster · Esc tut dasselbe'
          : 'Adresszeile und Systemleiste weg — ein Fünftel der Fläche mehr',
        caption: 'Kein gespeicherter Wert · gilt für dieses Fenster, bis es jemand beendet',
        icon: 'settings',
        accent,
        checked: on,
        run: () => {
          void toggleFullscreen(doc, doc.documentElement).then(() => {
            this.menuDirty = true;
          });
        },
      },
    ];
  }

  /**
   * Die Verbindung, wie sie in der Brille aussieht: der Raum-Code zum Vorlesen,
   * wer drin ist, dieselben Zuschauer-Schalter wie auf der Startseite — **und
   * der Weg hinein**.
   *
   * Getippt wurde der Code lange nur auf der flachen Seite, und das hieß: Brille
   * ab, Code eintippen, Brille auf, Sitzung neu starten. Wer schon drin war,
   * kam nicht mehr dazu. Jetzt hängt hier die Tastatur (`ui/KeyPanel.ts`), und
   * das Verbinden fasst nichts an außer der Verbindung selbst — keine Welt,
   * kein Standort, keine Sitzung. Man steht hinterher genau dort, wo man vorher
   * stand, nur eben nicht mehr allein.
   */
  private networkMenu(): MenuEntry {
    const children: MenuEntry[] = this.net.connected
      ? [
          {
            id: 'net:room',
            label: this.net.room,
            sub: `Raum-Code · ${this.net.statusDetail || this.net.status}`,
            accent: 0x4aa8ff,
          },
          {
            // **Den Raum wechseln, ohne erst zu trennen** — wer in _Haunting_
            // ankommt, steht schon im gemeinsamen Raum (`HauntingWorld.joinTable`)
            // und tippt den Code seiner Gruppe am Rechner _Verbindung_ ein.
            id: 'net:switch',
            label: 'Raum wechseln',
            sub: 'Anderen Raum-Code eintippen — man bleibt in der Welt, wo man steht',
            icon: 'worlds',
            accent: 0x5ee0a0,
            run: () => this.askRoom(),
          },
          this.nameEntry(),
          this.voiceEntry(),
          this.chatMenu(),
          this.spectateMenu(),
          this.remoteRenderEntry(),
          {
            id: 'net:leave',
            label: 'Verbindung trennen',
            icon: 'close',
            accent: 0x6f7d99,
            run: () => this.disconnect(),
          },
        ]
      : [
          {
            id: 'net:join',
            label: 'Raum betreten',
            sub: rememberedRoom() ? `Zuletzt: ${rememberedRoom()}` : 'Raum-Code eintippen',
            icon: 'worlds',
            accent: 0x5ee0a0,
            run: () => this.askRoom(),
          },
          this.nameEntry(),
          this.chatMenu(),
          {
            id: 'net:dice',
            label: 'Neuen Raum aufmachen',
            sub: 'Würfelt einen Code und verbindet gleich',
            icon: 'reset',
            accent: 0x4aa8ff,
            run: () => void this.joinRoom(randomRoomCode()),
          },
          this.remoteRenderEntry(),
        ];

    return {
      id: 'net',
      label: 'Verbindung',
      sub: this.net.connected ? `${this.net.room} · ${this.net.peers.size + 1} Spieler` : 'Offline',
      icon: 'worlds',
      accent: this.net.connected ? 0x5ee0a0 : 0x6f7d99,
      children,
    };
  }

  /**
   * **Fernrendern** (`remote.html`, `docs/agents/fernrendern.md`): ein Rechner
   * im selben WLAN rechnet das Bild, diese Brille zeigt es nur an. Eine eigene
   * Seite, weil sie das Spiel gar nicht lädt — darum geht es ja. In der Brille
   * endet damit die Sitzung; drüben startet man sie mit _VR starten_ neu.
   */
  private remoteRenderEntry(): MenuEntry {
    return {
      id: 'net:remote',
      label: 'Rechner als Grafikkarte',
      sub: 'Fernrendern: Bild kommt vom Mac im WLAN · öffnet eine eigene Seite',
      icon: 'worlds',
      accent: 0x9fe3ff,
      run: () => {
        if (typeof window !== 'undefined') window.location.href = './remote.html';
      },
    };
  }

  /**
   * Das Mikrofon: ein Schalter, und daneben steht, was Sache ist.
   *
   * Aus, bis jemand ihn drückt — ein Mikrofon, das mitläuft, weil man einem
   * Raum beigetreten ist, ist ein Fehler und keine Bequemlichkeit. Der Browser
   * fragt danach um Erlaubnis, und diese Frage soll auf einen Knopfdruck
   * folgen und nicht auf einen Raumbeitritt. Ein „nein" steht danach hier als
   * Antwort, statt dass der Knopf stumm nichts täte.
   */
  private voiceEntry(): MenuEntry {
    const voice = this.voice;
    const heard = voice.listening;
    const sub =
      voice.detail ||
      (voice.state === 'on'
        ? heard > 0
          ? `Offen · ${heard} Stimme${heard === 1 ? '' : 'n'} zu hören`
          : 'Offen · noch spricht niemand'
        : 'Aus · antippen fragt nach dem Mikrofon');
    return {
      id: 'net:voice',
      label: voice.state === 'on' ? 'Mikrofon: an' : 'Mikrofon: aus',
      sub,
      icon: 'worlds',
      accent: voice.state === 'on' ? 0x5ee0a0 : voice.state === 'blocked' ? 0xff6b5e : 0x6f7d99,
      run: () => {
        void this.voice.toggle().then(() => {
          this.menuDirty = true;
          if (this.voice.detail) this.notify(this.voice.detail);
          else this.notify(this.voice.state === 'on' ? 'Mikrofon offen' : 'Mikrofon aus');
        });
      },
    };
  }

  /**
   * Der Chat, wie ihn eine Brille braucht: **lesen und schreiben, nicht
   * verwalten**.
   *
   * Kopiert wird am PC. Eine Zeile Konfig-Code in der Brille abzulesen ist
   * dasselbe Elend, das sie ersetzen soll — deshalb stehen hier die letzten
   * Zeilen zum Nachsehen, und der Knopf darüber schreibt eine neue. Wer den
   * Code braucht, hat ihn drüben im Panel mit *Kopieren* daneben.
   */
  private chatMenu(): MenuEntry {
    const latest = this.chat.latest(CHAT_ROWS);
    const lines: MenuEntry[] = latest.map((entry) => ({
      id: `net:chat:${entry.id}`,
      label: entry.note ? `${entry.name} · ${entry.note}` : entry.name,
      sub: entry.kind === 'code' ? `${entry.text} · Übernehmen` : entry.text,
      accent: entry.mine ? 0x5ee0a0 : entry.kind === 'code' ? 0xffc857 : 0x4aa8ff,
      // Nur ein Code tut etwas. Eine Zeile Text ist eine Zeile Text.
      run: entry.kind === 'code' ? () => void this.applyChatCode(entry) : undefined,
    }));

    return {
      id: 'net:chat',
      label: 'Chat',
      sub: this.chat.size
        ? chatNotice(this.chat.entries[this.chat.size - 1]!)
        : 'Noch nichts gesagt',
      icon: 'chat',
      accent: 0x9fe3ff,
      children: [
        {
          id: 'net:chat:write',
          label: 'Schreiben',
          sub: 'Tastatur vor dir',
          icon: 'chat',
          accent: 0x5ee0a0,
          run: () =>
            this.openKeys({
              title: 'Chat',
              sub: this.net.connected ? `Raum ${this.net.room}` : 'Noch niemand verbunden',
              layout: 'name',
              onCommit: (text) => void this.say(text),
            }),
        },
        ...lines.reverse(),
      ],
    };
  }

  /** Der eigene Name — vor dem Verbinden wie danach zu ändern. */
  private nameEntry(): MenuEntry {
    const name = this.net.connected ? this.net.name : rememberedName();
    return {
      id: 'net:name',
      label: 'Name',
      sub: name || defaultName(this.role),
      icon: 'glove',
      accent: 0x9fe3ff,
      run: () =>
        this.openKeys({
          title: 'Name',
          sub: 'Wie die anderen dich sehen',
          value: name,
          layout: 'name',
          onCommit: (text) => this.setPlayerName(text),
        }),
    };
  }

  /** Die Tastatur für den Raum-Code, mit dem letzten schon darin. */
  private askRoom(): void {
    this.openKeys({
      title: 'Raum-Code',
      sub: 'Wer denselben Code tippt, landet im selben Raum',
      value: rememberedRoom(),
      layout: 'text',
      hint: 'Buchstaben, Ziffern und Bindestriche — z. B. mond-riff-47',
      onCommit: (text) => void this.joinRoom(text),
    });
  }

  /**
   * Verbinden von innen — und **nur** verbinden.
   *
   * Kein Weltwechsel, kein Sprung an einen Startpunkt, kein Ende der Sitzung:
   * wer sich mitten im Spiel dazuschaltet, steht danach an derselben Stelle.
   * Das ist der ganze Punkt an der Sache — es läuft ohnehin immer so, als wäre
   * man in einem Raum, nur dass ohne Gegenüber nichts hinausgeht.
   */
  private async joinRoom(code: string): Promise<void> {
    // `?net=local` gilt auch hier: Wer zum Entwickeln zwei Tabs benutzt, will
    // das nicht nur für den Knopf auf der Startseite, sondern auch für das
    // Menü in der Brille und für Welten, die sich selbst einen Raum suchen
    // (`WorldContext.join`).

    const room = normalizeRoomCode(code);
    if (!room) {
      this.notify('Kein gültiger Raum-Code');
      return;
    }
    this.notify(`Verbinde mit ${room} …`);
    try {
      await this.connect({ room, name: rememberedName(), local: this.preferLocal });
      rememberRoom(room);
      this.notify(`Im Raum ${room}`);
    } catch (error) {
      this.notify(`Verbindung fehlgeschlagen: ${(error as Error).message}`);
    }
    this.menuDirty = true;
    this.hooks.onNetChanged?.();
  }

  /**
   * Der Name, überall zugleich: im Speicher, in der Sitzung, bei den anderen.
   * Öffentlich, weil auch die Startseite ihn mitten in einer Verbindung
   * ändern darf (Haunting: verbunden, dann den Namen doch noch korrigiert).
   */
  setPlayerName(text: string): void {
    const name = text.trim();
    rememberName(name);
    this.net.name = name || defaultName(this.role);
    // Die anderen tragen den alten noch — ein `hello` schiebt den neuen nach.
    this.net.announce();
    this.menuDirty = true;
    this.hooks.onNetChanged?.();
    this.notify(`Name: ${this.net.name}`);
  }

  /** Legt die Tastatur eine Armlänge vor den Kopf und macht sie auf. */
  private openKeys(request: KeyPanelRequest): void {
    // Ohne Brille trägt die Seite das Menü, und die läge über der Tastatur in
    // der Szene — am Telefon über der ganzen unteren Hälfte. Also geht das
    // Menü zu; die Tastatur steht danach frei vor der Kamera.
    if (!this.renderer.xr.isPresenting) this.gameMenu.toggle(false);
    this.rig.getHeadMatrix(_head);
    _keyPosition.setFromMatrixPosition(_head);
    _keyRotation.setFromRotationMatrix(_head);
    // Etwas unter Augenhöhe und nach hinten gekippt: eine Tastatur, kein Schild.
    this.keys.position
      .copy(_keyPosition)
      .add(_keyOffset.set(0, -0.18, -0.55).applyQuaternion(_keyRotation));
    this.keys.quaternion.copy(_keyRotation);
    this.keys.rotateX(-0.35);
    this.keys.open(request);
  }

  /**
   * Pick a player, pick a view. Identical on both sides of the session — in a
   * headset the view only borrows the other player's position, never their
   * head rotation, which is what keeps it watchable.
   */
  private spectateMenu(): MenuEntry {
    const settings = this.spectator.settings;
    // Der Ausgesuchte und nicht der Sichtbare: Wer gerade in einer anderen
    // Welt steht, ist der, dem zugesehen wird — das Menü soll ihn währenddessen
    // nicht abwählen, sondern zeigen, wo er ist.
    const target = this.watched;
    const presenting = this.renderer.xr.isPresenting;

    const players: MenuEntry[] = [...this.net.peers.values()].map((peer) => ({
      id: `net:peer:${peer.id}`,
      label: peer.name,
      sub: `${ROLE_LABELS[peer.role]} · ${findWorld(peer.world)?.title ?? peer.world}`,
      accent: peer.id === target?.id ? 0x5ee0a0 : 0x4aa8ff,
      checked: peer.id === target?.id,
      run: () => this.spectate(settings.targetId === peer.id ? null : peer.id),
    }));

    if (!players.length) {
      players.push({
        id: 'net:empty',
        label: 'Noch alleine',
        sub: 'Warte auf Mitspieler',
        accent: 0x6f7d99,
      });
    }

    const mode = (id: SpectatorMode, label: string, sub: string): MenuEntry => ({
      id: `net:mode:${id}`,
      label,
      sub,
      accent: settings.mode === id ? 0x5ee0a0 : 0x4aa8ff,
      checked: settings.mode === id,
      run: () => {
        this.spectator.setMode(id);
        this.menuDirty = true;
        this.hooks.onNetChanged?.();
      },
    });

    return {
      id: 'net:spectate',
      label: 'Zuschauen',
      sub: target ? `${target.name} · ${MODE_LABELS[settings.mode]}` : MODE_LABELS[settings.mode],
      icon: 'worlds',
      accent: settings.mode === 'free' ? 0x6f7d99 : 0x5ee0a0,
      children: [
        {
          id: 'net:players',
          label: 'Spieler wählen',
          sub: target ? target.name : 'Automatisch (erster VR-Spieler)',
          icon: 'worlds',
          accent: 0x4aa8ff,
          children: players,
        },
        mode('free', 'Frei', 'Selber laufen'),
        mode('first', 'First Person', presenting ? 'Auf seiner Position' : 'Durch seine Augen'),
        mode('third', 'Third Person', 'Von hinten über die Schulter'),
        {
          id: 'net:distance',
          label: `Abstand ${settings.distance.toFixed(1)} m`,
          sub: 'Weiter weg — nochmal für näher dran',
          icon: 'settings',
          accent: 0x4aa8ff,
          run: () => {
            const next = settings.distance >= 6 ? 1.2 : settings.distance + 1.2;
            settings.distance = next;
            this.menuDirty = true;
            this.hooks.onNetChanged?.();
          },
        },
        {
          id: 'net:center',
          label: 'Ansicht zentrieren',
          sub: 'Gedrehte Kamera zurücksetzen',
          icon: 'reset',
          accent: 0x6f7d99,
          run: () => this.spectator.recenter(),
        },
      ],
    };
  }

  /**
   * Hands the view back to the player. On a flat screen the spectator only
   * moved the camera inside the rig, so putting it back on the eye point is
   * enough; in VR the rig itself travelled and the body has to catch up to it.
   */
  private releaseCamera(): void {
    if (this.renderer.xr.isPresenting) {
      // The rig was dragged along behind the watched player; put the body back
      // together where it now stands instead of snapping it home.
      this.rig.paused = false;
      this.rig.locomotion.resync?.(this.rig);
      return;
    }
    this.camera.position.set(0, this.rig.flatEyeHeight, 0);
    this.camera.rotation.set(0, 0, 0);
    this.flat.syncFromRig();
  }

  private selectWorld(id: string): void {
    this.gameMenu.toggle(false);
    void this.goTo(id);
  }

  private onResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.topDownCamera.setAspect(width / height);
    this.applyVrView();
  };

  /** **VR-Ansicht an oder aus** (`core/vrView.ts`) — immer aus den Augen. */
  setVrView(on: boolean): void {
    this.vrView = on;
    saveVrView(on);
    if (on && this.view !== '3d') this.setScreenView('3d');
    this.applyVrView();
    this.menuDirty = true;
    this.notify(on ? 'VR-Ansicht: an' : 'VR-Ansicht: aus');
  }

  /** Ob die VR-Ansicht gerade gilt: gewählt, aus den Augen und ohne Brille. */
  private get vrViewActive(): boolean {
    return this.vrView && !this.renderer.xr.isPresenting && !this.topDown;
  }

  /** Ob die Brille am Schirm nachgestellt wird — von Hand (`xrPreview`) oder als VR-Ansicht. */
  private get previewingXR(): boolean {
    return this.xrPreview || this.vrViewActive;
  }

  /**
   * **Die VR-Ansicht anwenden** — oder zurücknehmen: das Bild als Kasten in
   * der Größe eines Auges (`eyeBox`) mit dessen Sichtfeld, und das Menü als
   * Bildschirm vor einem (`GameMenu.presenting`). Gerufen bei jeder Änderung
   * der Ansicht (`applyView`) und der Fenstergröße.
   */
  private applyVrView(): void {
    if (typeof window === 'undefined') return;
    const presenting = this.renderer.xr.isPresenting;
    const on = this.vrViewActive;
    const canvas = this.renderer.domElement;
    if (on) {
      const box = eyeBox(window.innerWidth, window.innerHeight);
      Object.assign(canvas.style, {
        inset: 'auto',
        left: `${box.x}px`,
        top: `${box.y}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        // Die Form, die man in der Brille sieht (`core/questView.ts`).
        clipPath: QUEST_FRUSTUM.clipPath,
      });
      // **Schief zugeschnitten**: Das gemessene Sichtfeld reicht nach unten
      // weiter als nach oben. Ein gerader Kegel so weit wie die größte Seite,
      // davon nur der Ausschnitt (`setViewOffset`) — den Rest der Rechnung
      // (Zeiger, Strahl) macht three.js damit von selbst richtig.
      const { left, right, top, bottom } = QUEST_FRUSTUM;
      const half = Math.max(-left, right);
      const high = Math.max(top, -bottom);
      const unit = 1000;
      this.camera.fov = (2 * Math.atan(high) * 180) / Math.PI;
      this.camera.aspect = half / high;
      this.camera.setViewOffset(
        2 * half * unit,
        2 * high * unit,
        (left + half) * unit,
        (high - top) * unit,
        (right - left) * unit,
        (top - bottom) * unit,
      );
    } else {
      for (const key of ['inset', 'left', 'top', 'width', 'height', 'clipPath'] as const) {
        canvas.style[key] = '';
      }
      this.camera.clearViewOffset();
      this.camera.fov = this.screenFov;
      this.camera.aspect = window.innerWidth / window.innerHeight;
    }
    this.camera.updateProjectionMatrix();
    document.body.classList.toggle('vr-view', on);
    // Das Menü als Bildschirm zwei Meter davor — wie in der Brille.
    this.gameMenu.presenting = presenting || on;
    this.resizeWebBuffer();
  }

  /** Bound web fill cost in the station; XR keeps its own framebuffer settings. */
  private resizeWebBuffer(): void {
    if (this.renderer.xr.isPresenting) return;
    const cap = this.worldId === 'haunting' ? 1.25 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, cap));
    const box = this.vrViewActive ? eyeBox(window.innerWidth, window.innerHeight) : null;
    this.renderer.setSize(
      box?.width ?? window.innerWidth,
      box?.height ?? window.innerHeight,
      false,
    );
  }

  /**
   * **Das Schild in der Brille** (`xrStatsBadge.ts`) nachschreiben — nur beim
   * Spielen in der Brille und nur mit _Bildrate zeigen_. Dazu die Rate, mit der
   * die Brille gerade wirklich läuft (`XRSession.frameRate`).
   */
  private showXrBadge(sample: FrameSample, presenting: boolean): void {
    const shown = presenting && this.frameStats.visible;
    this.xrBadge.mesh.visible = shown;
    if (!shown) return;
    const session = this.renderer.xr.getSession() as (XRSession & { frameRate?: number }) | null;
    const hz = session?.frameRate ? ` · ${Math.round(session.frameRate)} Hz` : '';
    this.xrBadge.write([
      `${sample.fps.toFixed(0)} FPS · ${sample.frameMs.toFixed(1)} ms${hz}`,
      `CPU ${sample.cpuMs.toFixed(1)} ms · GPU ${gpuText(this.gpuMs)} · ${sample.calls.toFixed(0)} Draws${multiDrawAllowed() ? ' · MD' : ''}`,
    ]);
  }

  private onSessionStart = (): void => {
    this.frameStats.setImmersive(true);
    this.positionHud.setImmersive(true);
    this.role = 'vr';
    // Ab jetzt tragen die Handgelenke das Menü, nicht die Seite.
    this.gameMenu.presenting = true;
    // Und das Menü sieht in der Brille anders aus: keine Links in einen neuen
    // Tab (`helpLinks`), keine Ansicht von oben (`viewMenu`).
    this.menuDirty = true;
    // Und in der Brille gibt es die Karte von oben nicht: Man steht darin.
    this.applyView();
    // Ab jetzt darf eine Texteingabe die Tastatur des Geräts anfordern: Im
    // Browserfenster gibt es dafür die echte Tastatur, in der Brille nicht.
    setImmersive(true);
    this.flat.enabled = false;
    this.rig.camera.rotation.set(0, 0, 0);
    // The camera moved inside the rig while spectating flat; the headset owns
    // that pose from now on, so hand it back before the session takes over.
    this.camera.position.set(0, this.rig.flatEyeHeight, 0);
    this.camera.rotation.set(0, 0, 0);
    this.spectator.recenter();
    this.net.role = 'vr';
    this.net.announce();
    this.hooks.onSessionChanged?.(true);
  };

  private onSessionEnd = (): void => {
    this.menuDirty = true;
    this.frameStats.setImmersive(false);
    this.positionHud.setImmersive(false);
    this.resizeWebBuffer();
    this.role = detectFlatRole();
    this.gameMenu.presenting = false;
    this.applyView();
    setImmersive(false);
    // Ohne Brille wird nicht geflogen: zurück auf den Boden, bevor die
    // Tastatur das Gestell übernimmt (`syncFromRig`).
    this.syncFlight(false);
    if (this.rig.paused) {
      // Spectating in VR carried the rig around; the body has to catch up.
      this.rig.paused = false;
      this.rig.locomotion.resync?.(this.rig);
    }
    this.flat.enabled = true;
    this.flat.syncFromRig();
    this.net.role = this.role;
    this.net.announce();
    this.hooks.onSessionChanged?.(false);
  };

  /** Welche Fehler ein Bild schon geworfen hat, und wie oft (`frameFailed`). */
  private readonly frameErrors = new Map<string, number>();

  /**
   * **Ein Fehler in einem Bild friert die Brille nicht mehr ein.**
   *
   * `setAnimationLoop` bestellt das nächste Bild erst, nachdem dieses
   * durchgelaufen ist. Eine Ausnahme irgendwo im Bild — in der Welt, im Rig,
   * in der Physik — heißt deshalb: kein nächstes Bild, nie wieder. Am
   * Bildschirm steht dann der Fehler in der Konsole; in der Brille steht
   * gar nichts, das Bild bleibt stehen, und der Ton (Web Audio, eigener
   * Faden) läuft weiter, als wäre nichts. Genau so sah der Befund aus:
   * „Ton gehört, Bild eingefroren".
   *
   * Hier wird der Fehler gefangen, einmal in die Konsole und ans Handgelenk
   * geschrieben (`notify`), und die Schleife läuft weiter. Ein Fehler, der
   * jedes Bild wiederkommt, kommt alle paar Sekunden noch einmal ins
   * Protokoll, nicht siebzigmal je Sekunde. Das ersetzt keine Ursache — es
   * macht sie sichtbar, wo vorher nur ein stehendes Bild war.
   */
  private frame = (time: number): void => {
    try {
      this.step(time);
    } catch (error) {
      this.frameFailed(error);
    }
    // Gleich nach dem Bild, solange der Puffer der Leinwand noch voll ist.
    this.afterFrame?.(time);
  };

  /**
   * **Wer das fertige Bild noch braucht** — der Render-Host des Fernrenderns
   * (`remote/renderHost.ts`) holt es hier als `VideoFrame` ab, bevor der
   * Browser die Leinwand wegschickt. Sonst `null`, und nichts kostet etwas.
   */
  afterFrame: ((time: number) => void) | null = null;

  private frameFailed(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    const seen = (this.frameErrors.get(message) ?? 0) + 1;
    this.frameErrors.set(message, seen);
    if (seen === 1) {
      console.error('[app] Fehler im Bild — die Schleife läuft weiter', error);
      this.notify(`Fehler im Bild: ${message}`);
    } else if (seen % 300 === 0) {
      console.error(`[app] Fehler im Bild, ${seen}× — ${message}`);
    }
  }

  private step(time: number): void {
    const started = performance.now();
    this.renderer.info.reset();
    const seconds = time / 1000;
    const dt =
      this.lastTime === 0 ? 1 / 60 : THREE.MathUtils.clamp(seconds - this.lastTime, 0, 0.05);
    this.lastTime = seconds;
    this.elapsed += dt;
    const presenting = this.renderer.xr.isPresenting;
    // **Der Tageslauf der Welt** (`core/dayClock.ts`) — vor allem, was Licht macht.
    dayClock.tick(dt);

    this.input.update();
    this.handVisuals.update(dt);

    // One frame behind the spectator on purpose: the flat controls run before
    // the world, the spectator after it.
    // **Eine offene Seite über dem Bild hält die Beine an.** Wer darin mit
    // den Pfeiltasten blättert, soll nicht nebenbei durch die Wand laufen —
    // die Seite fängt Finger und Maus ohnehin ab, die Tastatur hört aber am
    // Fenster mit (`FlatControls`).
    this.flat.enabled = !presenting && !this.spectating && !this.holdMenu.isOpen;
    if (!presenting) this.flat.update(dt);
    this.updateHints(presenting || this.previewingXR);
    // Zeigt eine Hand aufs offene Menü und blättert dort, gehört ihr Stick
    // dem Menü — sonst läuft man beim Suchen einer Zeile durch den Raum.
    this.rig.menuStick = this.gameMenu.scrollHand;
    this.fitEyes(presenting);
    this.syncFlight(presenting);
    this.rig.update(dt, this.input, presenting, this.pointer.hovering);

    const context = this.context;
    this.world?.update(dt, context);

    // The spectator borrows the view after the world had its say, so it can
    // follow a player that a portal just moved.
    const watched = this.watched;
    // Nobody left to watch — hand the view back instead of freezing it. A
    // target that is only briefly missing (loading their world) is kept.
    const wanted = this.spectator.settings.targetId;
    const reachable = wanted ? this.net.peers.has(wanted) : this.net.peers.size > 0;
    if (this.spectator.following && !reachable) {
      this.spectator.setMode('free');
      this.menuDirty = true;
    }
    // Und wechselt der Beobachtete die Welt, geht das Zusehen mit — danach
    // erst steht fest, ob es hier eine Pose von ihm zu übernehmen gibt.
    this.followWatched(watched);
    const target = this.spectatorTarget;
    const following = this.spectator.update(dt, target?.pose ?? null, presenting);
    this.avatars.hiddenPeer =
      following && this.spectator.settings.mode === 'first' ? (target?.id ?? null) : null;

    // Whoever is watching somebody else is a camera, not a player: the others
    // must not see a body standing around while its owner is spectating.
    // Und wer im Weltbau als Riese über der Welt schwebt, auch nicht.
    this.net.visible = !following && !this.rig.flying;

    if (this.spectating && !this.spectator.following) this.releaseCamera();
    if (this.spectating !== this.spectator.following) {
      this.spectating = this.spectator.following;
      // Zuschauen schaltet die Ansicht von oben ab und danach wieder an
      // (`topDown`) — die Figur muss ihren Kopf entsprechend nachdrehen.
      this.applyView();
    }
    // In VR the rig itself is carried around, so freeze walking and gravity
    // while it is — otherwise the character controller fights the camera.
    // A world may freeze the body too (the drone flies the view away).
    this.rig.paused = (this.spectating && presenting) || this.rig.frozen;
    // **VR-POV kalibrieren**: Die Sticks gehören den Punkten, solange das
    // Menü zu ist (`core/PovCalibrator.ts`).
    const calibrating = this.povCalibrator.active && !this.gameMenu.isOpen;
    if (calibrating) this.rig.paused = true;
    this.povCalibrator.update(dt, this.input, !calibrating);

    this.rig.getHeadMatrix(_head);
    _headLocal.copy(this.rig.matrixWorld).invert().multiply(_head);
    this.avatar.updateFromRig(dt, this.rig, this.input, _headLocal);
    // **Der immersive Helm** (`core/selfHelmet.ts`): in der Brille und am
    // Schirm _aus den Augen_ — von oben sieht man ihn nicht, und wer zuschaut,
    // schaut durch fremde.
    const ownEyes = (presenting || !this.topDown) && !this.spectating;
    this.selfHelmet.update(
      this.camera,
      ownEyes && isImmersiveHat(this.lookHat) ? this.lookHat : null,
      dt,
    );
    this.playerGuides.update(_head, this.rig.getFloorY());
    this.gameMenu.update(dt, this.input, _head);
    this.quality.setMenuOpen(this.renderer.xr.isPresenting && this.gameMenu.xr.isOpen);
    this.xrCard.update(dt);
    this.updateXRGuide(dt, presenting || this.previewingXR);
    this.pointer.update(this.input, presenting);
    this.net.update(dt, this.rig, this.input, this.elapsed);
    this.avatars.update(dt);
    // Nach den Avataren: die Stimme sitzt am Kopf, und der steht erst jetzt.
    this.voice.update(dt, this.camera, this.avatars);
    if (this.menuDirty) this.refreshMenu();

    // Vor allem, was zeichnet: Der Schattenkasten steht um den Kopf, und die
    // Schattenkarte wird einmal fürs ganze Bild bestellt — Spiegel und
    // Portalsichten zeichnen die Szene ja gleich noch mehrmals.
    this.quality.update(dt, _headPos.setFromMatrixPosition(_head));
    this.updateToolButton(presenting);

    // **Von oben ist dieselbe Szene, nur aus einer anderen Kamera.** Früher
    // wurde hier gar nichts gezeichnet, weil eine zweite, gemalte Welt auf
    // einer Leinwand darüber ihr eigenes Bild hatte; jetzt gibt es nur noch
    // die eine Welt, und die Kamera schräg darüber ist ihr Blickwinkel.
    //
    // Sie wandert deshalb auch durch den Weltkontext: Eine Welt, die ihr Bild
    // selbst zeichnet (`World.render` — die Portalwelt mit ihren Sichten und
    // Werkzeugbildern), soll **diese** Kamera zeichnen und nicht die erste
    // Person. Sonst stünde von oben ein Portal voller Aussicht aus einem
    // Blickwinkel, den gerade niemand hat.
    const viewLevel = this.world?.viewLevel?.() ?? null;
    if (this.topDown) this.topDownCamera.update(dt, this.rig, viewLevel);
    const view = this.topDown ? this.topDownCamera.camera : this.camera;
    const viewContext = this.topDown ? { ...context, camera: view } : context;
    // **Und von oben wird aufgeschnitten** (`core/cutaway.ts`, Plan E8): Was
    // über der Ebene des Rigs liegt, ist für dieses eine Bild unsichtbar —
    // sonst sähe die Kamera schräg darüber nur Decken und Dächer. Danach kommt
    // alles wieder her, und zwar **immer**: In der Brille und aus den Augen
    // soll nichts fehlen, auch wenn mitten im Bild umgeschaltet wurde.
    if (this.topDown) this.topDownCamera.cut(this.scene);
    // Vor dem Bild, in dem sie zu sehen sind — und vor den Portalsichten, die
    // sich die Welt gleich selbst zeichnet.
    this.mirrors.render(this.scene, view);
    // **Und die Etagen darunter unscharf** (`core/levelBlur.ts`): Das Bild
    // geht dann erst in eine Textur und von dort durch einen Durchgang, der
    // alles unter dem eigenen Boden verwischt. Nach den Spiegeln, die ihre
    // eigenen Ziele haben; vor den Portalsichten, die das Ziel zurücksetzen.
    const blur = levelBlurPlan(
      this.levelBlurOn,
      this.levelBlurAboveOn,
      this.topDown,
      presenting,
      viewLevel,
    );
    // **Und das Wetter** (`core/weather.ts`) fährt im selben Durchgang mit —
    // Nebel, Tageszeit und Filter, nur am Schirm.
    const clockHour = dayClock.active ? dayClock.hour : null;
    const weather = weatherLook(graphics(), presenting, clockHour);
    // **In der Brille** gibt es den Durchgang nicht — dort Nebel und Nacht ohne
    // ihn (`core/weatherXr.ts`), im Weltbau im Maßstab des Gestells.
    this.weatherXr.apply(
      this.scene,
      this.renderer,
      this.camera,
      presenting ? weatherLook(graphics(), false, clockHour) : null,
      this.rig.scale.x,
      // Die Augenhöhe in Metern der Welt — im Weltbau weit über dem Boden.
      this.rig.getHeadPosition(_eye).y - this.rig.getFloorY(),
      // Die Fernebene der App — im Weltbau im Maßstab des Gestells (`syncFlight`).
      CAMERA_FAR / (this.rig.flying ? BUILD_SCALE : 1),
    );
    // Unschärfe und Wetter sind ein Durchgang mit eigenem Shader — im neuen
    // Renderer (`core/appRenderer.ts`) als Knotenmaterial (`core/nodeLooksPass.ts`).
    const pass = blur !== null || weather !== null;
    if (pass) this.levelBlur.begin();
    // **Im Weltbau der Brille ist das Gestell zehnfach groß** — die Lichter
    // werden für dieses Bild in seinen Maßstab umgerechnet (`core/viewLights.ts`).
    this.viewLights.scale(this.scene, presenting ? this.rig.scale.x : 1);
    if (presenting) syncXrLayers(this.renderer, this.camera);
    const timed = this.frameStats.visible;
    if (timed) this.gpuTimer.begin();
    try {
      const rendered = this.world?.render?.(viewContext) ?? false;
      if (!rendered) this.renderer.render(this.scene, view);
    } finally {
      if (timed) this.gpuTimer.end();
      this.viewLights.restore();
      // Auch nach einem Fehler im Bild: Ein Ziel, das stehen bleibt, ist ein schwarzer Schirm.
      if (pass) this.levelBlur.end(view, blur, weather, this.rig.position, this.elapsed);
    }
    // Gleich nach dem Bild, solange der Puffer noch voll ist.
    if (presenting || (this.landingEl !== null && !this.landingEl.hidden)) this.edgeTint.clear();
    else this.edgeTint.sample(this.renderer, time);
    this.topDownCamera.uncut();
    this.positionHud.update(
      dt,
      this.rig.position.x,
      this.rig.position.y,
      this.rig.position.z,
      viewLevel?.level ?? null,
    );
    const sample = this.frameStats.update(
      time,
      performance.now() - started,
      drawStats(this.renderer),
      this.gpuTimer.available ? `GPU ${gpuText(this.gpuMs)}` : '',
    );
    if (sample) {
      this.gpuMs = this.gpuTimer.take();
      this.showXrBadge(sample, presenting);
    }
    // Die Zeile im Grafik-Menü nachschreiben, solange jemand hinsieht — nur
    // die Zeile, nicht das Menü: Ein Neubau je halbe Sekunde wäre selbst ein
    // Ruckler.
    if (sample && this.fpsEntry && this.gameMenu.isOpen) {
      this.fpsEntry.label = fpsLabel(sample, this.gpuMs);
      this.gameMenu.refresh();
    }
    // **Und dieselbe Zeile für die Eingaben** (`inputsMenu`): Wer eine
    // Belegung einstellt, will sehen, dass sein Knopf überhaupt ankommt —
    // ohne diese Rückmeldung stellt man blind ein. Wieder nur die Zeile und
    // nicht der Baum, und nur solange jemand hinsieht.
    if (this.liveInput && this.gameMenu.isOpen) {
      const pad = firstGamepad(
        typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
          ? navigator.getGamepads()
          : null,
      ) as (GamepadLike & { id?: string }) | null;
      const line = livePadLabel(pad, inputConfig());
      if (line !== this.liveInput.label) {
        this.liveInput.label = line;
        this.gameMenu.refresh();
      }
    }
  }
}

/**
 * **Was gerade am Pad anliegt, in einer Zeile** — die Rückmeldung, ohne die
 * man blind einstellt. Genannt werden Nummer **und** Aufschrift: Die eine
 * findet man im Code wieder, die andere auf dem Gerät in der Hand.
 */
function livePadLabel(pad: (GamepadLike & { id?: string }) | null, config: InputConfig): string {
  if (!pad) return 'Kein Pad';
  const snapshot = padSnapshot(pad);
  const down = snapshot.pressed.map((button) => `${button.icon} ${button.code}`);
  if (down.length) return down.join(' · ');
  // Kein Knopf — dann sagen die Sticks, ob überhaupt etwas ankommt.
  const frame = readGamepad(pad);
  const move = Math.hypot(frame.move.x, frame.move.y);
  const aim = Math.hypot(frame.aim.x, frame.aim.y);
  if (move > 0 || aim > 0) return `Stick ${move > aim ? 'links' : 'rechts'} ausgelenkt`;
  return config.layouts[deviceKey(pad.id)] ? 'Nichts gedrückt · eigene Karte' : 'Nichts gedrückt';
}

/**
 * Wie eine Pad-Belegung im Menü dasteht: die Aufschrift des Geräts und die
 * Nummer, die dieses Gerät dafür meldet — beides, denn genau ihr Auseinanderfallen
 * ist der Fehler, um den es hier geht.
 */
function padBindingText(
  config: InputConfig,
  action: PadAction,
  key: string,
  count: number,
): string {
  const layout = config.layouts[key] ?? {};
  const kind = padKind(key);
  const parts = padSlotsFor(config, action).map((slot) => {
    const at = indexOf(layout, slot, layoutSize(count));
    const label = padSlotLabel(slot, kind);
    return at === null ? `${label} (hat dieses Pad nicht)` : `${label} [${at}]`;
  });
  return parts.join(' · ') || 'kein Knopf';
}

/** Die Bildraten-Zeile des Grafik-Menüs. */
function fpsLabel(sample: FrameSample | null, gpuMs: number | null = null): string {
  if (!sample) return 'Bildrate: wird gemessen …';
  return `Bildrate: ${sample.fps.toFixed(0)} FPS · ${sample.frameMs.toFixed(1)} ms · CPU ${sample.cpuMs.toFixed(1)} ms · GPU ${gpuText(gpuMs)} · ${sample.calls.toFixed(0)} Draws`;
}

/** ` · läuft mit 90 Hz` — in der Brille, sonst nichts. */
function runningRate(renderer: THREE.WebGLRenderer): string {
  const session = renderer.xr.getSession() as (XRSession & { frameRate?: number }) | null;
  return session?.frameRate ? ` · läuft mit ${Math.round(session.frameRate)} Hz` : '';
}

/** Die Zeit der Grafikkarte zum Anzeigen — ohne Messung ein Strich. */
function gpuText(gpuMs: number | null): string {
  return gpuMs === null ? '–' : `${gpuMs.toFixed(1)} ms`;
}

const ROLE_LABELS: Record<PlayerRole, string> = {
  vr: 'VR',
  desktop: 'Desktop',
  handheld: 'Handy',
};

const MODE_LABELS: Record<SpectatorMode, string> = {
  free: 'Frei',
  first: 'First Person',
  third: 'Third Person',
};

/**
 * Peers behind a symmetric NAT cannot reach each other directly and need a
 * relay. Set `VITE_TURN_URL` (plus user/credential) at build time to add one —
 * everything else works without any server of ours.
 */
function envTurnConfig(): TurnServerConfig[] | null {
  const urls = import.meta.env['VITE_TURN_URL'];
  if (!urls) return null;
  return [
    {
      urls,
      username: import.meta.env['VITE_TURN_USER'] ?? '',
      credential: import.meta.env['VITE_TURN_CREDENTIAL'] ?? '',
    },
  ];
}

function defaultName(role: PlayerRole): string {
  return role === 'vr' ? 'VR-Spieler' : role === 'handheld' ? 'Handy' : 'Desktop';
}

/** Wie viele Chat-Zeilen im Menü der Brille stehen. */
const CHAT_ROWS = 8;

/**
 * Was auf dem Schild am Handgelenk landet, wenn eine Zeile ankommt.
 *
 * Ein Konfig-Code steht dort **nicht**: 24 Zeichen aus einem Alphabet ohne
 * Bedeutung sind in einer Brille nicht zu lesen und erst recht nicht zu
 * merken. Die Meldung sagt, *dass* einer da ist und wofür — abgeholt wird er am
 * PC, dafür ist er ja geschickt worden.
 */
function chatNotice(entry: ChatEntry): string {
  if (entry.kind !== 'code') return `${entry.name}: ${entry.text}`;
  const what = entry.note ? ` (${entry.note})` : '';
  return `${entry.name}: Konfig-Code${what} · ${entry.text.length} Zeichen`;
}
