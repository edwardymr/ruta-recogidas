# Ruta de recogidas

App para conductores en Bogotá: subes la foto de la tabla de recogidas, la IA la lee, la app detecta ENTRADA o SALIDA, ordena la ruta con la malla de calles y carreras (rodeando el aeropuerto) y te da botones de Waze, Google Maps y WhatsApp por pasajero.

## Archivos

- `public/index.html`: la app (todo en un archivo).
- `server.js`: servidor sin dependencias. Sirve la app y lee la foto con IA, sin mostrar tu clave.
- `package.json`: para que Render sepa cómo arrancarla.

## 1. Sacar una clave de IA (elige una)

**Opción gratis: Google Gemini**
1. Entra a https://aistudio.google.com con tu cuenta de Google.
2. Toca "Get API key", luego "Create API key", y cópiala.
3. Ojo: en el plan gratis Google puede usar lo que envías para mejorar sus productos. Las tablas traen nombres y teléfonos de pasajeros. Si eso te preocupa, activa la facturación (cobra centavos) o usa la opción de Claude.

**Opción de pago muy barato: Claude (Anthropic)**
1. Entra a https://console.anthropic.com, carga saldo (mínimo 5 USD) y crea una API key.
2. Cada foto cuesta una fracción de centavo de dólar con el modelo por defecto.

## 2. Subir a GitHub

1. Crea un repositorio nuevo, por ejemplo `ruta-recogidas`.
2. Sube los archivos tal cual: `server.js`, `package.json`, `README.md`, `.gitignore` y la carpeta `public`.
   - Desde la web: "Add file", luego "Upload files", y arrastras todo.
   - O desde la terminal: `git init && git add . && git commit -m "Ruta de recogidas" && git push`
3. **Nunca pongas la clave de IA en el código.** Va solo en Render.

## 3. Publicar en Render (gratis)

1. En https://render.com toca "New", luego "Web Service", y conecta tu repositorio.
2. Configuración:
   - Runtime: **Node**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance type: **Free**
3. En **Environment** agrega las variables:
   - `GEMINI_API_KEY` = tu clave de Gemini **o** `ANTHROPIC_API_KEY` = tu clave de Claude
   - `APP_PIN` = una clave que tú inventes (recomendado: así nadie más gasta tu cupo con tu link)
   - Opcional: `GEMINI_MODEL` (por defecto `gemini-flash-latest`) o `ANTHROPIC_MODEL` (por defecto `claude-haiku-5-5`)
4. Toca "Deploy". Te queda un link tipo `https://ruta-recogidas.onrender.com`.
5. En la app, abre "Datos del conductor y mensajes" y escribe la misma clave del `APP_PIN`.

En el plan gratis de Render el servidor se "duerme" tras un rato sin uso. La primera vez que abres la app puede tardar cerca de un minuto en despertar. Ábrela unos minutos antes de salir.

## 4. Ponerla en tu página personal

- Desde tu página, pon un enlace o botón al link de Render.
- Si tu página tiene dominio propio, en Render ve a "Settings" y luego "Custom Domains", y agrega por ejemplo `ruta.tudominio.com`.
- En el celular, abre el link y elige "Agregar a pantalla de inicio" para usarla como una app.

## Probar en tu computador

```
GEMINI_API_KEY=tu_clave node server.js
```

Abre http://localhost:3000

## Si la IA no está disponible

Puedes agregar pasajeros a mano con "Agregar pasajero a mano". El orden de la ruta, Waze, Google Maps y WhatsApp funcionan sin IA.
