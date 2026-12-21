// Lógica de cuentas, pases y pagos de "Ruta de recogidas".
// No depende de la plataforma: recibe un "store" (get/set JSON) y las variables de entorno.
// La usan la función de Netlify (netlify/edge-functions/api.js) y el servidor local (server.js).

import { PROMPT, leerImagen } from './ia.mjs';

const HORA = 3600e3;
export const PRUEBA_HORAS = 24;

// Planes a la venta. Para cambiar precios o agregar paquetes, se edita solo esta lista.
export const PLANES = {
  h12: { nombre: '12 horas', horas: 12, precio: 3000 },
  h24: { nombre: '24 horas', horas: 24, precio: 5000 },
};

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function hmac(secret, s) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
}
const igual = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const azar = n => hex(crypto.getRandomValues(new Uint8Array(n)));

export const limpiarCel = c => { let d = String(c || '').replace(/\D/g, ''); if (d.length === 12 && d.startsWith('57')) d = d.slice(2); return d; };
export const limpiarPlaca = p => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const pinHash = (pin, sal) => sha256(sal + ':' + pin);

class Err extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const fallo = (code, msg) => { throw new Err(code, msg); };

function estadoDe(u, ahora) {
  const restante = Math.max(0, (u.hasta || 0) - ahora);
  return {
    cel: u.cel, nombre: u.nombre, placa: u.placa, codigo: u.codigo || '',
    activo: restante > 0, hasta: u.hasta || 0, restanteMs: restante,
    pagado: (u.pagos || []).some(p => p.estado === 'APPROVED'),
    enPrueba: restante > 0 && !(u.pagos || []).some(p => p.estado === 'APPROVED'),
    planes: Object.entries(PLANES).map(([id, p]) => ({ id, ...p })),
  };
}

