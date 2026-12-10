// Servidor de "Ruta de recogidas": sirve la app y lee la foto de la tabla con IA.
// Sin dependencias: necesita Node 18 o superior.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || '';
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
const APP_PIN = process.env.APP_PIN || ''; // opcional: clave para que nadie más gaste tu cupo

const PROMPT=`Eres asistente de un conductor de transporte en Bogotá, Colombia. La imagen es una tabla de recogidas. Extrae TODAS las filas exactamente como aparecen; no inventes datos. Si un carácter no es legible, da tu mejor lectura y explícalo en "nota".
"tipo": "ENTRADA" si la columna de hora o de móvil dice ENTRADA (se recoge en casa y se lleva al aeropuerto), o "SALIDA" si dice SALIDA (se recoge en el aeropuerto y se lleva a casa).
Por cada pasajero: "nombre" (como aparece), "pila" (solo el primer nombre de pila en formato Título; ojo, a veces el apellido va primero: "VELASQUEZ SANCHEZ GERALDINE" -> "Geraldine"), "telefono" (solo dígitos), "direccion" (texto original completo), "direccion_nav" (dirección en formato estándar de Bogotá para buscar en Waze, p. ej. "Calle 76 Bis # 94A-26", sin conjunto, torre ni apto), "complemento" (conjunto, torre, apto o ""), "barrio", "localidad" (localidad de Bogotá del barrio), "calle" y "carrera" (números aproximados de la malla vial de Bogotá para ese punto; calle negativa si es Sur, carrera negativa si es Este), "coherente" (true si la dirección cuadra con el barrio según tu conocimiento de Bogotá; false si no), "nota" (alerta breve en español o "").
Ignora por completo la columna de aerolínea y la columna de móvil/placa: no las incluyas.
Responde SOLO con JSON: {"tipo":"ENTRADA","hora":"HH:MM","pasajeros":[...]}`;

async function leerConGemini(image, mime) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: mime, data: image } }, { text: PROMPT }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' }
    })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'Gemini respondió ' + r.status);
  return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
}

async function leerConClaude(image, mime) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL, max_tokens: 4000,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: mime, data: image } },
        { type: 'text', text: PROMPT }
      ] }]
    })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'Claude respondió ' + r.status);
  return (j.content || []).map(c => c.text || '').join('');
}

function enviar(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api/leer') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 12e6) req.destroy(); });
    req.on('end', async () => {
      try {
        const { image, mime, pin } = JSON.parse(body || '{}');
        if (APP_PIN && pin !== APP_PIN) return enviar(res, 401, { error: 'Clave incorrecta. Escríbela en "Datos del conductor y mensajes".' });
        if (!image) return enviar(res, 400, { error: 'No llegó la imagen.' });
        const tipo = /^image\/(png|jpeg|webp|gif)$/.test(mime) ? mime : 'image/jpeg';
        let text;
        if (GEMINI_API_KEY) text = await leerConGemini(image, tipo);
        else if (ANTHROPIC_API_KEY) text = await leerConClaude(image, tipo);
        else return enviar(res, 500, { error: 'El servidor no tiene clave de IA configurada (GEMINI_API_KEY o ANTHROPIC_API_KEY).' });
        enviar(res, 200, { text });
      } catch (e) {
        console.error(e);
        enviar(res, 502, { error: e.message || 'Error leyendo la imagen' });
      }
    });
    return;
  }
  if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return fs.createReadStream(path.join(__dirname, 'public', 'index.html')).pipe(res);
  }
  res.writeHead(404); res.end('No encontrado');
});

server.listen(PORT, () => console.log('Ruta de recogidas en http://localhost:' + PORT));
