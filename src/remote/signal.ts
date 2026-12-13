/**
 * **Finden und Verbinden** — über dieselbe Vermittlung wie das Zusammenspielen
 * (Trystero, Nostr-Relays, `net/TrysteroTransport.ts`), nur in einem eigenen
 * Raum: `fernrender-<Kopplungscode>` (`protocol.pairingRoom`).
 *
 * Ein Browser kann das eigene Netz nicht absuchen (kein mDNS, kein
 * Portscan), und eine `ws://`-Verbindung zu einer Adresse im WLAN verbietet
 * eine Seite über `https://` ohnehin (Mixed Content). Also meldet sich der Mac
 * in einem Raum, den nur kennt, wer den Code kennt, und die Brille sieht dort,
 * wer sich gemeldet hat. Über diesen Raum läuft nur der Handschlag (SDP und
 * ICE-Kandidaten); Video und Posen laufen danach über eine eigene, direkte
 * `RTCPeerConnection` — im selben WLAN über die Host-Kandidaten, also ohne
 * Umweg über das Internet.
 */
import type { JoinRoom, JsonValue, MessageAction, Room } from '@trystero-p2p/core';
import { pairingRoom, type HostAnnounce } from './protocol';

/** Handschlag zwischen Brille und Mac — gezielt an einen Peer. */
export type SignalMessage =
  /** `mode`: `codec` (WebCodecs über Datenkanal) oder `track` (Videospur, Rückfall). */
  | { t: 'offer'; sdp: string; mode: 'codec' | 'track' }
  | { t: 'answer'; sdp: string }
  | { t: 'ice'; candidate: RTCIceCandidateInit | null }
  | { t: 'bye' };

export interface SignalEvents {
  /** Ein Host hat sich gemeldet (oder neu gemeldet). */
  host?(peerId: string, info: HostAnnounce): void;
  /** Jemand ist gegangen. */
  leave?(peerId: string): void;
  /** Ein Client ist dazugekommen — der Host meldet sich dann gleich bei ihm. */
  join?(peerId: string): void;
  signal?(peerId: string, message: SignalMessage): void;
  status?(text: string): void;
}

const STRATEGIES: Record<string, () => Promise<{ joinRoom: JoinRoom }>> = {
  nostr: () => import('trystero'),
  mqtt: () => import('@trystero-p2p/mqtt'),
  torrent: () => import('@trystero-p2p/torrent'),
};

/** Dieselbe Kennung wie beim Zusammenspielen — die Relays sehen nur Hashes davon. */
const APP_ID = 'baumgartner-vr';

export class PairingSignal {
  private room: Room | null = null;
  private announceAction: MessageAction<JsonValue> | null = null;
  private signalAction: MessageAction<JsonValue> | null = null;

  constructor(private readonly events: SignalEvents) {}

  /** Den Kopplungsraum betreten. `strategy` wie `?net=` beim Zusammenspielen. */
  async join(code: string, strategy = 'nostr'): Promise<void> {
    const load = STRATEGIES[strategy] ?? STRATEGIES['nostr']!;
    const { joinRoom } = await load();
    this.events.status?.(`Suche über ${strategy} …`);
    const room = joinRoom({ appId: APP_ID, password: code }, pairingRoom(code), {
      onJoinError: (details) => this.events.status?.(`Fehler: ${details.error}`),
    });
    this.room = room;
    const announce = room.makeAction<JsonValue>('rhost');
    const signal = room.makeAction<JsonValue>('rsig');
    this.announceAction = announce;
    this.signalAction = signal;
    announce.onMessage = (data, { peerId }) => {
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        this.events.host?.(peerId, data as unknown as HostAnnounce);
      }
    };
    signal.onMessage = (data, { peerId }) => {
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        this.events.signal?.(peerId, data as unknown as SignalMessage);
      }
    };
    room.onPeerJoin = (peerId) => {
      this.events.status?.(`${Object.keys(room.getPeers()).length} Gerät(e) im Kopplungsraum`);
      this.events.join?.(peerId);
    };
    room.onPeerLeave = (peerId) => {
      this.events.status?.(`${Object.keys(room.getPeers()).length} Gerät(e) im Kopplungsraum`);
      this.events.leave?.(peerId);
    };
    this.events.status?.('Im Kopplungsraum — warte auf Geräte …');
  }

  /** Der Host meldet sich — an alle oder an einen. */
  announce(info: HostAnnounce, target?: string): void {
    void this.announceAction
      ?.send(info as unknown as JsonValue, target ? { target } : undefined)
      .catch(() => undefined);
  }

  signal(peerId: string, message: SignalMessage): void {
    void this.signalAction
      ?.send(message as unknown as JsonValue, { target: peerId })
      .catch(() => undefined);
  }

  leave(): void {
    const room = this.room;
    this.room = null;
    void room?.leave().catch(() => undefined);
  }
}

/**
 * STUN nur zur Sicherheit: Im selben WLAN reichen die Host-Kandidaten, und
 * genau die will man — der Weg über die öffentliche Adresse wäre ein Umweg
 * durch den Router.
 */
export const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
