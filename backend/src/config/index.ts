import os from 'os';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

interface OidcProvider {
  name: string;
  label: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  scopes: string;
}

/**
 * Forma completa de la configuración del backend. Todo sale de `process.env`,
 * o sea que todo llega como `string | undefined` y acá se convierte: los
 * `parseInt` y las comparaciones contra `'true'` son la frontera entre el
 * entorno y el resto del código.
 *
 * Los campos sin valor por defecto (`jwt.secret`, `messageEnc.key`) quedan
 * `string | undefined` a propósito: son obligatorios en producción y el tipo
 * refleja que pueden faltar.
 */
interface AppConfig {
  env: string;
  port: number;
  /** Identifica a esta instancia en los logs y en el estado de los cron jobs. */
  instanceId: string;
  jobs: { enabled: boolean };
  db: {
    /** Motor de base de datos (`DB_CLIENT`). Ver docs/MULTI_DB.md. */
    client: DbClient;
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
    min: number;
    max: number;
    /** SQL Server: conexión cifrada (`DB_ENCRYPT`) y aceptar certificados propios (`DB_TRUST_SERVER_CERT`). */
    encrypt: boolean;
    trustServerCertificate: boolean;
  };
  redis: { url: string };
  jwt: {
    secret: string | undefined;
    expiresIn: string;
    refreshExpiresIn: string;
  };
  storage: {
    driver: 's3' | 'local';
    /** Se antepone a cada bucket (en AWS los nombres de bucket son globales). */
    bucketPrefix: string;
    s3: {
      endPoint: string;
      port: number;
      accessKey: string;
      secretKey: string;
      useSSL: boolean;
      region: string;
      pathStyle: boolean;
      publicEndPoint: string;
      publicPort: number;
      publicUseSSL: boolean;
    };
    local: {
      dir: string;
      publicUrl: string;
      /** Vacío = se deriva de JWT_SECRET. */
      secret: string;
    };
  };
  ldap: {
    enabled: boolean;
    url: string;
    bindDn: string;
    bindPassword: string;
    baseDn: string;
    userFilter: string;
    timeoutMs: number;
    tlsRejectUnauthorized: boolean;
    syncEnabled: boolean;
    syncCron: string;
    deprovision: boolean;
    syncRoles: boolean;
    groupRoleMap: Record<string, string>;
    defaultRole: string;
    attr: {
      username: string;
      displayName: string;
      email: string;
      department: string;
      jobTitle: string;
      memberOf: string;
      accountControl: string;
      externalId: string;
    };
  };
  oidc: {
    enabled: boolean;
    redirectBase: string;
    frontendUrl: string;
    defaultRole: string;
    providers: Record<string, OidcProvider>;
  };
  scim: { enabled: boolean; token: string; defaultRole: string };
  messageEnc: { key: string | undefined; keyId: string };
  /** Web Push (VAPID). Sin las dos claves el canal push queda deshabilitado. */
  push: { publicKey: string; privateKey: string; subject: string };
  /**
   * Push de la app móvil vía el servicio de Expo (que entrega por FCM/APNs).
   * Sólo sale tráfico a Expo si algún teléfono registró un token.
   */
  expoPush: { enabled: boolean; accessToken: string };
  /** SMTP. Sin `host` el canal email queda deshabilitado. */
  mail: { host: string; port: number; secure: boolean; user: string; pass: string; from: string };
  /** URL pública del frontend, para los links de los emails. */
  appUrl: string;
  /** Servidores ICE para WebRTC. TURN con credenciales temporales (coturn `use-auth-secret`). */
  ice: { stunUrls: string[]; turnUrls: string[]; turnSecret: string; turnTtlSeconds: number };
  /** Antivirus (clamd por TCP). Sin `host` el escaneo queda en 'skipped'. */
  antivirus: { host: string; port: number; timeoutMs: number; required: boolean; maxBytes: number };
  /** Vista previa de links: el backend pide la página para leer título, descripción e imagen. */
  linkPreview: { enabled: boolean; allowPrivate: boolean; timeoutMs: number };
  /**
   * SFU LiveKit para llamadas grupales. Sin `url`/`apiKey`/`apiSecret` las grupales
   * siguen por la malla P2P. `recording` necesita además el servicio Egress.
   */
  livekit: {
    url: string;
    apiUrl: string;
    apiKey: string;
    apiSecret: string;
    recording: boolean;
    egressS3Endpoint: string;
  };
  cors: { origins: string[] };
  rateLimit: { windowMs: number; max: number; passwordResetMax: number };
  log: { level: string };
}

