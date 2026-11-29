import { io, Socket } from 'socket.io-client';
import { getServerUrl } from './runtimeConfig';

export type SocketConnectionState = 'idle' | 'connected' | 'reconnecting' | 'disconnected';

let socket: Socket | null = null;
let connectionState: SocketConnectionState = 'idle';
const listeners = new Set<(state: SocketConnectionState) => void>();

function setConnectionState(next: SocketConnectionState) {
  if (connectionState === next) return;
  connectionState = next;
  listeners.forEach((fn) => fn(next));
}

export function getConnectionState(): SocketConnectionState {
  return connectionState;
}

export function subscribeConnectionState(fn: (state: SocketConnectionState) => void): () => void {
  listeners.add(fn);
  fn(connectionState);
  return () => { listeners.delete(fn); };
}

export function reconnectSocket(): void {
  if (socket && !socket.connected) {
    setConnectionState('reconnecting');
    socket.connect();
  }
}

export function connectSocket(token: string): Socket {
  if (socket?.connected) return socket;

  // '/' (web) resuelve contra el origin actual; en Electron hace falta la URL
  // absoluta del servidor configurado. Ver lib/runtimeConfig.ts.
  socket = io(getServerUrl() || '/', {
    auth: { token },
    transports: ['websocket', 'polling'],
  });

  socket.on('connect', () => {
    setConnectionState('connected');
    if (import.meta.env.DEV) console.log('[Socket] Connected:', socket?.id);
  });

  socket.on('disconnect', (reason) => {
    setConnectionState(reason === 'io client disconnect' ? 'idle' : 'reconnecting');
    if (import.meta.env.DEV) console.log('[Socket] Disconnected:', reason);
  });

  // Este sí queda en producción: no expone datos y es lo primero que se mira
  // cuando alguien reporta "no me llegan los mensajes".
  socket.on('connect_error', (err) => {
    setConnectionState('disconnected');
    console.error('[Socket] Connection error:', err.message);
  });

  return socket;
}

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  setConnectionState('idle');
}

export function getSocket(): Socket | null {
  return socket;
}
