import test from 'node:test';
import assert from 'node:assert/strict';
import { crearApi, sha256 } from '../lib/core.mjs';

function montar(extraEnv = {}) {
  const datos = {};
  let reloj = Date.UTC(2026, 11, 21, 12);
  const store = { get: async k => (k in datos ? structuredClone(datos[k]) : null), set: async (k, v) => { datos[k] = structuredClone(v); }, del: async k => { delete datos[k]; }, list: async p => Object.keys(datos).filter(k => k.startsWith(p)) };
  const txs = {};
  const fetchFn = async (url) => {
    if (url.includes('/transactions/')) { const id = url.split('/').pop(); return { json: async () => ({ data: txs[id] }) }; }
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"tipo":"SALIDA","pasajeros":[]}' }] } }] }) };
  };
  const env = { SESSION_SECRET: 's', ADMIN_KEY: 'adm', WOMPI_PUBLIC_KEY: 'pub_test_x', WOMPI_INTEGRITY_SECRET: 'int', WOMPI_EVENTS_SECRET: 'evt', GEMINI_API_KEY: 'g', ...extraEnv };
  const api = crearApi({ store, env, now: () => reloj, fetchFn });
  const call = (method, path, body, token, admin) => api({ method, path, body, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(admin ? { 'X-Admin-Key': admin } : {}) } });
  return { call, avanzar: h => { reloj += h * 3600e3; }, txs, datos };
}
const H = 3600e3;
const reg = { cel: '300 123 4567', pin: '1234', nombre: 'Pedro Pérez', placa: 'abc-123' };

test('registro da 24 h gratis y deja leer; al vencer bloquea', async () => {
  const m = montar();
  const r = await m.call('POST', '/api/registro', reg);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.estado.activo, true);
  assert.equal(r.json.estado.restanteMs, 24 * H);
  const tk = r.json.token;
  assert.equal((await m.call('POST', '/api/leer', { image: 'x', mime: 'image/png' }, tk)).status, 200);
  m.avanzar(24.01);
  const l = await m.call('POST', '/api/leer', { image: 'x' }, tk);
  assert.equal(l.status, 402);
  assert.equal((await m.call('GET', '/api/estado', null, tk)).json.estado.activo, false);
});

test('varios conductores con la misma placa tienen cada uno su prueba; el mismo aparato no repite', async () => {
  const m = montar();
  const d = 'a'.repeat(24);
  const r1 = await m.call('POST', '/api/registro', { ...reg, dispositivo: d });
  assert.equal(r1.json.estado.activo, true);
  const r2 = await m.call('POST', '/api/registro', { ...reg, cel: '3109998888', dispositivo: 'b'.repeat(24) });
  assert.equal(r2.json.estado.activo, true);
  const r3 = await m.call('POST', '/api/registro', { ...reg, cel: '3157776666', dispositivo: d });
  assert.equal(r3.json.estado.activo, false);
  assert.match(r3.json.aviso, /ya usó/);
  assert.equal((await m.call('POST', '/api/registro', reg)).status, 409);
});

