/**
 * Notificaciones push de la app móvil (Expo). Ningún aviso sale a la red: se
 * intercepta `fetch` sólo para la API de Expo Push y se responde como ella,
 * así se ve exactamente qué le llegaría al teléfono.
 */
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { levantarServidor, type ServidorDeTest } from './helpers/servidor';
import { crearCliente, sufijo, type Cliente } from './helpers/api';
import { crearUsuario, type UsuarioDeTest } from './helpers/usuarios';

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';

interface Envio {
  to: string;
  title: string;
  body: string;
  data: { url: string; tag: string | null };
  channelId: string;
  priority: string;
  ttl: number;
}

let servidor: ServidorDeTest;
let pedir: Cliente;
let envios: Envio[] = [];
/** Tokens que Expo da por desinstalados (DeviceNotRegistered). */
const muertos = new Set<string>();
const fetchOriginal = globalThis.fetch;

before(async () => {
  servidor = await levantarServidor();
  pedir = crearCliente(servidor.base);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url !== EXPO_URL) return fetchOriginal(input, init);
    const mensajes = JSON.parse(String(init?.body)) as Envio[];
    envios.push(...mensajes);
    const data = mensajes.map((m) => (muertos.has(m.to)
      ? { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }
      : { status: 'ok', id: sufijo() }));
    return new Response(JSON.stringify({ data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
});
after(async () => {
  globalThis.fetch = fetchOriginal;
  await servidor.cerrar();
});
beforeEach(() => { envios = []; });

const tokenNuevo = () => `ExponentPushToken[${sufijo()}]`;

async function registrar(u: UsuarioDeTest, token = tokenNuevo()): Promise<string> {
  const r = await pedir('/api/notifications/push/expo', {
    method: 'POST', token: u.token, body: { token, platform: 'android', device_name: 'EchoChat Android' },
  });
  assert.equal(r.status, 201);
  // Que mande aunque el usuario figure activo (igual que en notificacionesPush.test.ts).
  await pedir('/api/notifications/settings', { method: 'PUT', token: u.token, body: { push_when: 'always' } });
  return token;
}

async function directo(a: UsuarioDeTest, b: UsuarioDeTest): Promise<string> {
  const r = await pedir('/api/conversations', {
    method: 'POST', token: a.token, body: { type: 'direct', member_ids: [b.id] },
  });
  return r.datos.id;
}

async function enviar(autor: UsuarioDeTest, conversationId: string, body: string): Promise<void> {
  const r = await pedir('/api/messages', {
    method: 'POST', token: autor.token, body: { conversation_id: conversationId, type: 'text', body },
  });
  assert.equal(r.status, 201);
}

/** Los envíos salen en segundo plano: espera a que lleguen `n` para `token`. */
async function esperarEnvios(token: string, n = 1, ms = 3000): Promise<Envio[]> {
  const hasta = Date.now() + ms;
  while (Date.now() < hasta) {
    const propios = envios.filter((e) => e.to === token);
    if (propios.length >= n) return propios;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`llegaron ${envios.filter((e) => e.to === token).length} envíos, se esperaban ${n}`);
}

async function ningunEnvio(token: string) {
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(envios.filter((e) => e.to === token).length, 0);
}

describe('registro del teléfono', () => {
  test('acepta un token de Expo y rechaza cualquier otra cosa', async () => {
    const u = await crearUsuario(pedir, 'movil');
    await registrar(u);
    const malo = await pedir('/api/notifications/push/expo', {
      method: 'POST', token: u.token, body: { token: 'https://no-es-un-token' },
    });
    assert.equal(malo.status, 400);
  });

  test('el envío de prueba llega al teléfono', async () => {
    const u = await crearUsuario(pedir, 'movil');
    const token = await registrar(u);
    const r = await pedir('/api/notifications/push/test', { method: 'POST', token: u.token });
    assert.equal(r.datos.delivered, 1);
    const [envio] = await esperarEnvios(token);
    assert.equal(envio.title, 'Notificaciones activadas');
  });

  test('el mismo teléfono con otra cuenta pasa a la cuenta nueva', async () => {
    const ana = await crearUsuario(pedir, 'movil');
    const beto = await crearUsuario(pedir, 'movil');
    const token = await registrar(ana);
    await registrar(beto, token);

    assert.equal((await pedir('/api/notifications/push/test', { method: 'POST', token: ana.token })).datos.delivered, 0);
    assert.equal((await pedir('/api/notifications/push/test', { method: 'POST', token: beto.token })).datos.delivered, 1);
  });
});

describe('qué se manda', () => {
  test('un mensaje directo llega con remitente, texto y el chat a abrir', async () => {
    const ana = await crearUsuario(pedir, 'movil');
    const beto = await crearUsuario(pedir, 'movil');
    const token = await registrar(beto);
    const conv = await directo(ana, beto);

    await enviar(ana, conv, 'hola desde la web');
    const [envio] = await esperarEnvios(token);
    assert.equal(envio.title, ana.username);
    assert.equal(envio.body, 'hola desde la web');
    assert.equal(envio.data.url, `/chat/${conv}`);
    assert.equal(envio.channelId, 'messages');
  });

  test('respeta la privacidad elegida: con "nada" no viaja ni quién ni qué', async () => {
    const ana = await crearUsuario(pedir, 'movil');
    const beto = await crearUsuario(pedir, 'movil');
    const token = await registrar(beto);
    await pedir('/api/notifications/settings', { method: 'PUT', token: beto.token, body: { push_preview: 'none' } });
    const conv = await directo(ana, beto);

    await enviar(ana, conv, 'secreto');
    const [envio] = await esperarEnvios(token);
    assert.equal(envio.title, 'EchoChat');
    assert.doesNotMatch(JSON.stringify(envio), /secreto/);
  });

  test('un chat silenciado no avisa', async () => {
    const ana = await crearUsuario(pedir, 'movil');
    const beto = await crearUsuario(pedir, 'movil');
    const token = await registrar(beto);
    const conv = await directo(ana, beto);
    await pedir(`/api/conversations/${conv}/members/${beto.id}`, {
      method: 'PUT', token: beto.token, body: { is_muted: true },
    });

    await enviar(ana, conv, 'silenciado');
    await ningunEnvio(token);
  });
});

describe('baja', () => {
  test('al cerrar sesión el teléfono deja de recibir', async () => {
    const ana = await crearUsuario(pedir, 'movil');
    const beto = await crearUsuario(pedir, 'movil');
    const token = await registrar(beto);
    const r = await pedir('/api/notifications/push/expo/unregister', {
      method: 'POST', token: beto.token, body: { token },
    });
    assert.equal(r.status, 200);

    await enviar(ana, await directo(ana, beto), 'ya no estás');
    await ningunEnvio(token);
  });

  test('un token que Expo da por desinstalado se borra', async () => {
    const ana = await crearUsuario(pedir, 'movil');
    const beto = await crearUsuario(pedir, 'movil');
    const token = await registrar(beto);
    muertos.add(token);

    await enviar(ana, await directo(ana, beto), 'hola');
    await esperarEnvios(token);
    // Ya borrado: el envío de prueba no encuentra a quién mandarle.
    const hasta = Date.now() + 3000;
    let entregados = -1;
    while (Date.now() < hasta && entregados !== 0) {
      entregados = (await pedir('/api/notifications/push/test', { method: 'POST', token: beto.token })).datos.delivered;
      if (entregados !== 0) await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(entregados, 0);
    envios = [];
    await pedir('/api/notifications/push/test', { method: 'POST', token: beto.token });
    await ningunEnvio(token);
  });
});
