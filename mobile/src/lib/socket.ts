import { io, type Socket } from "socket.io-client";
import { getServerUrl } from "./serverConfig";

let socket: Socket | null = null;

export function connectSocket(token: string): Socket {
  if (socket) return socket;

  // En React Native el transporte "polling" de engine.io anda mal (XHR sin
  // cookies ni origin); se va directo por websocket.
  socket = io(getServerUrl(), {
    auth: { token },
    transports: ["websocket"],
  });

  socket.on("connect_error", (err) => {
    console.warn("[Socket] Connection error:", err.message);
  });

  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
}

export function getSocket(): Socket | null {
  return socket;
}
