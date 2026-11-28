/**
 * Llamadas grupales por SFU (Fase 5.2) y grabación con Egress (Fase 5.4).
 *
 * No hace falta un LiveKit corriendo: el token es un JWT que se verifica con la
 * misma clave, el webhook se firma acá igual que lo firma LiveKit, y la API de
 * Egress se reemplaza (como `webpush.sendNotification` en las pruebas de push).
 */
import { after, afterEach, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { AccessToken, TokenVerifier } from 'livekit-server-sdk';
import { levantarServidor, ADMIN, type ServidorDeTest } from './helpers/servidor';
import { crearCliente, type Cliente } from './helpers/api';
import { crearUsuario, iniciarSesion, type UsuarioDeTest } from './helpers/usuarios';
import config from '../src/config';
import { db } from '../src/config/db';
import sfuService from '../src/services/sfu.service';

const LIVEKIT = { url: 'ws://livekit.test:7880', apiUrl: 'http://livekit.test:7880', apiKey: 'clave-de-test', apiSecret: 'secreto-de-test-de-al-menos-32-caracteres' };
const original = { ...config.livekit };
const egressOriginal = { start: sfuService.startRecording, stop: sfuService.stopRecording };

let servidor: ServidorDeTest;
let pedir: Cliente;
let admin: UsuarioDeTest;
let ana: UsuarioDeTest;
let beto: UsuarioDeTest;
let carla: UsuarioDeTest;
let grupo: string;
let directo: string;

before(async () => {
  servidor = await levantarServidor();
  pedir = crearCliente(servidor.base);
  admin = await iniciarSesion(pedir, ADMIN.username, ADMIN.password);
  ana = await crearUsuario(pedir, 'sfu');
  beto = await crearUsuario(pedir, 'sfu');
  carla = await crearUsuario(pedir, 'sfu');
  const g = await pedir('/api/conversations', {
    method: 'POST', token: admin.token, body: { type: 'group', name: 'Reunión', member_ids: [ana.id, beto.id] },
  });
  assert.equal(g.status, 201, g.texto);
  grupo = g.datos.id;
  const d = await pedir('/api/conversations', {
    method: 'POST', token: admin.token, body: { type: 'direct', member_ids: [ana.id] },
  });
  assert.ok([200, 201].includes(d.status), d.texto);
  directo = d.datos.id;
});
after(async () => {
  Object.assign(config.livekit, original);
  await servidor.cerrar();
});
afterEach(() => {
  Object.assign(config.livekit, original);
  sfuService.startRecording = egressOriginal.start;
  sfuService.stopRecording = egressOriginal.stop;
  delete (sfuService as unknown as Record<string, unknown>).recordingEnabled;
});

function conLivekit(recording = false) {
  Object.assign(config.livekit, { ...LIVEKIT, recording });
  // En los tests el almacenamiento es el local; Egress necesita S3. Se simula.
  if (recording) Object.defineProperty(sfuService, 'recordingEnabled', { get: () => true, configurable: true });
}

async function llamarGrupo(quien = admin) {
  const r = await pedir('/api/calls', {
    method: 'POST', token: quien.token,
    body: { conversation_id: grupo, type: 'video', participant_ids: [admin.id, ana.id, beto.id].filter((id) => id !== quien.id) },
  });
  assert.equal(r.status, 201, r.texto);
  return r.datos;
}

async function activar(callId: string) {
  await db.updateTable('calls').set({ status: 'active' }).where('id', '=', callId).execute();
  await db.updateTable('call_participants').set({ status: 'joined' }).where('call_id', '=', callId).execute();
}

/** Firma un webhook igual que LiveKit: JWT con el sha256 (base64) del cuerpo. */
async function webhook(body: unknown, secret = LIVEKIT.apiSecret) {
  const text = JSON.stringify(body);
  const token = new AccessToken(LIVEKIT.apiKey, secret);
  token.sha256 = crypto.createHash('sha256').update(text).digest('base64');
  return fetch(`${servidor.base}/api/calls/sfu/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/webhook+json', Authorization: await token.toJwt() },
    body: text,
  });
}

describe('modo de medios', () => {
  test('sin LiveKit configurado, la grupal sigue por la malla P2P', async () => {
    const call = await llamarGrupo();
    assert.equal(call.media_mode, 'mesh');
    const j = await pedir(`/api/calls/${call.id}/join`, { method: 'POST', token: ana.token });
    assert.equal(j.status, 200, j.texto);
    assert.equal(j.datos.mode, 'mesh');
    assert.equal(j.datos.token, undefined);
  });

  test('con LiveKit, la grupal va por SFU y el token es de esa sala y ese usuario', async () => {
    conLivekit();
    const call = await llamarGrupo();
    assert.equal(call.media_mode, 'sfu');

    const j = await pedir(`/api/calls/${call.id}/join`, { method: 'POST', token: ana.token });
    assert.equal(j.status, 200, j.texto);
    assert.equal(j.datos.mode, 'sfu');
    assert.equal(j.datos.url, LIVEKIT.url);
    const claims = await new TokenVerifier(LIVEKIT.apiKey, LIVEKIT.apiSecret).verify(j.datos.token);
    assert.equal(claims.sub, ana.id);
    assert.equal(claims.video?.room, `call-${call.id}`);
    assert.equal(claims.video?.roomJoin, true);
    assert.equal(claims.video?.canPublishData, false);
  });

  test('una 1:1 sigue P2P aunque haya SFU', async () => {
    conLivekit();
    const r = await pedir('/api/calls', {
      method: 'POST', token: admin.token, body: { conversation_id: directo, type: 'voice', participant_ids: [ana.id] },
    });
    assert.equal(r.status, 201, r.texto);
    assert.equal(r.datos.media_mode, 'mesh');
  });

  test('quien no participa no recibe token', async () => {
    conLivekit();
    const call = await llamarGrupo();
    const j = await pedir(`/api/calls/${call.id}/join`, { method: 'POST', token: carla.token });
    assert.equal(j.status, 403, j.texto);
  });
});

describe('grabación', () => {
  test('sin Egress no se puede grabar', async () => {
    conLivekit(false);
    const call = await llamarGrupo();
    await activar(call.id);
    const r = await pedir(`/api/calls/${call.id}/recording`, { method: 'POST', token: admin.token });
    assert.equal(r.status, 400, r.texto);
  });

  test('hace falta el permiso calls.record', async () => {
    conLivekit(true);
    const call = await llamarGrupo(ana);
    await activar(call.id);
    const j = await pedir(`/api/calls/${call.id}/join`, { method: 'POST', token: ana.token });
    assert.equal(j.datos.can_record, false);
    const r = await pedir(`/api/calls/${call.id}/recording`, { method: 'POST', token: ana.token });
    assert.equal(r.status, 403, r.texto);
  });

  test('grabar, avisar a quien entra, parar y recibir el archivo por el webhook', async () => {
    conLivekit(true);
    const egressId = `EG_${crypto.randomUUID().slice(0, 8)}`;
    let objectKey = '';
    let stopped = '';
    sfuService.startRecording = async (_callId: string, key: string) => {
      objectKey = key;
      return { egressId } as Awaited<ReturnType<typeof egressOriginal.start>>;
    };
    sfuService.stopRecording = async (id: string) => {
      stopped = id;
      return { egressId: id } as Awaited<ReturnType<typeof egressOriginal.stop>>;
    };

    const call = await llamarGrupo();
    await activar(call.id);
    const j = await pedir(`/api/calls/${call.id}/join`, { method: 'POST', token: admin.token });
    assert.equal(j.datos.can_record, true);

    const r = await pedir(`/api/calls/${call.id}/recording`, { method: 'POST', token: admin.token });
    assert.equal(r.status, 201, r.texto);
    assert.equal(r.datos.started_by.id, admin.id);
    assert.match(objectKey, /^recordings\/\d{4}\/\d{2}\/.+\.mp4$/);

    // Una segunda grabación en paralelo no.
    assert.equal((await pedir(`/api/calls/${call.id}/recording`, { method: 'POST', token: admin.token })).status, 400);

    // Quien entra ve el aviso, y entrar con la grabación en marcha queda como consentimiento.
    const tarde = await pedir(`/api/calls/${call.id}/join`, { method: 'POST', token: beto.token });
    assert.equal(tarde.datos.recording.id, r.datos.id);
    const fila = await db.selectFrom('call_recordings').selectAll().where('id', '=', r.datos.id).executeTakeFirstOrThrow();
    assert.ok((fila.consented_by as string[]).includes(beto.id));
    assert.ok((fila.consented_by as string[]).includes(ana.id), 'los que estaban dentro al empezar');

    // Parar: sólo quien la empezó (o alguien con el permiso).
    assert.equal((await pedir(`/api/calls/${call.id}/recording`, { method: 'DELETE', token: beto.token })).status, 403);
    const stop = await pedir(`/api/calls/${call.id}/recording`, { method: 'DELETE', token: admin.token });
    assert.equal(stop.status, 200, stop.texto);
    assert.equal(stopped, egressId);

    // Llega el aviso de Egress con el archivo: queda como storage object y en el chat.
    const res = await webhook({
      event: 'egress_ended',
      egressInfo: {
        egressId,
        roomName: `call-${call.id}`,
        status: 'EGRESS_COMPLETE',
        fileResults: [{ filename: objectKey, size: '123456', duration: '5000000000', location: 'http://minio/x' }],
      },
    });
    assert.equal(res.status, 200, await res.text());

    const lista = await db.selectFrom('call_recordings').selectAll().where('id', '=', r.datos.id).executeTakeFirstOrThrow();
    assert.equal(lista.status, 'ready');
    assert.ok(lista.object_id);
    const objeto = await db.selectFrom('storage_objects').selectAll().where('id', '=', lista.object_id!).executeTakeFirstOrThrow();
    assert.equal(objeto.bucket_name, 'messaging-recordings');
    assert.equal(objeto.object_key, objectKey);
    assert.equal(objeto.duration_ms, 5000);

    const mensajes = await pedir(`/api/messages/conversation/${grupo}`, { token: ana.token });
    const lista2 = (mensajes.datos.messages ?? mensajes.datos) as { type: string; metadata: Record<string, any>; attachments: { id: string }[] }[];
    const msg = lista2.find((m) => m.metadata?.call_recording?.recording_id === r.datos.id);
    assert.ok(msg, 'falta el mensaje con la grabación');
    assert.equal(msg!.type, 'media');
    assert.equal(msg!.attachments[0].id, lista.object_id);

    // El mismo aviso repetido no duplica nada.
    await webhook({ event: 'egress_ended', egressInfo: { egressId, fileResults: [{ filename: objectKey, size: '1', duration: '1' }] } });
    const objetos = await db.selectFrom('storage_objects').select('id').where('object_key', '=', objectKey).execute();
    assert.equal(objetos.length, 1);
  });

  test('si Egress falla, la grabación queda fallida y sin archivo', async () => {
    conLivekit(true);
    const egressId = `EG_${crypto.randomUUID().slice(0, 8)}`;
    sfuService.startRecording = async () => ({ egressId } as Awaited<ReturnType<typeof egressOriginal.start>>);
    const call = await llamarGrupo();
    await activar(call.id);
    const r = await pedir(`/api/calls/${call.id}/recording`, { method: 'POST', token: admin.token });
    assert.equal(r.status, 201, r.texto);

    const res = await webhook({
      event: 'egress_ended',
      egressInfo: { egressId, status: 'EGRESS_FAILED', error: 'page load error: websocket url timeout reached' },
    });
    assert.equal(res.status, 200);
    const fila = await db.selectFrom('call_recordings').selectAll().where('id', '=', r.datos.id).executeTakeFirstOrThrow();
    assert.equal(fila.status, 'failed');
    assert.match(fila.error ?? '', /websocket url timeout/);
    assert.equal(fila.object_id, null);

    // Se puede volver a intentar.
    sfuService.startRecording = async () => ({ egressId: `${egressId}b` } as Awaited<ReturnType<typeof egressOriginal.start>>);
    assert.equal((await pedir(`/api/calls/${call.id}/recording`, { method: 'POST', token: admin.token })).status, 201);
  });

  test('un webhook sin firma válida se rechaza', async () => {
    conLivekit(true);
    const res = await webhook({ event: 'egress_ended', egressInfo: { egressId: 'EG_x' } }, 'otro-secreto-cualquiera-de-32-caracteres');
    assert.equal(res.status, 401);
    const sinFirma = await fetch(`${servidor.base}/api/calls/sfu/webhook`, {
      method: 'POST', headers: { 'Content-Type': 'application/webhook+json' }, body: '{}',
    });
    assert.equal(sinFirma.status, 401);
  });
});
