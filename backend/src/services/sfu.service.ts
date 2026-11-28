import { AccessToken } from 'livekit-server-sdk';
import config from '../config';

/** Sala de LiveKit de una llamada. El nombre lo decide el backend, nunca el cliente. */
export function roomName(callId: string): string {
  return `call-${callId}`;
}

/**
 * Integración con LiveKit (SFU de las llamadas grupales, Fase 5.2). El resto del
 * backend no conoce el SDK.
 */
class SfuService {
  /** ¿Hay SFU configurado? Sin él las grupales siguen por la malla P2P. */
  get enabled(): boolean {
    const { url, apiKey, apiSecret } = config.livekit;
    return Boolean(url && apiKey && apiSecret);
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
}

export default new SfuService();
