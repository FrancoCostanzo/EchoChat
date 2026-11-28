import {
  Room,
  RoomEvent,
  Track,
  type LocalTrackPublication,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';

/*
 * Transporte de medios por SFU (LiveKit) para llamadas grupales.
 *
 * El ciclo de vida de la llamada (timbre, aceptar, quién entra o sale, mute)
 * sigue yendo por Socket.IO igual que en la malla P2P: esto sólo reemplaza las
 * RTCPeerConnection. La identidad de cada participante en la sala es su user id,
 * así que los tiles del callStore se casan sin traducir nada.
 */

export type SfuSource = 'audio' | 'video' | 'screen';

export interface SfuHandlers {
  /** Cambió lo que se recibe de un participante (cámara+micro y/o pantalla). */
  onStreams: (userId: string, patch: { stream?: MediaStream; screenStream?: MediaStream | null }) => void;
  /** Se cortó la conexión con el SFU y no se pudo recuperar. */
  onDisconnected: () => void;
}

const SOURCE: Record<SfuSource, Track.Source> = {
  audio: Track.Source.Microphone,
  video: Track.Source.Camera,
  screen: Track.Source.ScreenShare,
};

function isScreen(source: Track.Source): boolean {
  return source === Track.Source.ScreenShare || source === Track.Source.ScreenShareAudio;
}

export class SfuRoom {
  private room: Room;
  /** userId → pistas recibidas, separadas en cámara/micro y pantalla. */
  private remote = new Map<string, { cam: MediaStreamTrack[]; screen: MediaStreamTrack[] }>();
  private leaving = false;

  constructor(private handlers: SfuHandlers) {
    // adaptiveStream baja la calidad de los tiles chicos; dynacast deja de
    // mandar las capas que nadie mira. Las dos ahorran ancho de banda.
    this.room = new Room({ adaptiveStream: true, dynacast: true });
    this.room
      .on(RoomEvent.TrackSubscribed, (track, pub, participant) => this.onTrack(track, pub, participant, true))
      .on(RoomEvent.TrackUnsubscribed, (track, pub, participant) => this.onTrack(track, pub, participant, false))
      .on(RoomEvent.ParticipantDisconnected, (participant) => { this.remote.delete(participant.identity); })
      .on(RoomEvent.Disconnected, () => { if (!this.leaving) this.handlers.onDisconnected(); });
  }

  async connect(url: string, token: string): Promise<void> {
    await this.room.connect(url, token, { autoSubscribe: true });
  }

  /** Publica las pistas de un MediaStream local (micrófono y/o cámara). */
  async publishStream(stream: MediaStream): Promise<void> {
    for (const track of stream.getAudioTracks()) await this.publish(track, 'audio');
    for (const track of stream.getVideoTracks()) await this.publish(track, 'video');
  }

  async publish(track: MediaStreamTrack, source: SfuSource): Promise<void> {
    const pub = await this.room.localParticipant.publishTrack(track, {
      source: SOURCE[source],
      // La pantalla se ve mejor en una sola capa nítida que en simulcast borroso.
      simulcast: source !== 'screen',
    });
    // El track del navegador puede venir apagado ("entrar silenciado").
    if (!track.enabled) await pub.mute();
  }

  async unpublish(track: MediaStreamTrack): Promise<void> {
    const pub = this.findLocal(track);
    if (pub?.track) await this.room.localParticipant.unpublishTrack(pub.track, false);
  }

  /** Mutear deja de mandar la pista (no sólo silencio): ahorra subida. */
  async setMuted(track: MediaStreamTrack, muted: boolean): Promise<void> {
    const pub = this.findLocal(track);
    if (!pub) return;
    if (muted) await pub.mute();
    else await pub.unmute();
  }

  /** Cambio de micrófono o cámara en plena llamada, sin republicar. */
  async replace(oldTrack: MediaStreamTrack, next: MediaStreamTrack): Promise<void> {
    const pub = this.findLocal(oldTrack);
    if (pub?.track) await pub.track.replaceTrack(next, { userProvidedTrack: true });
  }

  disconnect(): void {
    this.leaving = true;
    this.remote.clear();
    void this.room.disconnect();
  }

  private findLocal(track: MediaStreamTrack): LocalTrackPublication | undefined {
    return [...this.room.localParticipant.trackPublications.values()]
      .find((p) => p.track?.mediaStreamTrack === track);
  }

  private onTrack(track: RemoteTrack, pub: RemoteTrackPublication, participant: RemoteParticipant, added: boolean) {
    const uid = participant.identity;
    const entry = this.remote.get(uid) ?? { cam: [], screen: [] };
    const list = isScreen(pub.source) ? entry.screen : entry.cam;
    const mst = track.mediaStreamTrack;
    const at = list.indexOf(mst);
    if (added && at < 0) list.push(mst);
    if (!added && at >= 0) list.splice(at, 1);
    this.remote.set(uid, entry);

    // Objetos nuevos en cada cambio: el <video> del tile re-engancha el srcObject.
    if (isScreen(pub.source)) {
      this.handlers.onStreams(uid, { screenStream: entry.screen.length ? new MediaStream(entry.screen) : null });
    } else {
      this.handlers.onStreams(uid, { stream: new MediaStream(entry.cam) });
    }
  }
}
