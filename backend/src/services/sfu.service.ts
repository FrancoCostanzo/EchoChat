import {
  AccessToken,
  EgressClient,
  EncodedFileOutput,
  EncodedFileType,
  S3Upload,
  WebhookReceiver,
  type EgressInfo,
  type WebhookEvent,
} from 'livekit-server-sdk';
import config from '../config';
import { storage } from '../config/storage';

/** Sala de LiveKit de una llamada. El nombre lo decide el backend, nunca el cliente. */
export function roomName(callId: string): string {
  return `call-${callId}`;
}

/** Dónde deja Egress la grabación: el bucket de grabaciones del almacenamiento S3. */
export const RECORDINGS_BUCKET = 'messaging-recordings';

/**
 * Integración con LiveKit (SFU de las llamadas grupales, Fase 5.2) y su Egress
 * (grabación, Fase 5.4). El resto del backend no conoce el SDK.
 */
class SfuService {
  /** ¿Hay SFU configurado? Sin él las grupales siguen por la malla P2P. */
  get enabled(): boolean {
    const { url, apiKey, apiSecret } = config.livekit;
    return Boolean(url && apiKey && apiSecret);
  }

  /** ¿Se puede grabar? Hace falta el SFU, Egress y un almacenamiento S3 al que Egress suba. */
  get recordingEnabled(): boolean {
    return this.enabled && config.livekit.recording && storage.driver === 's3';
  }

  /** Token de acceso a la sala, con la identidad = id del usuario. Vale 2 horas. */
  async createToken(callId: string, user: { id: string; name: string }): Promise<string> {
    const token = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, {
      identity: user.id,
      name: user.name,
      ttl: '2h',
    });
    token.addGrant({
      room: roomName(callId),
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      // Nadie fuera del backend manda datos ni cambia su propia metadata.
      canPublishData: false,
      canUpdateOwnMetadata: false,
    });
    return token.toJwt();
  }

  private egress(): EgressClient {
    return new EgressClient(config.livekit.apiUrl, config.livekit.apiKey, config.livekit.apiSecret);
  }

  /** Arranca la grabación compuesta de la sala (grilla de todos) a un MP4 en S3. */
  async startRecording(callId: string, objectKey: string): Promise<EgressInfo> {
    const s3 = config.storage.s3;
    const endpoint = config.livekit.egressS3Endpoint
      || `${s3.useSSL ? 'https' : 'http'}://${s3.endPoint}:${s3.port}`;
    const output = new EncodedFileOutput({
      fileType: EncodedFileType.MP4,
      filepath: objectKey,
      output: {
        case: 's3',
        value: new S3Upload({
          accessKey: s3.accessKey,
          secret: s3.secretKey,
          region: s3.region || 'us-east-1',
          endpoint,
          bucket: `${config.storage.bucketPrefix}${RECORDINGS_BUCKET}`,
          forcePathStyle: s3.pathStyle,
        }),
      },
    });
    return this.egress().startRoomCompositeEgress(roomName(callId), output, { layout: 'grid' });
  }

  async stopRecording(egressId: string): Promise<EgressInfo> {
    return this.egress().stopEgress(egressId);
  }

  /** Valida la firma del webhook (JWT con el sha256 del cuerpo) y lo decodifica. */
  async receiveWebhook(body: string, authHeader: string | undefined): Promise<WebhookEvent> {
    const receiver = new WebhookReceiver(config.livekit.apiKey, config.livekit.apiSecret);
    return receiver.receive(body, authHeader);
  }
}

export default new SfuService();
