/**
 * Llamadas grupales por SFU (Fase 5.2). No hace falta un LiveKit corriendo: el
 * token es un JWT que se verifica con la misma clave.
 */
import { after, afterEach, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { TokenVerifier } from 'livekit-server-sdk';
import { levantarServidor, ADMIN, type ServidorDeTest } from './helpers/servidor';
import { crearCliente, type Cliente } from './helpers/api';
import { crearUsuario, iniciarSesion, type UsuarioDeTest } from './helpers/usuarios';
import config from '../src/config';

const LIVEKIT = { url: 'ws://livekit.test:7880', apiUrl: 'http://livekit.test:7880', apiKey: 'clave-de-test', apiSecret: 'secreto-de-test-de-al-menos-32-caracteres' };
const original = { ...config.livekit };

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
});

function conLivekit() {
  Object.assign(config.livekit, LIVEKIT);
}

async function llamarGrupo(quien = admin) {
  const r = await pedir('/api/calls', {
    method: 'POST', token: quien.token,
    body: { conversation_id: grupo, type: 'video', participant_ids: [admin.id, ana.id, beto.id].filter((id) => id !== quien.id) },
  });
  assert.equal(r.status, 201, r.texto);
  return r.datos;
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

