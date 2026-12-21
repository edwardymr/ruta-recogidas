// Cuenta del conductor: crear cuenta (24 h gratis), entrar, tiempo restante, comprar pases con Wompi.
// La app queda tapada por esta pantalla mientras no haya sesión o el tiempo esté vencido.
(() => {
  const K = 'rr_sesion';
  let tk = localStorage.getItem(K) || '';
  let estado = null;
  let modo = 'crear';
  let aviso = '';
  const fmt = n => '$' + n.toLocaleString('es-CO');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dur = ms => { const m = Math.max(0, Math.round(ms / 60e3)); const h = Math.floor(m / 60); return h ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };

  async function api(path, body) {
    const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: 'Bearer ' + tk } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && tk) salir(j.error);
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
    return j;
  }
  function guardar(j) {
    if (j.token) { tk = j.token; localStorage.setItem(K, tk); }
    if (j.estado) estado = j.estado;
    // Nombre y placa de la cuenta pasan a los mensajes de WhatsApp si el conductor no los ha cambiado.
    try {
      const cfg = JSON.parse(localStorage.getItem('rr_cfg') || '{}') || {};
      let cambio = false;
      if (estado && !cfg.nombre) { cfg.nombre = estado.nombre; cambio = true; }
      if (estado && !cfg.placa) { cfg.placa = estado.placa; cambio = true; }
      if (cambio) { localStorage.setItem('rr_cfg', JSON.stringify(cfg)); return true; }
    } catch (e) {}
    return false;
  }
  function salir(msg) { tk = ''; estado = null; localStorage.removeItem(K); modo = 'entrar'; aviso = msg || ''; pintar(); }

  const css = `
  #rrGate{position:fixed;inset:0;z-index:50;background:var(--bg);overflow:auto;display:none}
  #rrGate.on{display:block}
  #rrGate .in{max-width:460px;margin:0 auto;padding:28px 18px 40px}
  #rrGate h2{font-size:30px;line-height:1.1;margin:0 0 6px}
  #rrGate .lead{color:var(--mute);margin:0 0 18px}
  #rrGate .gift{display:flex;gap:12px;align-items:center;background:var(--card);border:2px solid var(--road);border-radius:14px;padding:12px 14px;margin-bottom:16px}
  #rrGate .gift b{font-family:"Barlow Semi Condensed",Barlow,sans-serif;font-size:22px}
  #rrGate label{display:block;font-size:14px;color:var(--mute);margin:12px 0 4px}
  #rrGate .tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px}
  #rrGate .tabs button[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
  #rrGate .go{width:100%;margin-top:18px;background:var(--ink);color:var(--bg);border-color:var(--ink);font-weight:600;min-height:52px}
  #rrGate .err{color:var(--warn,#c0392b);min-height:1.4em;margin-top:10px;white-space:pre-wrap}
  #rrGate .ok{color:var(--wa,#1e9e57)}
  .rrPlanes{display:grid;gap:10px;margin:14px 0}
  .rrPlan{display:flex;justify-content:space-between;align-items:center;width:100%;min-height:64px;padding:12px 16px;border-radius:14px;border:2px solid var(--line);background:var(--card);text-align:left}
  .rrPlan b{font-family:"Barlow Semi Condensed",Barlow,sans-serif;font-size:24px}
  .rrPlan .p{font-size:22px;font-weight:700}
  .rrPlan.dest{border-color:var(--ink)}
  .rrMetodos{font-size:14px;color:var(--mute)}
  #rrChip{display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:4px 12px;border-radius:999px;border:1px solid var(--line);background:var(--card);font-size:14px;cursor:pointer}
  #rrChip .dot{width:10px;height:10px;border-radius:50%;background:var(--wa,#1e9e57)}
  #rrChip.bajo .dot{background:var(--road)}
  .rrPaso h3{margin:6px 0 4px;font-size:22px}
  .rrN{display:flex;gap:10px;align-items:flex-start;margin:14px 0 8px}
  .rrN i{font-style:normal;flex:none;width:28px;height:28px;border-radius:50%;background:var(--ink);color:var(--bg);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px}
  .rrCta{display:flex;justify-content:space-between;align-items:center;gap:10px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px 8px 8px 14px;margin-bottom:8px}
  .rrCta b{font-size:19px;letter-spacing:.5px}
  .rrQrs{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}
  .rrQrs figure{margin:0;text-align:center;font-size:14px;font-weight:600}
  .rrQr{display:block;width:100%;border-radius:12px;background:#fff;padding:8px;border:1px solid var(--line)}
  .rrWa{width:100%;min-height:52px;background:var(--wa);color:#fff;border-color:var(--wa);font-weight:700}
  .rrLink{border:0;background:none;padding:0;min-height:32px;color:var(--mute)}
  .rrEspera{background:var(--card);border:2px solid var(--road);border-radius:12px;padding:10px 14px}
  #rrHoja{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.45);display:none;align-items:flex-end;justify-content:center}
  #rrHoja.on{display:flex}
  #rrHoja .in{background:var(--bg);width:100%;max-width:520px;border-radius:18px 18px 0 0;padding:18px 18px 28px;max-height:90vh;overflow:auto}
  `;

  let info = null;     // datos de pago del dueño (números, QR, WhatsApp)
  let elegido = null;  // plan elegido, mientras se muestran los pasos de pago
  const SOL = 'rr_solicitud';
  async function cargarInfo() { try { info = await api('/api/pago-info'); } catch (e) { info = info || {}; } }
  const solicitud = () => { try { const x = JSON.parse(localStorage.getItem(SOL)); return x && Date.now() - x.fecha < 48 * 3600e3 ? x : null; } catch (e) { return null; } };

  function planesHTML() {
    const pl = (estado && estado.planes) || [];
    const sol = solicitud();
    if (elegido) return pasosPagoHTML(pl.find(p => p.id === elegido));
    return `${sol ? `<p class="rrEspera">⏳ Avisaste el pago del pase de <b>${esc(sol.planNombre)}</b>. Apenas se confirme, la app se desbloquea sola. Tu código es <b>${esc(estado.codigo)}</b>.</p>` : ''}
    <div class="rrPlanes">${pl.map((p, i) => `<button class="rrPlan${i === pl.length - 1 ? ' dest' : ''}" data-plan="${p.id}"><span><b>${esc(p.nombre)}</b><br><span class="rrMetodos">de uso completo</span></span><span class="p">${fmt(p.precio)}</span></button>`).join('')}</div>
    <p class="rrMetodos">Pagas por transferencia desde Nequi, Daviplata o cualquier banco (llave Bre-B o QR). Si aún te queda tiempo, el pase se suma al final.</p>`;
  }

  function pasosPagoHTML(p) {
    const i = info || {};
    const fila = (medio, valor) => valor ? `<div class="rrCta"><span><span class="rrMetodos">${medio}</span><br><b>${esc(valor)}</b></span><button data-copiar="${esc(valor.replace(/[^\d]/g, '') || valor)}">Copiar</button></div>` : '';
    const cuentas = fila('Nequi', i.nequi) + fila('Daviplata', i.daviplata) + fila('Bancolombia', i.bancolombia) + fila('Llave Bre-B', i.llave);
    if (!cuentas && !(i.qrs || []).length) return `<p class="err">El administrador aún no ha puesto sus datos de pago. Escríbele para activar tu pase.</p><button data-atras>← Volver</button>`;
    return `<div class="rrPaso">
      <p style="margin:0"><button data-atras class="rrLink">← Elegir otro pase</button></p>
      <h3>Pase de ${esc(p.nombre)} · ${fmt(p.precio)}</h3>
      <p class="rrN"><i>1</i><span>Transfiere <b>${fmt(p.precio)}</b> a una de estas cuentas${i.titular ? ` (a nombre de ${esc(i.titular)})` : ''}:</span></p>
      ${cuentas}
      ${(i.qrs || []).length ? `<p class="rrMetodos" style="margin:10px 0 4px">O paga con un código QR:</p><div class="rrQrs">${i.qrs.map(q => `<figure><img class="rrQr" src="${esc(q.src)}" alt="QR ${esc(q.nombre)}"><figcaption>${esc(q.nombre)}</figcaption></figure>`).join('')}</div>` : ''}
      <p class="rrN"><i>2</i><span>Envía el pantallazo del pago por WhatsApp. El mensaje ya lleva tu código <b>${esc(estado.codigo)}</b> para identificarte.</span></p>
      ${i.whatsapp ? `<button class="rrWa" data-wa="${p.id}">Enviar comprobante por WhatsApp</button>` : '<p class="err">Falta el WhatsApp del administrador.</p>'}
      <p class="rrMetodos">Cuando se confirme tu pago, la app se desbloquea sola en este celular.</p>
      ${i.wompi ? `<button data-wompi="${p.id}" style="width:100%;margin-top:8px">Pagar con tarjeta o PSE</button>` : ''}
      ${i.nota ? `<p class="rrMetodos">${esc(i.nota)}</p>` : ''}
      <div class="err" id="rrPagoErr"></div></div>`;
  }

  function pintar() {
    const g = document.getElementById('rrGate');
    const chip = document.getElementById('rrChip');
    if (!tk || !estado) {
      g.classList.add('on'); chip.hidden = true;
      const crear = modo === 'crear';
      g.querySelector('.in').innerHTML = `
        <h2>Ruta de recogidas</h2>
        <p class="lead">Sube la foto de la tabla y la app te arma la ruta, el orden de paradas, Waze y los avisos de WhatsApp.</p>
        <div class="gift"><span style="font-size:30px;flex:none">🎁</span><span><b>24 horas gratis</b><br>Crea tu cuenta y úsala completa. Después, ${fmt(3000)} por 12 horas o ${fmt(5000)} por 24 horas.</span></div>
        <div class="tabs" role="group"><button data-m="crear" aria-pressed="${crear}">Crear cuenta</button><button data-m="entrar" aria-pressed="${!crear}">Ya tengo cuenta</button></div>
        <form id="rrForm" autocomplete="on">
          <label for="rrCel">Tu celular</label><input id="rrCel" inputmode="numeric" autocomplete="tel" placeholder="3001234567" required>
          <label for="rrPin">${crear ? 'Inventa una clave de 4 a 6 números' : 'Tu clave'}</label><input id="rrPin" type="password" inputmode="numeric" autocomplete="${crear ? 'new-password' : 'current-password'}" maxlength="6" required>
          ${crear ? `<label for="rrNom">Tu nombre (así te verán los pasajeros)</label><input id="rrNom" autocomplete="name" required>
          <label for="rrPla">Placa del vehículo</label><input id="rrPla" autocapitalize="characters" required>` : ''}
          <button class="go" type="submit">${crear ? 'Crear cuenta y empezar gratis' : 'Entrar'}</button>
          <div class="err" id="rrErr">${esc(aviso)}</div>
          ${crear ? '' : '<p class="rrMetodos">¿Olvidaste la clave? Escríbele al administrador de la app para que te asigne una nueva.</p>'}
        </form>`;
      g.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { modo = b.dataset.m; aviso = ''; pintar(); });
      g.querySelector('#rrForm').onsubmit = async e => {
        e.preventDefault();
        const err = g.querySelector('#rrErr'); err.textContent = ''; err.className = 'err';
        const btn = g.querySelector('.go'); btn.disabled = true;
        try {
          const body = { cel: g.querySelector('#rrCel').value, pin: g.querySelector('#rrPin').value };
          if (crear) {
            body.nombre = g.querySelector('#rrNom').value; body.placa = g.querySelector('#rrPla').value;
            let d = localStorage.getItem('rr_disp');
            if (!d) { d = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('rr_disp', d); }
            body.dispositivo = d;
          }
          const j = await api(crear ? '/api/registro' : '/api/entrar', body);
          aviso = j.aviso || '';
          if (guardar(j)) return location.reload();
          pintar();
        } catch (x) {
          // Si ya tiene cuenta, se le pasa a "Entrar" con su celular escrito.
          if (crear && /ya tiene cuenta/.test(x.message)) { const c = g.querySelector('#rrCel').value; modo = 'entrar'; aviso = 'Ese celular ya tiene cuenta. Escribe tu clave para entrar.'; pintar(); g.querySelector('#rrCel').value = c; g.querySelector('#rrPin').focus(); return; }
          err.textContent = x.message;
        }
        btn.disabled = false;
      };
      return;
    }
    chip.hidden = false;
    if (!estado.activo) {
      g.classList.add('on');
      g.querySelector('.in').innerHTML = `
        <h2>${!estado.pagado ? 'Tus 24 horas gratis terminaron' : 'Tu tiempo terminó'}</h2>
        <p class="lead">Hola ${esc(estado.nombre.split(' ')[0])}. Compra un pase para seguir usando la app. Tu ruta y tus mensajes siguen guardados en este celular.</p>
        ${aviso ? `<p class="err">${esc(aviso)}</p>` : ''}
        ${planesHTML()}
        <button class="rrSalir" style="margin-top:8px">Salir de la cuenta (${esc(estado.cel)})</button>`;
      conectarPlanes(g);
      g.querySelector('.rrSalir').onclick = () => salir();
    } else {
      g.classList.remove('on');
      if (solicitud()) localStorage.removeItem(SOL);
    }
    const bajo = estado.restanteMs < 2 * 3600e3;
    chip.className = bajo ? 'bajo' : '';
    chip.innerHTML = `<span class="dot"></span>${estado.enPrueba ? 'Gratis' : 'Activa'}: ${dur(estado.restanteMs)}`;
  }

  function conectarPlanes(root) {
    const repintar = () => (root.id === 'rrHoja' ? abrirHoja() : pintar());
    root.querySelectorAll('[data-plan]').forEach(b => b.onclick = async () => { elegido = b.dataset.plan; if (!info) await cargarInfo(); repintar(); });
    root.querySelectorAll('[data-atras]').forEach(b => b.onclick = () => { elegido = null; repintar(); });
    root.querySelectorAll('[data-copiar]').forEach(b => b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copiar); b.textContent = '✓ Copiado'; } catch (e) { b.textContent = b.dataset.copiar; }
    });
    root.querySelectorAll('[data-wa]').forEach(b => b.onclick = () => {
      const p = estado.planes.find(x => x.id === b.dataset.wa);
      const txt = `Hola, pagué el pase de ${p.nombre} (${fmt(p.precio)}) de Ruta de recogidas.\nCódigo: ${estado.codigo}\nCelular: ${estado.cel}\nPlaca: ${estado.placa}\nNombre: ${estado.nombre}\nAquí va el pantallazo del pago.`;
      // Se avisa al servidor sin esperar, para que WhatsApp abra de una (en iPhone abrir después de esperar se bloquea).
      fetch('/api/solicitud', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk }, body: JSON.stringify({ plan: p.id }) }).catch(() => {});
      localStorage.setItem(SOL, JSON.stringify({ plan: p.id, planNombre: p.nombre, fecha: Date.now() }));
      elegido = null;
      location.href = `https://wa.me/57${info.whatsapp}?text=${encodeURIComponent(txt)}`;
      setTimeout(repintar, 500);
    });
    root.querySelectorAll('[data-wompi]').forEach(b => b.onclick = async () => {
      const err = root.querySelector('#rrPagoErr'); err.textContent = 'Abriendo el pago…';
      try {
        const j = await api('/api/pagar', { plan: b.dataset.wompi, volver: location.origin + location.pathname });
        location.href = j.url;
      } catch (x) { err.textContent = x.message; }
    });
  }

  function abrirHoja() {
    const h = document.getElementById('rrHoja');
    h.querySelector('.in').innerHTML = `
      <h2 style="margin:0 0 4px">Tu cuenta</h2>
      <p class="lead" style="margin:0">${esc(estado.nombre)} · ${esc(estado.placa)} · ${esc(estado.cel)}</p>
      <p style="font-size:18px;margin:12px 0 0">${estado.activo ? `Te quedan <b>${dur(estado.restanteMs)}</b>${estado.enPrueba ? ' de prueba gratis' : ''}.<br><span class="rrMetodos">Hasta ${new Date(estado.hasta).toLocaleString('es-CO', { weekday: 'short', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}</span>` : 'Tu tiempo terminó.'}</p>
      <p style="margin:16px 0 0;font-weight:600">Sumar tiempo</p>
      ${planesHTML()}
      <div class="row" style="display:flex;gap:8px;flex-wrap:wrap"><button class="rrCerrar">Cerrar</button><button class="rrSalir">Salir de la cuenta</button></div>`;
    conectarPlanes(h);
    h.querySelector('.rrCerrar').onclick = () => h.classList.remove('on');
    h.querySelector('.rrSalir').onclick = () => { h.classList.remove('on'); salir(); };
    h.classList.add('on');
  }

  async function refrescar() {
    if (!tk) return pintar();
    const antes = estado && estado.activo;
    try { const j = await api('/api/estado'); guardar(j); if (antes === false && estado.activo) toast('¡Pase activado! Ya puedes seguir.'); } catch (e) { if (!estado) aviso = 'Sin conexión. ' + e.message; }
    pintar();
  }

  // Al volver de Wompi: ?pago=REF&id=TX
  async function revisarRetorno() {
    const q = new URLSearchParams(location.search);
    const ref = q.get('pago'); if (!ref || !tk) return;
    history.replaceState(null, '', location.pathname);
    const id = q.get('id') || '';
    for (let i = 0; i < 6; i++) {
      try {
        const j = await api('/api/verificar', { ref, id });
        guardar(j);
        if (j.pago === 'APPROVED') { aviso = ''; pintar(); toast('Pago aprobado. ¡App desbloqueada!'); return; }
        if (['DECLINED', 'VOIDED', 'ERROR'].includes(j.pago)) { aviso = 'El pago no fue aprobado. Puedes intentarlo de nuevo.'; pintar(); return; }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 4000));
    }
    aviso = 'Tu pago sigue en proceso. Apenas se apruebe, la app se desbloquea sola.';
    pintar();
  }
  function toast(t) {
    const d = document.createElement('div');
    d.textContent = t; d.setAttribute('role', 'status');
    d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:12px 18px;border-radius:12px;z-index:70;font-weight:600';
    document.body.appendChild(d); setTimeout(() => d.remove(), 4000);
  }

  window.RRcuenta = {
    token: () => tk,
    alFallar(status, msg) { if (status === 402) { estado && (estado.activo = false); aviso = ''; pintar(); } },
  };

  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    document.body.insertAdjacentHTML('beforeend', '<div id="rrGate" role="dialog" aria-modal="true" aria-label="Cuenta"><div class="in"></div></div><div id="rrHoja" role="dialog" aria-modal="true" aria-label="Tu cuenta"><div class="in"></div></div>');
    const top = document.querySelector('header.top');
    top.insertAdjacentHTML('beforeend', '<button id="rrChip" hidden aria-label="Tu cuenta y tiempo restante"></button>');
    document.getElementById('rrChip').onclick = abrirHoja;
    document.getElementById('rrHoja').onclick = e => { if (e.target.id === 'rrHoja') e.currentTarget.classList.remove('on'); };
    cargarInfo(); refrescar().then(revisarRetorno);
    // El contador baja solo; cuando llega a cero, la app se bloquea.
    // Mientras espera que le activen el pase, revisa cada 20 s.
    setInterval(() => { if (estado && !estado.activo && solicitud()) refrescar(); }, 20e3);
    setInterval(() => {
      if (!estado || !estado.activo) return;
      estado.restanteMs = estado.hasta - Date.now();
      if (estado.restanteMs <= 0) refrescar(); else pintar();
    }, 30e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refrescar(); });
  });
})();