/** "a, b,c" → ['a', 'b', 'c']; vacío → []. */
function list(raw: string | undefined): string[] {
  return String(raw || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/** Motores soportados. Se van sumando por etapas (docs/MULTI_DB.md). */
const DB_CLIENTS = ['postgres', 'mssql'] as const;
export type DbClient = (typeof DB_CLIENTS)[number];

function parseDbClient(raw: string | undefined): DbClient {
  const value = (raw || 'postgres').trim().toLowerCase();
  if (!(DB_CLIENTS as readonly string[]).includes(value)) {
    throw new Error(`DB_CLIENT="${raw}" no está soportado. Opciones: ${DB_CLIENTS.join(', ')}.`);
  }
  return value as DbClient;
}

/** Convierte una variable de entorno numérica, cayendo al default si no es válida. */
function num(raw: string | undefined, fallback: number): number {
  return parseInt(raw ?? '', 10) || fallback;
}

/** `S3_<name>` y, si no está, el nombre histórico `MINIO_<name>`. */
function s3Env(name: string): string | undefined {
  return process.env[`S3_${name}`] || process.env[`MINIO_${name}`];
}

/**
 * Origin del cliente de escritorio (Electron). El renderer se sirve por un
 * esquema propio `app://` en vez de http, así que su `Origin` es fijo y no
 * depende de dónde esté instalado — ver desktop/src/main/protocol.ts.
 *
 * Va siempre en la allowlist en vez de pedirle a cada admin que lo agregue a
 * mano: el instalador es el mismo para todas las organizaciones. No debilita
 * nada, porque quien autoriza de verdad es el JWT, no el origin.
 */
export const DESKTOP_ORIGIN = 'app://echochat';

/**
 * `CORS_ORIGIN` acepta varios origins separados por comas — hacen falta al
 * menos dos en cuanto convive la web con la app de escritorio, y suele haber
 * más (dominio viejo y nuevo durante una migración, staging, etc.).
 */
function parseCorsOrigins(raw: string | undefined): string[] {
  const configured = String(raw || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);

  return [...new Set([...configured, DESKTOP_ORIGIN])];
}

// Parsea "CN=Admins,OU=x=admin; CN=Staff,OU=y=user" → { 'cn=admins,ou=x': 'admin', ... }.
// La clave (DN del grupo) se normaliza a minúsculas para comparar sin depender del casing del directorio.
function parseGroupRoleMap(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  const map: Record<string, string> = {};
  for (const pair of String(raw).split(';')) {
    const idx = pair.lastIndexOf('=');
    if (idx <= 0) continue;
    const dn = pair.slice(0, idx).trim().toLowerCase();
    const role = pair.slice(idx + 1).trim();
    if (dn && role) map[dn] = role;
  }
  return map;
}

// Construye el registro de proveedores OIDC a partir de OIDC_PROVIDERS=azure,google,...
// Para cada nombre P lee OIDC_<P>_ISSUER / _CLIENT_ID / _CLIENT_SECRET / _SCOPES / _LABEL.
// Sólo se registran los que tengan issuer + client_id + client_secret completos.
function parseOidcProviders(rawList: string | undefined): Record<string, OidcProvider> {
  const providers: Record<string, OidcProvider> = {};
  if (!rawList) return providers;
  for (const name of String(rawList).split(',').map((s) => s.trim()).filter(Boolean)) {
    const key = name.toLowerCase();
    const env = (suffix: string) => process.env[`OIDC_${name.toUpperCase()}_${suffix}`];
    const issuer = env('ISSUER');
    const clientId = env('CLIENT_ID');
    const clientSecret = env('CLIENT_SECRET');
    if (!issuer || !clientId || !clientSecret) continue;
    providers[key] = {
      name: key,
      label: env('LABEL') || name,
      issuer,
      clientId,
      clientSecret,
      scopes: (env('SCOPES') || 'openid profile email').trim(),
    };
  }
  return providers;
}

const config: AppConfig = {
  env: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 3000),

  instanceId: `${os.hostname()}:${process.pid}`,

  jobs: {
    // Poner RUN_JOBS=false en instancias que sólo deban atender tráfico. Con
    // varias instancias, además, sólo una ejecuta cada corrida (lock en Redis).
    enabled: process.env.RUN_JOBS !== 'false',
  },

  db: {
    client: parseDbClient(process.env.DB_CLIENT),
    host: process.env.DB_HOST || 'localhost',
    port: num(process.env.DB_PORT, parseDbClient(process.env.DB_CLIENT) === 'mssql' ? 1433 : 5432),
    database: process.env.DB_NAME || 'echochat',
    user: process.env.DB_USER || 'echochat',
    password: process.env.DB_PASSWORD || '',
    min: num(process.env.DB_POOL_MIN, 2),
    max: num(process.env.DB_POOL_MAX, 20),
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERT !== 'false',
  },

  // Estado compartido entre instancias (adapter de Socket.IO, presencia, rate
  // limit). Sin REDIS_URL el backend funciona, pero sólo en una instancia.
  redis: {
    url: process.env.REDIS_URL || '',
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  },

  // Almacenamiento de archivos. `s3` sirve para cualquier servicio compatible
  // (MinIO, AWS S3, R2, Wasabi, B2, Garage…); `local` guarda en disco. Las
  // variables S3_* tienen prioridad; las MINIO_* siguen funcionando.
  storage: {
    driver: process.env.STORAGE_DRIVER === 'local' ? 'local' : 's3',
    bucketPrefix: process.env.STORAGE_BUCKET_PREFIX || '',
    s3: {
      endPoint: s3Env('ENDPOINT') || 'localhost',
      port: num(s3Env('PORT'), 9000),
      accessKey: s3Env('ACCESS_KEY') || 'minioadmin',
      secretKey: s3Env('SECRET_KEY') || 'minioadmin',
      useSSL: s3Env('USE_SSL') === 'true',
      region: s3Env('REGION') || '',
      // MinIO y la mayoría de los self-hosted usan path-style; AWS, virtual-host.
      pathStyle: s3Env('PATH_STYLE') !== 'false',
      publicEndPoint: s3Env('PUBLIC_ENDPOINT') || s3Env('ENDPOINT') || 'localhost',
      publicPort: num(s3Env('PUBLIC_PORT') || s3Env('PORT'), 9000),
      publicUseSSL: (s3Env('PUBLIC_USE_SSL') || s3Env('USE_SSL')) === 'true',
    },
    local: {
      dir: process.env.STORAGE_LOCAL_DIR || path.resolve(__dirname, '../../storage-data'),
      publicUrl: (process.env.STORAGE_PUBLIC_URL || '').replace(/\/$/, ''),
      secret: process.env.STORAGE_LOCAL_SECRET || '',
    },
  },

  ldap: {
    enabled: process.env.LDAP_ENABLED === 'true',
    url: process.env.LDAP_URL || '',                       // ej: ldap://dc.empresa.local:389
    bindDn: process.env.LDAP_BIND_DN || '',                // cuenta de servicio
    bindPassword: process.env.LDAP_BIND_PASSWORD || '',
    baseDn: process.env.LDAP_BASE_DN || '',                // base de búsqueda de usuarios
    // {{username}} se reemplaza por el usuario en authenticate(); en fetchAllUsers se usa tal cual.
    userFilter: process.env.LDAP_USER_FILTER || '(objectClass=person)',
    timeoutMs: num(process.env.LDAP_TIMEOUT_MS, 10000),
    tlsRejectUnauthorized: process.env.LDAP_TLS_REJECT_UNAUTHORIZED !== 'false',

    // Sincronización automática (job cron). Independiente de la importación manual.
    syncEnabled: process.env.LDAP_SYNC_ENABLED === 'true',
    syncCron: process.env.LDAP_SYNC_CRON || '0 */6 * * *', // cada 6 horas por defecto
    // Al sincronizar, deshabilitar en EchoChat a los usuarios LDAP que ya no aparecen
    // en el directorio (o que AD marca como cuenta deshabilitada). Off por defecto.
    deprovision: process.env.LDAP_DEPROVISION === 'true',
    // Sincronizar roles desde grupos del directorio. Requiere groupRoleMap configurado.
    syncRoles: process.env.LDAP_SYNC_ROLES === 'true',
    groupRoleMap: parseGroupRoleMap(process.env.LDAP_GROUP_ROLE_MAP),
    defaultRole: process.env.LDAP_DEFAULT_ROLE || 'user',

    attr: {
      username: process.env.LDAP_ATTR_USERNAME || 'sAMAccountName',
      displayName: process.env.LDAP_ATTR_DISPLAY_NAME || 'displayName',
      email: process.env.LDAP_ATTR_EMAIL || 'mail',
      department: process.env.LDAP_ATTR_DEPARTMENT || 'department',
      jobTitle: process.env.LDAP_ATTR_JOB_TITLE || 'title',
      // Grupos del usuario (para mapear a roles) y flag de cuenta deshabilitada (AD).
      memberOf: process.env.LDAP_ATTR_MEMBER_OF || 'memberOf',
      accountControl: process.env.LDAP_ATTR_ACCOUNT_CONTROL || 'userAccountControl',
      // Atributo del id estable. objectGUID (AD) viene binario → se serializa a hex.
      externalId: process.env.LDAP_ATTR_EXTERNAL_ID || 'objectGUID',
    },
  },

  // SSO por OpenID Connect (Azure AD, Google Workspace, Okta, etc.).
  oidc: {
    enabled: process.env.OIDC_ENABLED === 'true',
    // Base pública del backend para armar el redirect_uri que se registra en el IdP.
    // Debe ser accesible desde el navegador del usuario. Si falta, se deriva del request.
    redirectBase: process.env.OIDC_REDIRECT_BASE || '',
    // A dónde vuelve el navegador tras el login (página que lee el token del fragmento).
    // Por defecto el mismo origen del frontend (CORS_ORIGIN) + /auth/callback.
    frontendUrl: process.env.OIDC_FRONTEND_URL || '',
    // Rol asignado a los usuarios creados por JIT provisioning.
    defaultRole: process.env.OIDC_DEFAULT_ROLE || 'user',
    providers: parseOidcProviders(process.env.OIDC_PROVIDERS),
  },

  // SCIM 2.0 — aprovisionamiento/desaprovisionamiento que empujan Okta/Azure.
  scim: {
    enabled: process.env.SCIM_ENABLED === 'true',
    // Bearer token estático que el IdP presenta en cada request. Largo y secreto.
    token: process.env.SCIM_TOKEN || '',
    // Rol asignado a los usuarios aprovisionados por SCIM.
    defaultRole: process.env.SCIM_DEFAULT_ROLE || 'user',
  },

  // Cifrado de contenido de mensajes en reposo (AES-256-GCM). La clave maestra
  // (32 bytes en base64) deriva la clave de cifrado y la de búsqueda (índice ciego).
  messageEnc: {
    key: process.env.MESSAGE_ENC_KEY,
    keyId: process.env.MESSAGE_ENC_KEY_ID || 'v1',
  },

  push: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    // Contacto que los servicios de push (Google, Mozilla, Apple) usan si hay
    // un problema con los envíos: un mailto: o la URL de la instalación.
    subject: process.env.VAPID_SUBJECT || 'mailto:admin@localhost',
  },
  expoPush: {
    // Apagable para instalaciones que no pueden hablar con servicios externos.
    enabled: process.env.EXPO_PUSH_ENABLED !== 'false',
    // Opcional: sólo si en la cuenta de Expo se activó "Enhanced Security for Push".
    accessToken: process.env.EXPO_ACCESS_TOKEN || '',
  },

  mail: {
    host: process.env.SMTP_HOST || '',
    port: num(process.env.SMTP_PORT, 587),
    // true = TLS directo (puerto 465); false = STARTTLS si el servidor lo ofrece.
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'EchoChat <no-reply@localhost>',
  },

  appUrl: (process.env.APP_URL
    || parseCorsOrigins(process.env.CORS_ORIGIN).find((o) => o.startsWith('http'))
    || 'http://localhost:5173').replace(/\/$/, ''),

  livekit: {
    // URL que usan los navegadores (ws:// o wss://).
    url: (process.env.LIVEKIT_URL || '').replace(/\/$/, ''),
    // URL con la que el backend le habla a la API de LiveKit; por defecto la misma
    // con http(s). En Docker suele ser la interna: http://livekit:7880.
    apiUrl: (process.env.LIVEKIT_API_URL || (process.env.LIVEKIT_URL || '').replace(/^ws/, 'http')).replace(/\/$/, ''),
    apiKey: process.env.LIVEKIT_API_KEY || '',
    apiSecret: process.env.LIVEKIT_API_SECRET || '',
    recording: process.env.LIVEKIT_RECORDING_ENABLED === 'true',
    // Cómo llega Egress al S3/MinIO donde deja el archivo (puede no ser el mismo
    // host que usa el backend: dentro de Docker, http://minio:9000).
    egressS3Endpoint: process.env.LIVEKIT_EGRESS_S3_ENDPOINT || '',
  },

  linkPreview: {
    enabled: process.env.LINK_PREVIEW_ENABLED !== 'false',
    // true = también links a IPs privadas (wikis o sistemas de la intranet). Deja
    // que cualquier usuario haga que el backend pida URLs internas: sólo si la red
    // interna no tiene servicios sin autenticar.
    allowPrivate: process.env.LINK_PREVIEW_ALLOW_PRIVATE === 'true',
    timeoutMs: num(process.env.LINK_PREVIEW_TIMEOUT_MS, 5000),
  },

  ice: {
    // Sin ICE_STUN_URLS se usa el STUN público de Google, como antes. En una
    // intranet sin salida a internet conviene apuntarlo al propio coturn.
    stunUrls: list(process.env.ICE_STUN_URLS ?? 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302'),
    turnUrls: list(process.env.TURN_URLS),
    turnSecret: process.env.TURN_SECRET || '',
    turnTtlSeconds: num(process.env.TURN_TTL_SECONDS, 12 * 60 * 60),
  },

  antivirus: {
    host: process.env.CLAMAV_HOST || '',
    port: num(process.env.CLAMAV_PORT, 3310),
    timeoutMs: num(process.env.CLAMAV_TIMEOUT_MS, 30000),
    // true = si clamd no responde, la subida se rechaza en vez de guardarse sin escanear.
    required: process.env.CLAMAV_REQUIRED === 'true',
    // Igual al StreamMaxLength por defecto de clamd (25 MB): más grande, clamd corta
    // el stream con error. Los archivos que lo superan quedan en 'skipped'.
    maxBytes: num(process.env.CLAMAV_MAX_MB, 25) * 1024 * 1024,
  },

  cors: {
    origins: parseCorsOrigins(process.env.CORS_ORIGIN),
  },

  rateLimit: {
    windowMs: num(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: num(process.env.RATE_LIMIT_MAX, 100),
    // Pedidos de "olvidé mi contraseña" por IP cada 15 minutos: cada uno manda un email.
    passwordResetMax: num(process.env.PASSWORD_RESET_RATE_MAX, 5),
  },

  log: {
    level: process.env.LOG_LEVEL || 'info',
  },
};

export default config;