test('pagar 24 h con Wompi: firma de integridad, evento firmado suma horas una sola vez', async () => {
  const m = montar();
  const tk = (await m.call('POST', '/api/registro', reg)).json.token;
  const p = await m.call('POST', '/api/pagar', { plan: 'h24', volver: 'https://ruta.netlify.app/' }, tk);
  assert.equal(p.status, 200);
  const u = new URL(p.json.url);
  assert.equal(u.origin, 'https://checkout.wompi.co');
  assert.equal(u.searchParams.get('amount-in-cents'), '500000');
  assert.equal(u.searchParams.get('signature:integrity'), await sha256(p.json.ref + '500000COPint'));
  assert.equal(u.searchParams.get('redirect-url'), 'https://ruta.netlify.app/?pago=' + p.json.ref);
  const tx = { id: 'T1', status: 'APPROVED', amount_in_cents: 500000, reference: p.json.ref, currency: 'COP', payment_method_type: 'NEQUI' };
  const ts = 1766300000;
  const ev = { event: 'transaction.updated', data: { transaction: tx }, signature: { properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'], checksum: (await sha256('T1APPROVED500000' + ts + 'evt')).toUpperCase() }, timestamp: ts };
  assert.equal((await m.call('POST', '/api/wompi-eventos', { ...ev, signature: { ...ev.signature, checksum: 'mala' } })).status, 401);
  const r = await m.call('POST', '/api/wompi-eventos', ev);
  assert.equal(r.status, 200); assert.equal(r.json.ok, true);
  await m.call('POST', '/api/wompi-eventos', ev); // repetido: no suma dos veces
  const e = (await m.call('GET', '/api/estado', null, tk)).json.estado;
  assert.equal(e.restanteMs, 48 * H); // 24 gratis + 24 pagadas
  assert.equal(e.enPrueba, false);
});

test('al volver de Wompi se verifica la transacción y desbloquea aunque no llegue el aviso', async () => {
  const m = montar();
  const tk = (await m.call('POST', '/api/registro', reg)).json.token;
  m.avanzar(30);
  const p = await m.call('POST', '/api/pagar', { plan: 'h12' }, tk);
  m.txs.T9 = { id: 'T9', status: 'APPROVED', amount_in_cents: 300000, reference: p.json.ref, currency: 'COP' };
  const v = await m.call('POST', '/api/verificar', { ref: p.json.ref, id: 'T9' }, tk);
  assert.equal(v.json.pago, 'APPROVED');
  assert.equal(v.json.estado.restanteMs, 12 * H);
});

test('monto alterado o pago rechazado no desbloquea', async () => {
  const m = montar();
  const tk = (await m.call('POST', '/api/registro', reg)).json.token;
  m.avanzar(30);
  const p = await m.call('POST', '/api/pagar', { plan: 'h24' }, tk);
  m.txs.A = { id: 'A', status: 'APPROVED', amount_in_cents: 100, reference: p.json.ref, currency: 'COP' };
  assert.equal((await m.call('POST', '/api/verificar', { ref: p.json.ref, id: 'A' }, tk)).json.estado.activo, false);
  const p2 = await m.call('POST', '/api/pagar', { plan: 'h24' }, tk);
  m.txs.B = { id: 'B', status: 'DECLINED', amount_in_cents: 500000, reference: p2.json.ref, currency: 'COP' };
  assert.equal((await m.call('POST', '/api/verificar', { ref: p2.json.ref, id: 'B' }, tk)).json.pago, 'DECLINED');
});

test('entrar en otro celular cierra la sesión anterior; clave mala se bloquea', async () => {
  const m = montar();
  const tk1 = (await m.call('POST', '/api/registro', reg)).json.token;
  const tk2 = (await m.call('POST', '/api/entrar', { cel: '3001234567', pin: '1234' })).json.token;
  assert.equal((await m.call('GET', '/api/estado', null, tk1)).status, 401);
  assert.equal((await m.call('GET', '/api/estado', null, tk2)).status, 200);
  for (let i = 0; i < 5; i++) await m.call('POST', '/api/entrar', { cel: '3001234567', pin: '0000' });
  assert.equal((await m.call('POST', '/api/entrar', { cel: '3001234567', pin: '1234' })).status, 429);
});

test('panel: lista conductores, suma horas a mano y cambia clave', async () => {
  const m = montar();
  await m.call('POST', '/api/registro', reg);
  assert.equal((await m.call('GET', '/api/admin/conductores', null, null, 'mala')).status, 401);
  const l = await m.call('GET', '/api/admin/conductores', null, null, 'adm');
  assert.equal(l.json.conductores.length, 1);
  const h = await m.call('POST', '/api/admin/horas', { cel: '3001234567', horas: 12, monto: 3000, nota: 'efectivo' }, null, 'adm');
  assert.equal(h.json.estado.restanteMs, 36 * H);
  assert.equal((await m.call('GET', '/api/admin/conductores', null, null, 'adm')).json.totalCobrado, 3000);
  await m.call('POST', '/api/admin/clave', { cel: '3001234567', pin: '9999' }, null, 'adm');
  assert.equal((await m.call('POST', '/api/entrar', { cel: '3001234567', pin: '9999' })).status, 200);
});

test('pago por transferencia: el conductor avisa, el dueño ve la solicitud y activa con el plan', async () => {
  const m = montar({ WOMPI_PUBLIC_KEY: '', WOMPI_INTEGRITY_SECRET: '' });
  const r = await m.call('POST', '/api/registro', reg);
  assert.match(r.json.estado.codigo, /^R\d{5}$/);
  const tk = r.json.token;
  assert.equal((await m.call('POST', '/api/admin/pago-info', { nequi: '1', qrs: [{ nombre: 'x', src: 'https://malo' }] }, null, 'adm')).status, 400);
  assert.equal((await m.call('POST', '/api/admin/pago-info', { nequi: '3001112222', whatsapp: '300 111 2222', titular: 'J', qrs: [{ nombre: 'Nequi', src: 'data:image/png;base64,iVBORw0K' }] }, null, 'adm')).status, 200);
  const info = (await m.call('GET', '/api/pago-info')).json;
  assert.equal(info.nequi, '3001112222'); assert.equal(info.wompi, false); assert.equal(info.qrs.length, 1);
  assert.equal((await m.call('POST', '/api/pagar', { plan: 'h24' }, tk)).status, 503);
  m.avanzar(25);
  await m.call('POST', '/api/solicitud', { plan: 'h24', medio: 'Nequi' }, tk);
  let l = (await m.call('GET', '/api/admin/conductores', null, null, 'adm')).json.conductores[0];
  assert.equal(l.solicitud.monto, 5000);
  const h = await m.call('POST', '/api/admin/horas', { cel: l.cel, plan: 'h24', medio: 'Nequi' }, null, 'adm');
  assert.equal(h.json.estado.restanteMs, 24 * H);
  l = (await m.call('GET', '/api/admin/conductores', null, null, 'adm')).json;
  assert.equal(l.conductores[0].solicitud, null);
  assert.equal(l.totalCobrado, 5000);
  assert.equal((await m.call('GET', '/api/estado', null, tk)).json.estado.pagado, true);
});

test('si un modelo de Gemini está saturado, prueba el siguiente', async () => {
  const { leerImagen } = await import('../lib/ia.mjs');
  const vistos = [];
  const fetchFn = async (url) => {
    vistos.push(url.split('/models/')[1].split(':')[0]);
    if (vistos.length === 1) return { ok: false, status: 503, json: async () => ({ error: { message: 'This model is currently experiencing high demand.' } }) };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":1}' }] } }] }) };
  };
  const t = await leerImagen({ env: { GEMINI_API_KEY: 'k', GEMINI_MODELS: 'a,b' }, image: 'x', mime: 'image/png', fetchFn });
  assert.equal(t, '{"ok":1}'); assert.deepEqual(vistos, ['a', 'b']);
});

test('la clave de Gemini llega en el encabezado aunque env sea un Proxy', async () => {
  const { leerImagen } = await import('../lib/ia.mjs');
  let clave;
  const fetchFn = async (url, o) => { clave = o.headers['x-goog-api-key']; return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) }; };
  const env = new Proxy({}, { get: (_, k) => ({ GEMINI_API_KEY: ' AIzaXYZ ' })[k] });
  await leerImagen({ env, image: 'x', mime: 'image/png', fetchFn });
  assert.equal(clave, 'AIzaXYZ');
});
