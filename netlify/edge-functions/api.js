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
  const env = new Proxy({}, { get: (_, k) => Netlify.env.get(String(k)) });
  const api = crearApi({ store, env });
  const url = new URL(req.url);
  let body = {};
  if (req.method === 'POST') body = await req.json().catch(() => ({}));
  const { status, json } = await api({ method: req.method, path: url.pathname, headers: Object.fromEntries(req.headers), body });
  return new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
};

export const config = { path: '/api/*' };