export function crearApi({ store, env, now = () => Date.now(), fetchFn = fetch }) {
  const SECRET = env.SESSION_SECRET || '';
  const WOMPI_PUB = env.WOMPI_PUBLIC_KEY || '';
  const WOMPI_INT = env.WOMPI_INTEGRITY_SECRET || '';
  const WOMPI_EVT = env.WOMPI_EVENTS_SECRET || '';
  const wompiApi = WOMPI_PUB.startsWith('pub_prod_') ? 'https://production.wompi.co/v1' : 'https://sandbox.wompi.co/v1';

  const getU = cel => store.get('u/' + cel);
  const setU = u => store.set('u/' + u.cel, u);

  async function token(u) { const base = `${u.cel}.${u.sv}`; return base + '.' + await hmac(SECRET, base); }
  async function deToken(auth) {
    const t = String(auth || '').replace(/^Bearer\s+/i, '');
    const [cel, sv, sig] = t.split('.');
    if (!cel || !sig || !igual(sig, await hmac(SECRET, `${cel}.${sv}`))) fallo(401, 'Tu sesión venció. Vuelve a entrar.');
    const u = await getU(cel);
    if (!u) fallo(401, 'Cuenta no encontrada.');
    if (String(u.sv) !== sv) fallo(401, 'Entraste a tu cuenta desde otro celular. Vuelve a entrar aquí si quieres usarla en este.');
    return u;
  }

  // Aplica un pago aprobado una sola vez (lo llama el aviso de Wompi o la verificación al volver).
  async function aplicarPago(ref, tx) {
    const r = await store.get('ref/' + ref);
    if (!r) return { ok: false, motivo: 'referencia desconocida' };
    if (r.estado === 'APPROVED') return { ok: true, yaAplicado: true, cel: r.cel };
    const plan = PLANES[r.plan];
    if (tx.status !== 'APPROVED') {
      r.estado = tx.status; r.txId = tx.id; await store.set('ref/' + ref, r);
      return { ok: false, motivo: tx.status };
    }
    if (Number(tx.amount_in_cents) !== r.monto * 100 || (tx.currency && tx.currency !== 'COP')) {
      r.estado = 'MONTO_RARO'; r.txId = tx.id; await store.set('ref/' + ref, r);
      return { ok: false, motivo: 'monto no coincide' };
    }
    const u = await getU(r.cel);
    const t = now();
    u.hasta = Math.max(t, u.hasta || 0) + plan.horas * HORA;
    u.pagos = [...(u.pagos || []), { ref, plan: plan.nombre, monto: r.monto, txId: tx.id, metodo: tx.payment_method_type || '', estado: 'APPROVED', fecha: t }];
    await setU(u);
    r.estado = 'APPROVED'; r.txId = tx.id; r.aplicado = t; await store.set('ref/' + ref, r);
    return { ok: true, cel: u.cel };
  }

  const rutas = {
    async 'POST /api/registro'({ body }) {
      const cel = limpiarCel(body.cel), placa = limpiarPlaca(body.placa), nombre = String(body.nombre || '').trim().slice(0, 60), pin = String(body.pin || '');
      if (!/^3\d{9}$/.test(cel)) fallo(400, 'Escribe tu celular de 10 dígitos (empieza por 3).');
      if (!/^\d{4,6}$/.test(pin)) fallo(400, 'La clave debe tener de 4 a 6 números.');
      if (nombre.length < 3) fallo(400, 'Escribe tu nombre como lo verán los pasajeros.');
      if (!/^[A-Z]{3}\d{2}[A-Z0-9]$/.test(placa)) fallo(400, 'Escribe la placa del vehículo (3 letras y 3 números).');
      if (await getU(cel)) fallo(409, 'Ese celular ya tiene cuenta. Toca "Ya tengo cuenta".');
      // Cada conductor (celular) tiene su prueba de 24 h; una placa puede tener varios conductores.
      // Para que nadie saque cuentas seguidas en el mismo celular, la prueba es también una sola por aparato.
      const disp = /^[a-f0-9]{16,40}$/.test(String(body.dispositivo || '')) ? String(body.dispositivo) : '';
      const dueñoPlaca = disp ? await store.get('disp/' + disp) : null;
      const t = now(), sal = azar(8);
      let codigo = '';
      for (let i = 0; i < 20 && !codigo; i++) { const c = 'R' + String(10000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000)); if (!(await store.get('cod/' + c))) codigo = c; }
      await store.set('cod/' + codigo, { cel });
      const u = { cel, codigo, nombre, placa, sal, pin: await pinHash(pin, sal), sv: 1, creado: t, hasta: dueñoPlaca ? 0 : t + PRUEBA_HORAS * HORA, prueba: !dueñoPlaca, pagos: [], fallos: 0 };
      await setU(u);
      if (!dueñoPlaca && disp) await store.set('disp/' + disp, { cel, fecha: t });
      await store.set('idx/' + cel, { cel, creado: t });
      return { token: await token(u), estado: estadoDe(u, t), aviso: dueñoPlaca ? 'Este celular ya usó sus 24 horas gratis con otra cuenta. Para seguir, compra un pase.' : '' };
    },

    async 'POST /api/entrar'({ body }) {
      const cel = limpiarCel(body.cel), pin = String(body.pin || '');
      const u = await getU(cel);
      if (!u) fallo(404, 'No hay cuenta con ese celular. Toca "Crear cuenta".');
      const t = now();
      if (u.bloqueoHasta && u.bloqueoHasta > t) fallo(429, 'Muchos intentos con clave equivocada. Espera 15 minutos.');
      if (!igual(await pinHash(pin, u.sal), u.pin)) {
        u.fallos = (u.fallos || 0) + 1;
        if (u.fallos >= 5) { u.fallos = 0; u.bloqueoHasta = t + 15 * 60e3; }
        await setU(u);
        fallo(401, 'Clave equivocada.');
      }
      u.fallos = 0; u.bloqueoHasta = 0; u.sv = (u.sv || 0) + 1; // entrar aquí cierra la sesión en otros celulares
      await setU(u);
      return { token: await token(u), estado: estadoDe(u, t) };
    },

    async 'GET /api/estado'({ auth }) {
      const u = await deToken(auth);
      return { estado: estadoDe(u, now()) };
    },

    async 'POST /api/perfil'({ auth, body }) {
      const u = await deToken(auth);
      const nombre = String(body.nombre || '').trim().slice(0, 60);
      if (nombre.length >= 3) u.nombre = nombre;
      await setU(u);
      return { estado: estadoDe(u, now()) };
    },

    async 'POST /api/pagar'({ auth, body }) {
      const u = await deToken(auth);
      const plan = PLANES[body.plan];
      if (!plan) fallo(400, 'Plan no válido.');
      if (!WOMPI_PUB || !WOMPI_INT) fallo(503, 'Los pagos aún no están configurados. Avísale al administrador.');
      const ref = `RR-${u.cel}-${now().toString(36)}-${azar(3)}`;
      const monto = plan.precio;
      await store.set('ref/' + ref, { ref, cel: u.cel, plan: body.plan, monto, estado: 'PENDIENTE', creado: now() });
      const cents = monto * 100;
      const firma = await sha256(`${ref}${cents}COP${WOMPI_INT}`);
      const volver = String(body.volver || '').replace(/[?#].*$/, '');
      const q = new URLSearchParams({ 'public-key': WOMPI_PUB, currency: 'COP', 'amount-in-cents': String(cents), reference: ref, 'signature:integrity': firma });
      if (/^https:\/\//.test(volver)) q.set('redirect-url', `${volver}?pago=${encodeURIComponent(ref)}`);
      return { url: 'https://checkout.wompi.co/p/?' + q.toString(), ref };
    },

    // Al volver de Wompi la app trae ?pago=REF&id=TX. Se consulta la transacción a Wompi
    // para desbloquear de una vez, aunque el aviso automático tarde.
    async 'POST /api/verificar'({ auth, body }) {
      const u = await deToken(auth);
      const ref = String(body.ref || ''), id = String(body.id || '');
      const r = await store.get('ref/' + ref);
      if (!r || r.cel !== u.cel) fallo(404, 'No encontré ese pago.');
      if (r.estado !== 'APPROVED' && /^[\w-]+$/.test(id)) {
        const res = await fetchFn(`${wompiApi}/transactions/${id}`);
        const j = await res.json().catch(() => ({}));
        const tx = j.data;
        if (tx && tx.reference === ref) await aplicarPago(ref, tx);
      }
      const r2 = await store.get('ref/' + ref);
      return { pago: r2.estado, estado: estadoDe(await getU(u.cel), now()) };
    },

    // Aviso automático de Wompi (configurar en Wompi > Desarrolladores > URL de eventos).
    async 'POST /api/wompi-eventos'({ body }) {
      if (!WOMPI_EVT) fallo(503, 'Falta WOMPI_EVENTS_SECRET');
      const sig = body.signature || {};
      const data = body.data || {};
      const valores = (sig.properties || []).map(p => p.split('.').reduce((o, k) => (o == null ? o : o[k]), data)).join('');
      const esperado = await sha256(valores + String(body.timestamp ?? sig.timestamp ?? '') + WOMPI_EVT);
      if (!sig.checksum || !igual(esperado.toLowerCase(), String(sig.checksum).toLowerCase())) fallo(401, 'Firma inválida');
      if (body.event === 'transaction.updated' && data.transaction?.reference) {
        const r = await aplicarPago(data.transaction.reference, data.transaction);
        return { recibido: true, ...r };
      }
      return { recibido: true };
    },

    async 'POST /api/leer'({ auth, body }) {
      const u = await deToken(auth);
      if ((u.hasta || 0) <= now()) fallo(402, 'Tu tiempo terminó. Compra un pase para seguir leyendo tablas.');
      if (!body.image) fallo(400, 'No llegó la imagen.');
      const mime = /^image\/(png|jpeg|webp|gif)$/.test(body.mime) ? body.mime : 'image/jpeg';
      const text = await leerImagen({ env, image: body.image, mime, fetchFn });
      return { text };
    },


    // ---- Pago por transferencia: datos de pago del dueño y aviso "ya pagué" ----
    async 'GET /api/pago-info'() {
      // Mientras el dueño no guarde sus datos en el panel, se muestra su QR Bre-B de Bancolombia.
      const c = (await store.get('config/pagos')) || { titular: 'Edward Martínez', whatsapp: '3102936738', llave: '@maxiofertasjs', nota: 'Con la llave Bre-B pagas desde Nequi, Daviplata o cualquier banco.',
        qrs: [{ nombre: 'Bre-B · Bancolombia', src: '/qr-pago.jpg' }, { nombre: 'Nequi', src: '/qr-nequi.png' }, { nombre: 'PayPal', src: '/qr-paypal.png' }] };
      return { ...c, wompi: !!(WOMPI_PUB && WOMPI_INT) };
    },
    async 'POST /api/solicitud'({ auth, body }) {
      const u = await deToken(auth);
      const plan = PLANES[body.plan];
      if (!plan) fallo(400, 'Plan no válido.');
      const sol = { cel: u.cel, codigo: u.codigo || '', nombre: u.nombre, placa: u.placa, plan: body.plan, planNombre: plan.nombre, monto: plan.precio, medio: String(body.medio || '').slice(0, 30), fecha: now() };
      await store.set('sol/' + u.cel, sol);
      return { solicitud: sol };
    },

    // ---- Panel del dueño (clave ADMIN_KEY) ----
    async 'GET /api/admin/conductores'({ admin }) {
      admin();
      const idx = await store.list('idx/');
      const t = now();
      const out = [];
      for (const k of idx) { const u = await getU(k.slice(4)); if (u) out.push({ ...estadoDe(u, t), creado: u.creado, prueba: u.prueba, pagos: u.pagos || [], solicitud: await store.get('sol/' + u.cel) }); }
      out.sort((a, b) => b.creado - a.creado);
      const total = out.reduce((s, u) => s + u.pagos.filter(p => p.estado === 'APPROVED').reduce((a, p) => a + p.monto, 0), 0);
      return { conductores: out, totalCobrado: total };
    },
    async 'POST /api/admin/horas'({ admin, body }) {
      admin();
      const u = await getU(limpiarCel(body.cel));
      if (!u) fallo(404, 'No existe ese conductor.');
      const pl = PLANES[body.plan];
      const h = pl ? pl.horas : Number(body.horas);
      if (pl && body.monto === undefined) body.monto = pl.precio;
      if (!Number.isFinite(h) || h === 0 || Math.abs(h) > 24 * 60) fallo(400, 'Horas no válidas.');
      const t = now();
      u.hasta = h > 0 ? Math.max(t, u.hasta || 0) + h * HORA : Math.max(0, (u.hasta || 0) + h * HORA);
      if (h > 0) u.pagos = [...(u.pagos || []), { ref: 'MANUAL', plan: pl ? pl.nombre : `${h} h`, monto: Number(body.monto) || 0, metodo: String(body.medio || ''), estado: Number(body.monto) ? 'APPROVED' : 'CORTESIA', fecha: t, nota: String(body.nota || '').slice(0, 80) }];
      await setU(u);
      if (h > 0) await store.del('sol/' + u.cel);
      return { estado: estadoDe(u, t) };
    },

    async 'POST /api/admin/descartar'({ admin, body }) {
      admin();
      await store.del('sol/' + limpiarCel(body.cel));
      return { ok: true };
    },
    async 'POST /api/admin/pago-info'({ admin, body }) {
      admin();
      const txt = (v, n = 60) => String(v || '').trim().slice(0, n);
      const c = { titular: txt(body.titular), nequi: txt(body.nequi, 30), daviplata: txt(body.daviplata, 30), bancolombia: txt(body.bancolombia, 80), llave: txt(body.llave, 60), whatsapp: limpiarCel(body.whatsapp), nota: txt(body.nota, 200) };
      const fijos = ['/qr-pago.jpg', '/qr-nequi.png', '/qr-paypal.png'];
      const qrs = (Array.isArray(body.qrs) ? body.qrs : []).slice(0, 4).map(q => ({ nombre: txt(q && q.nombre, 30), src: String((q && q.src) || '') })).filter(q => q.src);
      let peso = 0;
      for (const q of qrs) {
        if (!fijos.includes(q.src) && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(q.src)) fallo(400, 'Cada QR debe ser una imagen PNG o JPG.');
        peso += q.src.length;
      }
      if (peso > 1.5e6) fallo(400, 'Las imágenes de los QR pesan mucho. Usa imágenes más pequeñas.');
      c.qrs = qrs;
      await store.set('config/pagos', c);
      return { ok: true };
    },
    async 'POST /api/admin/clave'({ admin, body }) {
      admin();
      const u = await getU(limpiarCel(body.cel));
      if (!u) fallo(404, 'No existe ese conductor.');
      const pin = String(body.pin || '');
      if (!/^\d{4,6}$/.test(pin)) fallo(400, 'La clave nueva debe tener de 4 a 6 números.');
      u.sal = azar(8); u.pin = await pinHash(pin, u.sal); u.sv = (u.sv || 0) + 1; u.fallos = 0; u.bloqueoHasta = 0;
      await setU(u);
      return { ok: true };
    },
  };

  return async function manejar({ method, path, headers = {}, body = {} }) {
    const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    const fn = rutas[`${method} ${path}`];
    if (!fn) return { status: 404, json: { error: 'No encontrado' } };
    try {
      if (!SECRET && path !== '/api/wompi-eventos') fallo(500, 'Falta SESSION_SECRET en la configuración del servidor.');
      const admin = () => { if (!env.ADMIN_KEY || !igual(h['x-admin-key'] || '', env.ADMIN_KEY)) fallo(401, 'Clave de administrador incorrecta.'); };
      const json = await fn({ body: body || {}, auth: h.authorization, admin });
      return { status: 200, json };
    } catch (e) {
      if (e instanceof Err) return { status: e.code, json: { error: e.message } };
      console.error(e);
      return { status: 502, json: { error: e.message || 'Error del servidor' } };
    }
  };
}

export { PROMPT };
