# Ruta de recogidas

App para conductores en Bogotá: subes la foto de la tabla de recogidas, la IA la lee, la app detecta ENTRADA o SALIDA, ordena la ruta (rodeando el aeropuerto) y te da botones de Waze, Google Maps y WhatsApp por pasajero.

## Cómo se cobra

- Cada conductor crea su cuenta con **celular, clave de 4 a 6 números, nombre y placa**. Recibe un **código** (ej. `R48213`).
- Las **primeras 24 horas son gratis** para cada conductor (cada celular). Una placa puede tener varios conductores. En un mismo teléfono la prueba se da una sola vez, aunque se creen otras cuentas.
- Después compra un pase: **12 horas por $3.000** o **24 horas por $5.000**. Si aún le queda tiempo, el pase se suma al final.
- El conductor transfiere a tu Nequi, Daviplata, Bancolombia o QR y toca **"Enviar comprobante por WhatsApp"**. Te llega un mensaje con su código, celular y placa, y él adjunta el pantallazo.
- Tú entras a **`/admin.html`**. Arriba aparece **"Por activar"** con ese conductor. Revisas que te llegó la plata y tocas **"Activar 24 horas"**. La app del conductor se desbloquea sola en menos de un minuto.
- Una cuenta solo puede estar abierta en un celular a la vez: si entra en otro, el primero se cierra. Así no se presta.
- Cuando el tiempo se acaba, la app se bloquea y el servidor deja de leer tablas para esa cuenta.

Los precios se cambian en `lib/core.mjs`, en `PLANES`.

## Archivos

- `public/index.html`: la app. `public/cuenta.js`: cuenta, tiempo y pago.
- `public/admin.html`: tu panel de control.
- `lib/core.mjs`: cuentas, pases y pagos. `lib/ia.mjs`: lectura de la foto con IA.
- `netlify/edge-functions/api.js`: el servidor en Netlify (`/api/*`). Guarda los datos en Netlify Blobs, que viene incluido.
- `server.js`: para probar en tu computador (`npm install` y luego `npm start`).

## Publicar en Netlify (gratis)

1. Sube esta carpeta a un repositorio de GitHub.
2. En Netlify: **Add new site → Import an existing project →** elige el repositorio. No hay que cambiar nada de la configuración de compilación.
3. En **Site configuration → Environment variables** agrega:
   - `SESSION_SECRET`: una frase larga inventada (ej. 40 letras y números al azar). No la compartas.
   - `ADMIN_KEY`: la clave para entrar a tu panel.
   - `GEMINI_API_KEY` (o `ANTHROPIC_API_KEY`): la clave de la IA que lee las fotos.
4. Vuelve a publicar (**Deploys → Trigger deploy**).
5. Entra a `https://TU-SITIO.netlify.app/admin.html`, escribe tu `ADMIN_KEY` y llena **"Mis datos de pago"**: tu WhatsApp, Nequi, Daviplata, Bancolombia y la imagen del QR.

## Pago automático con Wompi (opcional, apagado)

El código también sabe cobrar con Wompi (tarjeta y PSE) y desbloquear solo. Queda apagado mientras no pongas estas variables: `WOMPI_PUBLIC_KEY`, `WOMPI_INTEGRITY_SECRET`, `WOMPI_EVENTS_SECRET`, y la URL de eventos `https://TU-SITIO.netlify.app/api/wompi-eventos` en Wompi. Wompi cobra 2,65 % + $700 + IVA por pago.

## Pruebas

`npm test` prueba las cuentas, la prueba gratis, el bloqueo, la activación manual y los pagos.
