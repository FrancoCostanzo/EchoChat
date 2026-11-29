# EchoChat Mobile

App de Android e iOS hecha con **Expo + React Native**, **HeroUI Native** y **Uniwind** (Tailwind 4).

Usa el sistema visual **Lienzo Espacial** de la web (`docs/SPATIAL_CANVAS.md`): los tokens están en `src/global.css`; las fuentes Satoshi y Clash Display se cargan desde Fontshare (`src/lib/fonts.ts`).

Por ahora incluye:

- Elegir el servidor e iniciar sesión, con 2FA.
- Barra inferior flotante: Chats, Llamadas y Contactos (próximamente) y Ajustes (tema e idioma).
- Lista de chats con búsqueda, filtros, no leídos, borradores, typing y presencia.
- Conversación en tiempo real:
  - Mensajes agrupados por autor, separadores por día y tildes de enviado, entregado y leído.
  - Formato del texto y @menciones.
  - Long-press para reaccionar, responder, copiar, editar y eliminar; deslizar para responder.
  - Envío optimista con reintento.

## Probar en Android (sin Android Studio)

1. Levantá el backend como siempre (`cd backend && npm run dev`). El backend escucha en todas las interfaces, en el puerto 3000.
2. Instalá **Expo Go** desde Play Store en el teléfono. El teléfono y la PC tienen que estar en la misma red Wi-Fi.
3. Arrancá Metro:

   ```bash
   cd mobile && npm install && npm start
   ```

4. Escaneá el QR con Expo Go.
5. En la pantalla de servidor, escribí la IP de la PC en la red local, por ejemplo `http://192.168.0.10:3000`. `localhost` no sirve: en el teléfono, `localhost` es el propio teléfono.

Si no conecta, revisá que el Firewall de Windows permita conexiones entrantes al puerto 3000 (backend) y al 8081 (Metro).

## Estructura

| Carpeta | Responsabilidad |
|---------|-----------------|
| `src/app/` | Rutas de expo-router (`server`, `login`, `(app)/` con sesión) |
| `src/lib/` | `api.ts`, `endpoints.ts`, `socket.ts`, `serverConfig.ts`, `tokenStorage.ts`, i18n |
| `src/stores/` | Zustand (`authStore`, `chatStore`) |
| `src/locales/` | Traducciones `es`, `en` y `pt` |
| `src/components/` | UI reutilizable |

- Los tipos de la API se importan del frontend con `@shared/types/*`, que apunta a `../frontend/src/types/*`. Son `import type`, así que no viaja código del frontend al bundle.
- El JWT se guarda en el llavero del sistema con `expo-secure-store`. La URL del servidor se guarda en AsyncStorage.
- La sesión se registra con `device_type: 'mobile'`.

## Próximos pasos

- Adjuntos e imágenes. Las URLs firmadas de MinIO tienen que usar un host que el teléfono pueda alcanzar.
- Notificaciones push con `expo-notifications`.
- Llamadas con `@livekit/react-native`. Necesitan un *development build* (`eas build --profile development`), porque Expo Go no incluye WebRTC.
- iOS: builds con EAS en la nube y prueba con TestFlight (requiere la cuenta de Apple Developer).
