// Lectura de la foto de la tabla con IA (Gemini o Claude). La clave queda en el servidor.
export const PROMPT=`Eres asistente de un conductor de transporte en Bogotá, Colombia. La imagen es una tabla de recogidas. Extrae TODAS las filas exactamente como aparecen; no inventes datos. Si un carácter no es legible, da tu mejor lectura y explícalo en "nota".
"tipo": "ENTRADA" si la columna de hora o de móvil dice ENTRADA (se recoge en casa y se lleva al aeropuerto), o "SALIDA" si dice SALIDA (se recoge en el aeropuerto y se lleva a casa).
Por cada pasajero: "nombre" (como aparece), "pila" (solo el primer nombre de pila en formato Título; ojo, a veces el apellido va primero: "VELASQUEZ SANCHEZ GERALDINE" -> "Geraldine"), "telefono" (solo dígitos), "direccion" (texto original completo), "direccion_nav" (dirección en formato estándar de Bogotá para buscar en Waze, p. ej. "Calle 76 Bis # 94A-26", sin conjunto, torre ni apto), "complemento" (conjunto, torre, apto o ""), "barrio", "localidad" (localidad de Bogotá del barrio), "calle" y "carrera" (números aproximados de la malla vial de Bogotá para ese punto; calle negativa si es Sur, carrera negativa si es Este), "coherente" (true si la dirección cuadra con el barrio según tu conocimiento de Bogotá; false si no), "nota" (alerta breve en español o "").
Ignora por completo la columna de aerolínea y la columna de móvil/placa: no las incluyas.
Responde SOLO con JSON: {"tipo":"ENTRADA","hora":"HH:MM","pasajeros":[...]}`;

async function leerConGemini({ image, mime, env, fetchFn, modelo }) {
  const GEMINI_MODEL = modelo;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  // Si un modelo tarda más de 30 s, se corta y se prueba el siguiente.
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), 30000);
  const r = await fetchFn(url, {
    signal: corte.signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(env.GEMINI_API_KEY).trim().replace(/^["']|["']$/g, '') },
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: mime, data: image } }, { text: PROMPT }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' }
    })
  });
  const j = await r.json().finally(() => clearTimeout(reloj));
  if (!r.ok) throw new Error((j.error?.message || 'Gemini respondió') + ' [' + r.status + ']');
  return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
}

async function leerConClaude({ image, mime, env, fetchFn }) {
  const ANTHROPIC_MODEL = env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
  const r = await fetchFn('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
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


// Si un modelo de Gemini está saturado o sin cupo, se prueba el siguiente de la lista.
const SATURADO = /abort|high demand|overloaded|unavailable|quota|exhausted|rate|try again|503|429|500/i;
export async function leerImagen({ env, image, mime, fetchFn = fetch }) {
  if (env.GEMINI_API_KEY) {
    const modelos = String(env.GEMINI_MODELS || env.GEMINI_MODEL || 'gemini-flash-latest,gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-flash-lite-latest').split(',').map(m => m.trim()).filter(Boolean);
    let ultimo;
    for (const m of modelos) {
      try { return await leerConGemini({ image, mime, env, fetchFn, modelo: m }); }
      catch (e) { ultimo = e; if (!SATURADO.test(e.message || '')) throw e; }
    }
    if (env.ANTHROPIC_API_KEY) return leerConClaude({ image, mime, env, fetchFn });
    throw new Error('La IA está muy ocupada en este momento. Intenta de nuevo en un minuto. (' + (ultimo && ultimo.message) + ')');
  }
  if (env.ANTHROPIC_API_KEY) return leerConClaude({ image, mime, env, fetchFn });
  throw new Error('El servidor no tiene clave de IA configurada (GEMINI_API_KEY o ANTHROPIC_API_KEY).');
}
