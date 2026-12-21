// Función de Netlify (Edge) para toda la API: /api/*
// Es "Edge" porque leer la foto con IA puede tardar más de los 10 s que permiten las funciones normales gratis.
import { getStore } from '@netlify/blobs';
import { crearApi } from '../../lib/core.mjs';

export default async (req) => {
  const blobs = getStore({ name: 'ruta-recogidas', consistency: 'strong' });
  const store = {
    get: k => blobs.get(k, { type: 'json' }),
    set: (k, v) => blobs.setJSON(k, v),
    del: k => blobs.delete(k),
    list: async prefix => (await blobs.list({ prefix })).blobs.map(b => b.key),
  };
  // Objeto normal (no Proxy) para que se pueda copiar sin perder las claves.
  const env = Netlify.env.toObject();
  const api = crearApi({ store, env });
  const url = new URL(req.url);
  let body = {};
  if (req.method === 'POST') body = await req.json().catch(() => ({}));
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  const pedido = { method: req.method, path: url.pathname, headers: Object.fromEntries(req.headers), body };
  if (url.pathname === '/api/leer') {
    // La IA puede tardar más de 40 s y Netlify corta si la respuesta no ha empezado.
    // Se empieza a responder de una (espacios cada 5 s) y al final va el JSON con su "status".
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      async start(ctrl) {
        ctrl.enqueue(enc.encode(' '));
        const latido = setInterval(() => ctrl.enqueue(enc.encode(' ')), 5000);
        try {
          const { status, json } = await api(pedido);
          ctrl.enqueue(enc.encode(JSON.stringify({ ...json, status })));
        } catch (e) {
          ctrl.enqueue(enc.encode(JSON.stringify({ error: e.message || 'Error del servidor', status: 502 })));
        } finally { clearInterval(latido); ctrl.close(); }
      },
    });
    return new Response(stream, { status: 200, headers });
  }
  const { status, json } = await api(pedido);
  return new Response(JSON.stringify(json), { status, headers });
};

export const config = { path: '/api/*' };
