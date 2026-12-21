// Servidor local para probar "Ruta de recogidas" en tu computador (node server.js).
// Guarda las cuentas en datos-local.json. En internet la app corre en Netlify (ver README).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearApi } from './lib/core.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVO = path.join(dir, 'datos-local.json');
let datos = fs.existsSync(ARCHIVO) ? JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) : {};
const store = {
  get: async k => (k in datos ? structuredClone(datos[k]) : null),
  set: async (k, v) => { datos[k] = structuredClone(v); fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 1)); },
  del: async k => { delete datos[k]; fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 1)); },
  list: async p => Object.keys(datos).filter(k => k.startsWith(p)),
};
const env = { SESSION_SECRET: 'solo-para-pruebas-locales', ADMIN_KEY: 'admin', ...process.env };
const api = crearApi({ store, env });
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 12e6) req.destroy(); });
    req.on('end', async () => {
      let j = {}; try { j = JSON.parse(body || '{}'); } catch (e) {}
      const { status, json } = await api({ method: req.method, path: url.pathname, headers: req.headers, body: j });
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(json));
    });
    return;
  }
  let f = path.join(dir, 'public', path.normalize(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!f.startsWith(path.join(dir, 'public')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('No encontrado'); }
  res.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log('Ruta de recogidas en http://localhost:' + (process.env.PORT || 3000)));
