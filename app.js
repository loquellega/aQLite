/*
  aQLite · interfaz
  Lista de cues, medios, mapeo y ajustes. Le manda órdenes al motor: el de esta misma
  pantalla (teléfono, modo función) o el de la ventana de salida (computadora).
  Parte de la colección Alchemy of Meaning (Alquimia del Significado).
  © 2026 Héctor Cruz Juárez · https://hectorcruz.com.mx
  Software libre bajo licencia GPL-3.0-or-later.
*/
(function () {
  'use strict';
  const VERSION = 'v0.9';
  const I = window.AQL_I18N, t = I.t;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const uid = () => Math.random().toString(36).slice(2, 9);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CLAVE = 'aqlite.show.v1', CLAVE_PREF = 'aqlite.pref.v1';
  const ESQ_DEF = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const nombreTipo = tp => t('tipo_' + tp);

  // ---------- archivos en el navegador (IndexedDB) ----------
  const DB = {
    db: null,
    abrir() {
      return new Promise((ok, mal) => {
        if (!window.indexedDB) return mal(new Error('sin IndexedDB'));
        const r = indexedDB.open('aqlite', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('medios', { keyPath: 'id' });
        r.onsuccess = () => { this.db = r.result; ok(); };
        r.onerror = () => mal(r.error);
      });
    },
    tx(modo, fn) {
      return new Promise((ok, mal) => {
        if (!this.db) return mal(new Error('sin base'));
        const t = this.db.transaction('medios', modo);
        const req = fn(t.objectStore('medios'));
        t.oncomplete = () => ok(req && req.result);
        t.onerror = () => mal(t.error);
        t.onabort = () => mal(t.error);
      });
    },
    poner(o) { return this.tx('readwrite', s => s.put({ id: o.id, nombre: o.nombre, tipo: o.tipo, blob: o.blob, dur: o.dur, tam: o.tam, w: o.w || 0, h: o.h || 0 })); },
    todos() { return this.tx('readonly', s => s.getAll()); },
    borrar(id) { return this.tx('readwrite', s => s.delete(id)); }
  };

  // ---------- estado ----------
  function showNuevo() {
    return { formato: 'aqlite/1', nombre: t('mi_show'), resolucion: [1280, 720], alto: 1,
      superficies: [{ id: 1, esquinas: ESQ_DEF.map(p => p.slice()) }], cues: [], nombresMedios: {}, patron: { nombre: '', modo: 'salida' } };
  }
  function leer() { try { const s = JSON.parse(localStorage.getItem(CLAVE)); return s && s.formato === 'aqlite/1' ? s : null; } catch (e) { return null; } }
  let show = leer() || showNuevo();
  // si nunca se eligió, sigue la preferencia del sistema (oscuro de noche en muchos teléfonos)
  let pref = { sala: !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches), ayuda: true, idioma: I.detectar() };
  try { Object.assign(pref, JSON.parse(localStorage.getItem(CLAVE_PREF)) || {}); } catch (e) {}
  I.idioma(pref.idioma);

  const lib = new Map();         // id → { id, nombre, tipo, blob, dur, tam, url }
  const corriendo = new Map();   // run → { cueId, t, dur, saliendo, loop }
  let siguiente = 0, runSeq = 0, pausado = false, funcion = false, listo = false;
  let supSel = show.superficies[0].id, esqSel = 0, pestana = 'cues', editId = null;
  let caja = { s: 1, tx: 0, ty: 0, W: 1280, H: 720 };
  if (!show.patron) show.patron = { nombre: '', modo: 'salida' };
  let patronOn = false;
  let ultimoAlto = 0, wake = null, dbFalla = false, cueParaArchivo = null;

  let guardarT = 0;
  function guardar() {
    clearTimeout(guardarT);
    guardarT = setTimeout(() => {
      for (const c of show.cues) { const m = lib.get(c.medio); if (m) show.nombresMedios[c.medio] = m.nombre; }
      try { localStorage.setItem(CLAVE, JSON.stringify(show)); } catch (e) {}
    }, 250);
  }
  function guardarPref() { try { localStorage.setItem(CLAVE_PREF, JSON.stringify(pref)); } catch (e) {} }

  // ---------- temporizadores que respetan la pausa ----------
  const timers = new Set();
  function temporizar(fn, seg) {
    const t = { rest: Math.max(0, +seg || 0) * 1000, id: 0, t0: 0 };
    t.arrancar = () => { t.t0 = performance.now(); t.id = setTimeout(() => { timers.delete(t); fn(); }, t.rest); };
    t.pausar = () => { clearTimeout(t.id); t.rest = Math.max(0, t.rest - (performance.now() - t.t0)); };
    timers.add(t);
    if (!pausado) t.arrancar();
  }
  function cancelarTimers() { for (const t of timers) clearTimeout(t.id); timers.clear(); }

  // ---------- motores: local y ventana de salida ----------
  const motor = new window.AQLMotor($('#motorRaiz'), { on: m => deMotor(m, 'local') });
  const canal = 'BroadcastChannel' in window ? new BroadcastChannel('aqlite') : null;
  let remota = false, salidaActiva = false, vivoT = 0;

  function aSalida(m) { if (!canal) return; m.de = 'control'; try { canal.postMessage(m); } catch (e) {} }
  function enviar(m) { if (remota) aSalida(m); else motor.recibir(m); }
  function enviarConfig() {
    const m = { t: 'config', resolucion: show.resolucion, superficies: show.superficies };
    motor.recibir(Object.assign({}, m, { guias: { on: false } }));
    if (remota) aSalida(Object.assign({}, m, { guias: { on: pestana === 'mapeo' && !funcion, sel: supSel } }));
  }
  function enviarPatron() {
    const m = { t: 'patron', on: patronOn, nombre: show.patron.nombre, modo: show.patron.modo, titulo: t('pat_titulo'), sup: t('pat_sup') };
    motor.recibir(Object.assign({}, m));
    if (remota) aSalida(Object.assign({}, m));
  }
  function alternarPatron(on) {
    patronOn = on == null ? !patronOn : !!on;
    enviarPatron(); renderBanda(); renderTransporte();
  }
  function enviarMedio(m) {
    motor.recibir({ t: 'medio', id: m.id, tipo: m.tipo, blob: m.blob });
    if (remota) aSalida({ t: 'medio', id: m.id, tipo: m.tipo, blob: m.blob });
  }

  if (canal) canal.onmessage = ev => {
    const m = ev.data;
    if (!m || m.de !== 'salida' || !listo) return;
    if (m.t === 'hola') { conectarSalida(true); return; }
    if (m.t === 'vivo') { vivoT = performance.now(); if (!remota) conectarSalida(true); return; }
    if (m.t === 'adios') { desconectarSalida(); return; }
    if (m.t === 'activa') { salidaActiva = true; vivoT = performance.now(); actualizarVista(); return; }
    if (m.t === 'tecla') { if (m.k === 'go') go(); else if (m.k === 'alto') detenerTodo(); return; }
    if (remota) deMotor(m, 'salida');
  };

  function conectarSalida(reenviar) {
    const era = remota;
    remota = true; vivoT = performance.now();
    if (!era) { motor.recibir({ t: 'panico', seg: 0 }); corriendo.clear(); cancelarTimers(); }
    if (reenviar || !era) {
      for (const m of lib.values()) aSalida({ t: 'medio', id: m.id, tipo: m.tipo, blob: m.blob });
      enviarConfig();
      aSalida({ t: 'patron', on: patronOn, nombre: show.patron.nombre, modo: show.patron.modo, titulo: t('pat_titulo'), sup: t('pat_sup') });
      aSalida({ t: 'idioma', lang: I.idioma() });
      if (pausado) aSalida({ t: 'pausa', on: true });
      precargarSiguiente();
    }
    if (!era) aviso(t('salida_conectada'));
    actualizarVista(); render();
  }
  function desconectarSalida() {
    if (!remota) return;
    remota = false; salidaActiva = false;
    corriendo.clear(); cancelarTimers();
    aviso(t('salida_cerrada'));
    enviarConfig(); precargarSiguiente(); actualizarVista(); render();
  }
  setInterval(() => {
    if (!remota) return;
    aSalida({ t: 'vivo' });
    if (performance.now() - vivoT > 3500) desconectarSalida();
  }, 1000);

  function abrirSalida() {
    despertar();
    const w = window.open('salida.html', 'aqlite-salida', 'popup=yes,width=960,height=540');
    if (!w) { aviso(t('popup_bloqueado')); return; }
    try { w.focus(); } catch (e) {}
  }

  function deMotor(m, fuente) {
    if (m.t === 'caja') { if (fuente === 'local') { caja = m.caja; dibujarMapa(); } return; }
    if ((fuente === 'local') === remota) return; // solo escucha al motor que tiene la imagen
    switch (m.t) {
      case 'estado':
        for (const e of m.activos) { const c = corriendo.get(e.run); if (c) Object.assign(c, e); }
        actualizarProgreso();
        break;
      case 'fin': {
        const c = cuePorId(m.cueId);
        if (c && c.seguir === 'fin') temporizar(() => seguirDesde(c), c.espera);
        break;
      }
      case 'libre':
        corriendo.delete(m.run); actualizarProgreso(); renderBanda();
        break;
      case 'error': aviso(m.codigo ? t('err_' + m.codigo, { n: m.n || '' }) : (m.texto || t('error'))); break;
      case 'bloqueado':
        aviso(t(remota ? 'bloqueado_remoto' : 'bloqueado_local'));
        break;
    }
  }

  // ---------- cues ----------
  const cuePorId = id => show.cues.find(c => c.id === id);
  const numero = (c, i) => c.n || String((i == null ? show.cues.indexOf(c) : i) + 1);
  const sinExt = n => String(n || '').replace(/\.[^.]+$/, '');

  function nuevoCue(tipo, medioId) {
    // atajos: fundir audio y fundir video son cues de fundido con su objetivo ya puesto
    if (tipo === 'fundir-audio' || tipo === 'fundir-video') {
      const f = nuevoCue('fundido');
      const audio = tipo === 'fundir-audio';
      f.objetivo = audio ? 'audio' : 'video';
      f.nombre = t(audio ? 'n_fundir_audio' : 'n_fundir_video');
      f.dur = 3;
      return f;
    }
    const c = { id: uid(), n: '', nombre: '', tipo, medio: null, superficie: supSel || 1, ajuste: 'cubrir',
      fadeIn: tipo === 'audio' ? 1 : 0.5, fadeOut: 1, loop: false, sonido: true, volumen: 1, alTerminar: 'mantener',
      objetivo: 'todo', dur: 2, nivel: 0, seguir: 'no', espera: 0, camara: '', espejo: false };
    if (tipo === 'fundido') c.nombre = t('n_fundir_todo');
    else if (tipo === 'senal') c.nombre = t('n_senal');
    else {
      let m = medioId ? lib.get(medioId) : null;
      if (!m) { const usados = new Set(show.cues.map(x => x.medio)); const de = [...lib.values()].filter(x => x.tipo === tipo); m = de.find(x => !usados.has(x.id)) || de[de.length - 1]; }
      if (m) { c.medio = m.id; c.nombre = sinExt(m.nombre); }
      else c.nombre = t('nuevo_tipo', { t: nombreTipo(tipo) });
    }
    return c;
  }
  function agregarCue(tipo, medioId, abrir) {
    const c = nuevoCue(tipo, medioId);
    show.cues.push(c);
    guardar(); render(); precargarSiguiente();
    if (abrir) abrirEditor(c.id);
    const el = document.querySelector('.cue[data-id="' + c.id + '"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    return c;
  }

  function paraMotor(c) { return JSON.parse(JSON.stringify(c)); }

  let ultimoGo = 0;
  function go() {
    const ahora = performance.now();
    if (ahora - ultimoGo < 300) return; // protección contra doble toque accidental
    ultimoGo = ahora;
    despertar();
    if (pausado) { alternarPausa(); return; }
    if (patronOn) { alternarPatron(false); aviso(t('patron_oculto')); return; }
    const c = show.cues[siguiente];
    if (!c) { aviso(t('fin_lista')); return; }
    siguiente++;
    disparar(c);
    render(); precargarSiguiente(); seguirVisible();
  }
  function disparar(c) {
    const run = ++runSeq;
    corriendo.set(run, { cueId: c.id, t: 0, dur: 0 });
    enviar({ t: 'go', cue: paraMotor(c), run });
    if (c.seguir === 'con') temporizar(() => seguirDesde(c), c.espera);
    renderBanda(); actualizarProgreso();
  }
  function seguirDesde(c) {
    const i = show.cues.indexOf(c);
    if (i < 0) return;
    const nx = show.cues[i + 1];
    if (!nx || siguiente !== i + 1) return; // si ya avanzaste a mano, no se repite
    siguiente = i + 2;
    disparar(nx);
    render(); precargarSiguiente(); seguirVisible();
  }
  // precarga el siguiente cue y, si ese dispara otro solo, también el que viene (el motor guarda dos)
  function precargarSiguiente() {
    guardarPosicion();
    let n = 0;
    for (let i = siguiente; i < show.cues.length && n < 2; i++) {
      const c = show.cues[i];
      if (c.tipo === 'senal' || (c.tipo !== 'fundido' && lib.has(c.medio))) { enviar({ t: 'precargar', cue: paraMotor(c) }); n++; }
      if (c.seguir === 'no' && i > siguiente) break;
      if (c.seguir === 'no' && n) break;
    }
  }
  // si la página se recarga a media función, regresa al mismo cue
  function guardarPosicion() { try { sessionStorage.setItem('aqlite.siguiente', String(siguiente)); } catch (e) {} }
  function detenerTodo() {
    despertar();
    cancelarTimers();
    const ahora = performance.now();
    let seg = ahora - ultimoAlto < 1500 ? 0 : (+show.alto || 0);
    ultimoAlto = ahora;
    if (pausado) { seg = 0; pausado = false; enviar({ t: 'panico', seg: 0 }); enviar({ t: 'pausa', on: false }); }
    else enviar({ t: 'panico', seg });
    aviso(seg ? t('fundiendo', { s: seg }) : t('detenido'));
    render();
  }
  function alternarPausa() {
    pausado = !pausado;
    enviar({ t: 'pausa', on: pausado });
    for (const t of timers) { if (pausado) t.pausar(); else t.arrancar(); }
    render();
  }
  function elegir(i) {
    siguiente = Math.max(0, Math.min(show.cues.length, i));
    render(); precargarSiguiente(); seguirVisible();
  }
  function seguirVisible() {
    const c = show.cues[siguiente];
    const el = c && document.querySelector('.cue[data-id="' + c.id + '"]');
    if (el && el.scrollIntoView && pestana === 'cues') el.scrollIntoView({ block: 'nearest' });
  }

  // ---------- despertar: audio, elementos y pantalla encendida ----------
  function despertar() {
    motor.desbloquear();
    if ('wakeLock' in navigator && !wake) {
      navigator.wakeLock.request('screen').then(w => { wake = w; w.addEventListener('release', () => { wake = null; }); }).catch(() => {});
    }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && runSeq) despertar(); });

  // ---------- render ----------
  function render() { renderLista(); renderSig(); renderBanda(); renderTransporte(); actualizarProgreso(); }

  function detalleCue(c) {
    const p = [];
    if (c.tipo === 'fundido') {
      p.push(t('det_fundido', { s: +c.dur || 0 }) + (+c.nivel ? t('det_nivel', { n: +c.nivel }) : ''));
      p.push(textoObjetivo(c.objetivo));
    } else if (c.tipo === 'senal') {
      p.push(nombreTipo('senal'));
      p.push(esc(nombreCamara(c.camara)));
      if (show.superficies.length > 1) p.push('S' + c.superficie);
      if (+c.fadeIn) p.push(t('entra', { s: +c.fadeIn }));
      if (c.espejo) p.push('⇋');
    } else {
      const m = lib.get(c.medio);
      p.push(nombreTipo(c.tipo));
      p.push(m ? esc(m.nombre) : '<span class="falta">' + t('falta_archivo') + '</span>');
      if (c.tipo !== 'audio' && show.superficies.length > 1) p.push('S' + c.superficie);
      if (+c.fadeIn) p.push(t('entra', { s: +c.fadeIn }));
      if (c.loop) p.push('⟳');
    }
    return p.join(' · ');
  }
  function textoObjetivo(o) {
    if (!o || o === 'todo') return t('obj_todo');
    if (o === 'video') return t('obj_video');
    if (o === 'audio') return t('obj_audio');
    if (o.indexOf('sup:') === 0) return t('obj_sup', { n: o.slice(4) });
    if (o.indexOf('cue:') === 0) { const c = cuePorId(o.slice(4)); return c ? t('obj_cue', { n: numero(c) }) : t('obj_cue_borrado'); }
    return o;
  }

  function renderLista() {
    const ol = $('#listaCues');
    const vivos = new Set([...corriendo.values()].map(r => r.cueId));
    ol.innerHTML = show.cues.map((c, i) =>
      '<li class="cue' + (i === siguiente ? ' siguiente' : '') + (vivos.has(c.id) ? ' vivo' : '') + '" data-id="' + c.id + '" data-i="' + i + '">' +
      '<span class="n">' + esc(numero(c, i)) + '</span>' +
      '<span class="txt"><div class="nom">' + esc(c.nombre || t('sin_nombre')) +
      (c.seguir !== 'no' ? ' <span class="seguir">' + t(c.seguir === 'con' ? 'seguir_con' : 'seguir_fin') + (+c.espera ? ' +' + (+c.espera) + 's' : '') + '</span>' : '') +
      '</div><div class="det">' + detalleCue(c) + '</div></span>' +
      '<button type="button" class="ed" aria-label="' + esc(t('editar_cue', { n: numero(c, i) })) + '">✎</button>' +
      '<span class="barra-prog"><i></i></span></li>').join('');
    $('#cuesVacio').style.display = show.cues.length ? 'none' : '';
    filas = new Map();
    for (const li of ol.children) filas.set(li.dataset.id, { li, barra: li.querySelector('.barra-prog i'), vivo: false, w: '' });
    habiaProgreso = true;
  }
  let filas = new Map(), habiaProgreso = false;
  function actualizarProgreso() {
    if (!corriendo.size && !habiaProgreso) return;
    habiaProgreso = corriendo.size > 0;
    const por = new Map();
    for (const r of corriendo.values()) {
      let k = r.dur > 0 ? (r.t / r.dur) : (r.saliendo ? 1 : 0);
      if (r.loop && r.dur > 0) k = (r.t % r.dur) / r.dur;
      por.set(r.cueId, Math.max(por.get(r.cueId) || 0, Math.min(1, k)));
    }
    for (const [id, f] of filas) {
      const k = por.get(id), w = k != null ? (Math.max(0.02, k) * 100).toFixed(1) + '%' : '0';
      if (f.vivo !== (k != null)) { f.vivo = k != null; f.li.classList.toggle('vivo', f.vivo); }
      if (f.w !== w) { f.w = w; f.barra.style.width = w; }
    }
  }
  function renderSig() {
    const c = show.cues[siguiente];
    $('#sig').innerHTML = c ? t('siguiente') + '<b>' + esc(numero(c)) + ' · ' + esc(c.nombre || '') + '</b>' : (show.cues.length ? t('fin_de_lista') : '');
  }
  function renderBanda() {
    const p = ['aqlite', remota ? t('banda_ventana') + (salidaActiva ? '' : t('banda_sin_activar')) : t('banda_local')];
    p.push(t(corriendo.size === 1 ? 'activo' : 'activos', { n: corriendo.size }));
    if (pausado) p.push(t('en_pausa'));
    if (patronOn) p.push(t('patron'));
    $('#banda').textContent = p.join(' · ').toUpperCase();
  }
  function renderTransporte() {
    $('#bPausa').textContent = t(pausado ? 'reanudar' : 'pausa');
    $('#bPausa').classList.toggle('on', pausado);
    $('#bSalida').classList.toggle('on', remota);
    $('#bPatron').classList.toggle('on', patronOn);
    $('#bPatron2').textContent = t(patronOn ? 'ocultar_patron' : 'mostrar_patron');
    $('#bSalida').textContent = t(remota ? 'salida_on' : 'salida_off');
  }
  function actualizarVista() {
    $('#vista').classList.toggle('remota', remota);
    $('#vistaMsg').textContent = remota ? (t('vista_remota') + (salidaActiva ? '' : t('vista_activar'))) : '';
    renderBanda(); renderTransporte(); enviarConfig();
  }

  // ---------- medios ----------
  function tipoDe(f) {
    const t = f.type || '';
    if (t.indexOf('video') === 0) return 'video';
    if (t.indexOf('audio') === 0) return 'audio';
    if (t.indexOf('image') === 0) return 'imagen';
    const e = (f.name.split('.').pop() || '').toLowerCase();
    if (['mp4', 'mov', 'm4v', 'webm'].includes(e)) return 'video';
    if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'].includes(e)) return 'audio';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(e)) return 'imagen';
    return null;
  }
  function duracion(blob, tipo, info) {
    info = info || {};
    if (tipo === 'imagen') return Promise.resolve(0);
    return new Promise(ok => {
      const el = document.createElement(tipo === 'audio' ? 'audio' : 'video');
      const url = URL.createObjectURL(blob);
      let hecho = false;
      const fin = d => { if (hecho) return; hecho = true; el.removeAttribute('src'); try { el.load(); } catch (e) {} URL.revokeObjectURL(url); ok(isFinite(d) ? d : 0); };
      el.preload = 'metadata'; el.muted = true;
      el.onloadedmetadata = () => { info.w = el.videoWidth || 0; info.h = el.videoHeight || 0; fin(el.duration); };
      el.onerror = () => fin(0);
      setTimeout(() => fin(0), 5000);
      el.src = url;
    });
  }
  // una foto de 12 MP ocupa ~48 MB de memoria al mostrarse: se reduce a lo que la salida necesita
  async function reducirImagen(f) {
    if (!window.createImageBitmap || /gif|svg/.test(f.type)) return f;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, Math.max(1920 / bmp.width, 1080 / bmp.height), 4096 / Math.max(bmp.width, bmp.height));
      if (k >= 0.999) { if (bmp.close) bmp.close(); return f; }
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      const tipo = f.type === 'image/png' ? 'image/png' : 'image/jpeg';
      const b = await new Promise(ok => c.toBlob(ok, tipo, 0.9));
      return b && b.size < f.size ? new File([b], f.name, { type: tipo }) : f;
    } catch (e) { return f; }
  }
  async function agregarArchivos(files, paraCue) {
    let n = 0, ultimo = null;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    for (const f of files) {
      const tipo = tipoDe(f);
      if (!tipo) { aviso(t('no_reconozco', { n: f.name })); continue; }
      const blob = tipo === 'imagen' ? await reducirImagen(f) : f;
      const info = {};
      const m = { id: uid(), nombre: f.name, tipo, blob, tam: blob.size, dur: await duracion(blob, tipo, info), w: info.w || 0, h: info.h || 0 };
      lib.set(m.id, m); enviarMedio(m); n++; ultimo = m;
      if (!dbFalla) { try { await DB.poner(m); } catch (e) { dbFalla = true; aviso(t('sin_espacio')); } }
    }
    const re = reenlazar();
    if (paraCue && ultimo) {
      const c = cuePorId(paraCue);
      if (c && (c.tipo === ultimo.tipo)) { c.medio = ultimo.id; if (!c.nombre || c.nombre === t('nuevo_tipo', { t: nombreTipo(c.tipo) })) c.nombre = sinExt(ultimo.nombre); }
    }
    if (n) aviso(t(n === 1 ? 'agregado1' : 'agregados', { n }) + (re ? t('enlazados', { n: re }) : ''));
    guardar(); renderMedios(); render(); precargarSiguiente();
    if (editId) renderEditor();
  }
  // un show importado o hecho en otro aparato busca sus archivos por nombre
  function reenlazar() {
    let n = 0;
    for (const c of show.cues) {
      if (!c.medio || lib.has(c.medio)) continue;
      const nom = show.nombresMedios && show.nombresMedios[c.medio];
      if (!nom) continue;
      const m = [...lib.values()].find(x => x.nombre === nom && x.tipo === c.tipo);
      if (m) { c.medio = m.id; n++; }
    }
    return n;
  }
  async function quitarMedio(id) {
    const m = lib.get(id); if (!m) return;
    lib.delete(id);
    if (m.url) URL.revokeObjectURL(m.url);
    motor.recibir({ t: 'quitarMedio', id }); if (remota) aSalida({ t: 'quitarMedio', id });
    if (!dbFalla) DB.borrar(id).catch(() => {});
  }
  const mb = b => (b / 1048576).toFixed(b > 104857600 ? 0 : 1) + ' MB';
  const mmss = s => { s = Math.round(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function renderMedios() {
    const ul = $('#listaMedios');
    const usados = new Set(show.cues.map(c => c.medio));
    const lista = [...lib.values()];
    ul.innerHTML = lista.length ? lista.map(m => {
      let vista = '<span class="tipo">' + nombreTipo(m.tipo) + '</span>';
      if (m.tipo === 'imagen') { if (!m.url) m.url = URL.createObjectURL(m.blob); vista = '<img class="mini-img" alt="" src="' + m.url + '">'; }
      return '<li class="medio" data-id="' + m.id + '">' + vista +
        '<span><div class="nom">' + esc(m.nombre) + '</div><div class="det">' + nombreTipo(m.tipo) + (m.dur ? ' · ' + mmss(m.dur) : '') + ' · ' + mb(m.tam || m.blob.size) + (m.w ? ' · ' + m.w + '×' + m.h : '') + (m.w * m.h > 2073600 ? ' · <span style="color:#d23c1e">' + t('pesado') + '</span>' : '') + (usados.has(m.id) ? '' : t('sin_usar')) + '</div></span>' +
        '<span class="acc"><button type="button" data-cue="' + m.id + '">' + t('mas_cue') + '</button><button type="button" data-borrar="' + m.id + '" aria-label="' + t('borrar') + '">×</button></span></li>';
    }).join('') : '<li class="nota">' + t('sin_archivos') + '</li>';
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { $('#espacio').textContent = t('usados', { n: mb(e.usage || 0) }); }).catch(() => {});
  }

  // ---------- editor de cue ----------
  function opciones(lista, val) { return lista.map(([v, t]) => '<option value="' + esc(v) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(t) + '</option>').join(''); }
  function abrirEditor(id) {
    editId = id; renderEditor(); document.body.classList.add('editando');
    const c = cuePorId(id); if (c && c.tipo === 'senal' && !camaras.length) buscarCamaras(false);
  }
  // ---------- cámaras para los cues de señal ----------
  let camaras = [];
  function nombreCamara(id) {
    if (!id) return t('cam_def');
    if (id === 'user') return t('cam_user');
    if (id === 'environment') return t('cam_env');
    const k = camaras.find(x => x.id === id); return k ? k.nombre : t('cam_guardada');
  }
  async function buscarCamaras(pedir) {
    const md = navigator.mediaDevices;
    if (!md || !md.enumerateDevices) { if (pedir) aviso(t('cam_sin')); return; }
    try {
      // los nombres de las cámaras solo aparecen después de dar permiso
      if (pedir) { const st = await md.getUserMedia({ video: true, audio: false }); st.getTracks().forEach(tr => tr.stop()); }
      const lista = (await md.enumerateDevices()).filter(d => d.kind === 'videoinput');
      camaras = lista.filter(d => d.deviceId).map((d, i) => ({ id: d.deviceId, nombre: d.label || t('cam_n', { n: i + 1 }) }));
      if (pedir) aviso(camaras.length ? t(camaras.length === 1 ? 'cam_encontrada1' : 'cam_encontradas', { n: camaras.length }) : t('cam_sin'));
    } catch (e) { if (pedir) aviso(t(e && e.name === 'NotAllowedError' ? 'err_camara_permiso' : 'err_camara', { n: '' })); }
    if (editId) renderEditor();
    renderLista();
  }
  function cerrarEditor() { editId = null; document.body.classList.remove('editando'); }
  function renderEditor() {
    const c = cuePorId(editId);
    if (!c) { cerrarEditor(); return; }
    const i = show.cues.indexOf(c);
    const h = [];
    h.push('<button type="button" class="cerrar" data-ed="cerrar">' + t('ed_listo') + '</button>');
    h.push('<p class="rotulo">// cue ' + esc(numero(c, i)) + ' · ' + nombreTipo(c.tipo) + '</p>');
    h.push('<h2>' + esc(c.nombre || t('sin_nombre')) + '</h2>');
    h.push('<div class="fila2"><label class="campo"><span>' + t('ed_numero') + '</span><input data-k="n" type="text" maxlength="8" placeholder="' + (i + 1) + '" value="' + esc(c.n) + '"></label>' +
      '<label class="campo"><span>' + t('ed_nombre') + '</span><input data-k="nombre" type="text" maxlength="80" value="' + esc(c.nombre) + '"></label></div>');
    if (c.tipo === 'senal') {
      const ops = [['', t('cam_def')], ['user', t('cam_user')], ['environment', t('cam_env')]].concat(camaras.map(k => [k.id, k.nombre]));
      if (c.camara && !ops.some(o => o[0] === c.camara)) ops.push([c.camara, t('cam_guardada')]);
      h.push('<label class="campo"><span>' + t('ed_camara') + '</span><select data-k="camara">' + opciones(ops, c.camara || '') + '</select></label>');
      h.push('<div class="fila-acciones"><button type="button" class="pildora" data-ed="camaras">' + t('b_buscar_cam') + '</button></div>');
    }
    if (c.tipo !== 'fundido' && c.tipo !== 'senal') {
      const de = [...lib.values()].filter(m => m.tipo === c.tipo);
      h.push('<label class="campo"><span>' + t('ed_archivo') + '</span><select data-k="medio">' +
        (lib.has(c.medio) ? '' : '<option value="">' + t('ed_elegir') + '</option>') +
        opciones(de.map(m => [m.id, m.nombre]), c.medio) + '<option value="__nuevo">' + t('ed_agregar_archivo') + '</option></select></label>');
    }
    if (c.tipo === 'video' || c.tipo === 'imagen' || c.tipo === 'senal') {
      h.push('<div class="fila2"><label class="campo"><span>' + t('ed_superficie') + '</span><select data-k="superficie" data-tipo="num">' +
        opciones(show.superficies.map(s => [s.id, t('sup_n', { n: s.id })]), c.superficie) + '</select></label>' +
        '<label class="campo"><span>' + t('ed_encuadre') + '</span><select data-k="ajuste">' +
        opciones([['cubrir', t('aj_cubrir')], ['contener', t('aj_contener')], ['estirar', t('aj_estirar')]], c.ajuste) + '</select></label></div>');
    }
    if (c.tipo !== 'fundido') {
      h.push('<div class="fila2"><label class="campo"><span>' + t('ed_entrada') + '</span><input data-k="fadeIn" data-tipo="num" type="number" min="0" max="60" step="0.5" value="' + (+c.fadeIn || 0) + '"></label>' +
        (c.tipo === 'imagen' ? '<span></span>' : c.tipo === 'senal' ? '<label class="check" style="margin-top:28px"><input data-k="espejo" data-tipo="bool" type="checkbox"' + (c.espejo ? ' checked' : '') + '> ' + t('ed_espejo') + '</label>' : '<label class="check" style="margin-top:28px"><input data-k="loop" data-tipo="bool" type="checkbox"' + (c.loop ? ' checked' : '') + '> ' + t('ed_repetir') + '</label>') + '</div>');
    }
    if (c.tipo === 'senal') h.push('<p class="nota">' + t('cam_nota') + '</p>');
    if (c.tipo === 'video') {
      h.push('<label class="check"><input data-k="sonido" data-tipo="bool" type="checkbox"' + (c.sonido ? ' checked' : '') + '> ' + t('ed_sonido') + '</label>');
      if (!c.loop) h.push('<div class="fila2"><label class="campo"><span>' + t('ed_al_terminar') + '</span><select data-k="alTerminar">' +
        opciones([['mantener', t('ed_mantener')], ['negro', t('ed_negro')]], c.alTerminar) + '</select></label>' +
        (c.alTerminar === 'negro' ? '<label class="campo"><span>' + t('ed_salida') + '</span><input data-k="fadeOut" data-tipo="num" type="number" min="0" max="60" step="0.5" value="' + (+c.fadeOut || 0) + '"></label>' : '<span></span>') + '</div>');
    }
    if (c.tipo === 'audio' || (c.tipo === 'video' && c.sonido)) {
      h.push('<label class="campo"><span>' + t('ed_volumen') + '</span><span class="rango"><input data-k="volumen" data-tipo="num" type="range" min="0" max="1" step="0.05" value="' + (c.volumen == null ? 1 : c.volumen) + '"><b id="volTxt">' + Math.round((c.volumen == null ? 1 : c.volumen) * 100) + '%</b></span></label>');
    }
    if (c.tipo === 'fundido') {
      const objs = [['todo', t('obj_todo')], ['video', t('obj_video')], ['audio', t('obj_audio')]]
        .concat(show.superficies.length > 1 ? show.superficies.map(s => ['sup:' + s.id, t('obj_sup', { n: s.id })]) : [])
        .concat(show.cues.filter(x => x.tipo !== 'fundido').map(x => ['cue:' + x.id, t('obj_cue', { n: numero(x) }) + ' · ' + (x.nombre || '')]));
      h.push('<div class="fila2"><label class="campo"><span>' + t('ed_funde') + '</span><select data-k="objetivo">' + opciones(objs, c.objetivo) + '</select></label>' +
        '<label class="campo"><span>' + t('ed_duracion') + '</span><input data-k="dur" data-tipo="num" type="number" min="0" max="60" step="0.5" value="' + (+c.dur || 0) + '"></label></div>');
      const nv = +c.nivel || 0;
      h.push('<label class="campo"><span>' + t('ed_nivel') + '</span><span class="rango"><input data-k="nivel" data-tipo="num" type="range" min="0" max="100" step="5" value="' + nv + '"><b id="nivTxt">' + nv + '%</b></span></label>');
      h.push('<p class="nota" id="nivNota">' + (nv ? t('nivel_vivo', { n: nv }) : t('nivel_cero')) + '</p>');
    }
    h.push('<label class="campo"><span>' + t('ed_luego') + '</span><select data-k="seguir">' +
      opciones([['no', t('seg_no')], ['con', t('seg_con')], ['fin', t('seg_fin')]], c.seguir) + '</select></label>');
    if (c.seguir !== 'no') h.push('<div class="fila2"><label class="campo"><span>' + t('ed_espera') + '</span><input data-k="espera" data-tipo="num" type="number" min="0" max="600" step="0.5" value="' + (+c.espera || 0) + '"></label><span></span></div>');
    if (c.seguir === 'fin' && c.loop) h.push('<p class="nota">' + t('loop_aviso') + '</p>');
    h.push('<div class="pie"><button type="button" class="pildora negra" data-ed="probar">' + t('ed_probar') + '</button>' +
      '<button type="button" class="pildora" data-ed="subir">↑</button><button type="button" class="pildora" data-ed="bajar">↓</button>' +
      '<button type="button" class="pildora" data-ed="duplicar">' + t('ed_duplicar') + '</button><button type="button" class="pildora" data-ed="borrar">' + t('borrar') + '</button></div>');
    $('#hoja').innerHTML = h.join('');
  }
  function cambioEditor(e) {
    const el = e.target, k = el.dataset && el.dataset.k;
    const c = cuePorId(editId);
    if (!k || !c) return;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.tipo === 'num') v = el.value === '' ? 0 : +el.value;
    if (k === 'medio' && v === '__nuevo') { cueParaArchivo = c.id; $('#archivos').accept = c.tipo === 'imagen' ? 'image/*' : c.tipo + '/*'; $('#archivos').click(); renderEditor(); return; }
    if (k === 'medio') { const viejo = lib.get(c.medio), nuevo = lib.get(v); if (nuevo && (!c.nombre || (viejo && c.nombre === sinExt(viejo.nombre)))) c.nombre = sinExt(nuevo.nombre); }
    c[k] = v;
    if (k === 'volumen') { const vt = $('#volTxt'); if (vt) vt.textContent = Math.round(v * 100) + '%'; }
    if (k === 'nivel') { const nt = $('#nivTxt'), n = $('#nivNota'); if (nt) nt.textContent = v + '%'; if (n) n.textContent = v ? t('nivel_vivo', { n: v }) : t('nivel_cero'); }
    guardar(); renderLista(); renderSig(); actualizarProgreso();
    if (show.cues.indexOf(c) === siguiente && (k === 'medio' || k === 'loop' || k === 'sonido' || k === 'camara')) precargarSiguiente();
    if (e.type === 'change' && ['medio', 'loop', 'sonido', 'alTerminar', 'seguir', 'nombre', 'camara'].includes(k)) renderEditor();
  }
  function accionEditor(a) {
    const c = cuePorId(editId); if (!c) return;
    const i = show.cues.indexOf(c);
    if (a === 'camaras') { buscarCamaras(true); return; }
    if (a === 'cerrar') cerrarEditor();
    else if (a === 'probar') { despertar(); if (pausado) alternarPausa(); disparar(c); }
    else if (a === 'duplicar') { const d = Object.assign(paraMotor(c), { id: uid(), n: '' }); show.cues.splice(i + 1, 0, d); if (siguiente > i) siguiente++; editId = d.id; }
    else if (a === 'borrar') {
      show.cues.splice(i, 1);
      for (const x of show.cues) if (x.objetivo === 'cue:' + c.id) x.objetivo = 'todo';
      if (siguiente > i) siguiente--;
      siguiente = Math.min(siguiente, show.cues.length);
      cerrarEditor();
    }
    else if (a === 'subir' && i > 0) { show.cues.splice(i, 1); show.cues.splice(i - 1, 0, c); if (siguiente === i) siguiente--; else if (siguiente === i - 1) siguiente++; }
    else if (a === 'bajar' && i < show.cues.length - 1) { show.cues.splice(i, 1); show.cues.splice(i + 1, 0, c); if (siguiente === i) siguiente++; else if (siguiente === i + 1) siguiente--; }
    guardar(); render(); precargarSiguiente();
    if (editId) renderEditor();
  }

  // ---------- mapeo ----------
  function supActual() { return show.superficies.find(s => s.id === supSel) || show.superficies[0]; }
  function renderMapeo() {
    $('#pNombre').value = show.patron.nombre || '';
    $('#pModo').value = show.patron.modo || 'salida';
    if (!show.superficies.some(s => s.id === supSel)) supSel = show.superficies[0].id;
    $('#supChips').innerHTML = show.superficies.map(s => '<button type="button" data-sup="' + s.id + '"' + (s.id === supSel ? ' class="on"' : '') + '>' + t('obj_sup', { n: s.id }) + '</button>').join('');
    $$('#esqBotones button').forEach(b => b.classList.toggle('on', +b.dataset.esq === esqSel));
    const s = supActual(), e = s.esquinas[esqSel];
    $('#mapeoInfo').textContent = t('mapeo_info', { e: esqSel + 1, x: Math.round(e[0] * show.resolucion[0]), y: Math.round(e[1] * show.resolucion[1]), r: show.resolucion.join(' × ') });
    $('#bSupNueva').disabled = show.superficies.length >= 4;
    $('#bSupBorrar').disabled = show.superficies.length <= 1;
    dibujarMapa();
  }
  function dibujarMapa() {
    const svg = $('#mapa');
    if (pestana !== 'mapeo' || funcion) { svg.innerHTML = ''; return; }
    const o = desfase(), { s, W, H } = caja, tx = caja.tx + o.x, ty = caja.ty + o.y;
    const P = q => [tx + q[0] * W * s, ty + q[1] * H * s];
    let h = '<rect x="' + tx + '" y="' + ty + '" width="' + (W * s) + '" height="' + (H * s) + '" fill="none" stroke="#444" stroke-dasharray="4 4"/>';
    for (const sup of show.superficies) {
      const p = sup.esquinas.map(P), sel = sup.id === supSel, col = sel ? '#b4f000' : '#ffffff';
      h += '<polygon points="' + p.map(q => q.join(',')).join(' ') + '" fill="' + (sel ? 'rgba(180,240,0,.08)' : 'none') + '" stroke="' + col + '" stroke-width="' + (sel ? 2 : 1) + '"/>';
      const cx = p.reduce((a, q) => a + q[0], 0) / 4, cy = p.reduce((a, q) => a + q[1], 0) / 4;
      h += '<text x="' + cx + '" y="' + (cy + 8) + '" text-anchor="middle" font-family="Courier New,monospace" font-weight="700" font-size="22" fill="' + col + '">' + sup.id + '</text>';
      if (sel) p.forEach((q, i) => {
        h += '<circle class="asa" data-i="' + i + '" cx="' + q[0] + '" cy="' + q[1] + '" r="16" fill="rgba(0,0,0,.001)"/>' +
          '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="' + (i === esqSel ? 9 : 7) + '" fill="' + (i === esqSel ? '#b4f000' : '#fff') + '" stroke="#000" stroke-width="1.5" pointer-events="none"/>' +
          '<text x="' + q[0] + '" y="' + (q[1] - 13) + '" text-anchor="middle" font-family="Courier New,monospace" font-weight="700" font-size="12" fill="#fff" pointer-events="none">' + (i + 1) + '</text>';
      });
    }
    svg.innerHTML = h;
  }
  // la vista deja un margen en mapeo para que las esquinas se puedan tomar
  function desfase() { const a = $('#vista').getBoundingClientRect(), b = $('#motorRaiz').getBoundingClientRect(); return { x: b.left - a.left, y: b.top - a.top }; }
  let arrastre = null, cfgPend = false;
  function configPronto() { if (cfgPend) return; cfgPend = true; requestAnimationFrame(() => { cfgPend = false; enviarConfig(); dibujarMapa(); }); }
  $('#mapa').addEventListener('pointerdown', e => {
    const a = e.target.closest && e.target.closest('.asa');
    if (!a) return;
    e.preventDefault();
    esqSel = +a.dataset.i;
    arrastre = { id: e.pointerId };
    try { $('#mapa').setPointerCapture(e.pointerId); } catch (err) {}
    renderMapeo();
  });
  $('#mapa').addEventListener('pointermove', e => {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const r = $('#vista').getBoundingClientRect(), o = desfase(), { s, W, H } = caja, tx = caja.tx + o.x, ty = caja.ty + o.y;
    const x = ((e.clientX - r.left) - tx) / (W * s), y = ((e.clientY - r.top) - ty) / (H * s);
    supActual().esquinas[esqSel] = [Math.max(-0.5, Math.min(1.5, x)), Math.max(-0.5, Math.min(1.5, y))];
    configPronto();
  });
  const soltar = e => { if (!arrastre) return; arrastre = null; guardar(); renderMapeo(); };
  $('#mapa').addEventListener('pointerup', soltar);
  $('#mapa').addEventListener('pointercancel', soltar);
  // la capa del mapa solo recibe toques en las asas
  $('#mapa').style.pointerEvents = 'none';

  // ---------- modo función (teléfono al proyector) ----------
  let toques = new Map(), largoT = 0, consumido = false, ayudaT = 0;
  function entrarFuncion() {
    despertar();
    funcion = true;
    document.body.classList.add('funcion');
    const el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    else if (el.webkitRequestFullscreen) { try { el.webkitRequestFullscreen(); } catch (e) {} }
    if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
    const ay = $('#ayudaFuncion');
    ay.textContent = t(patronOn ? 'ayuda_patron' : 'ayuda_go');
    if (pref.ayuda || patronOn) { ay.style.opacity = '1'; ay.classList.add('ver'); clearTimeout(ayudaT); ayudaT = setTimeout(() => { ay.style.opacity = '0'; setTimeout(() => ay.classList.remove('ver'), 800); }, 3000); }
    enviarConfig(); dibujarMapa();
  }
  function salirFuncion() {
    funcion = false;
    document.body.classList.remove('funcion');
    $('#ayudaFuncion').classList.remove('ver');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    if (screen.orientation && screen.orientation.unlock) { try { screen.orientation.unlock(); } catch (e) {} }
    enviarConfig(); dibujarMapa(); seguirVisible();
  }
  const gestos = $('#gestos');
  gestos.addEventListener('pointerdown', e => {
    e.preventDefault();
    toques.set(e.pointerId, 1);
    clearTimeout(largoT);
    if (toques.size >= 2) { if (!consumido) { consumido = true; detenerTodo(); } return; }
    consumido = false;
    largoT = setTimeout(() => { consumido = true; salirFuncion(); }, 800);
  });
  const finToque = (e, cancelar) => {
    if (!toques.has(e.pointerId)) return;
    toques.delete(e.pointerId);
    clearTimeout(largoT);
    if (toques.size === 0) { if (!consumido && !cancelar) go(); consumido = false; }
  };
  gestos.addEventListener('pointerup', e => finToque(e, false));
  gestos.addEventListener('pointercancel', e => finToque(e, true));
  gestos.addEventListener('contextmenu', e => e.preventDefault());

  // ---------- ajustes ----------
  function aplicarPref() {
    document.body.classList.toggle('sala', !!pref.sala);
    document.documentElement.style.background = pref.sala ? '#0a0a0a' : '#ffffff';
    const mt = document.querySelector('meta[name="theme-color"]'); if (mt) mt.content = pref.sala ? '#0a0a0a' : '#ffffff';
    const b = $('#bTema'); if (b) b.textContent = t(pref.sala ? 'tema_claro' : 'tema_oscuro');
    const c = $('#aSala'); if (c) c.checked = !!pref.sala;
  }
  function renderAjustes() {
    $('#aNombre').value = show.nombre || '';
    $('#aRes').value = show.resolucion.join('x');
    $('#aAlto').value = show.alto == null ? 1 : show.alto;
    $('#aSala').checked = !!pref.sala;
    $('#aAyuda').checked = !!pref.ayuda;
    $('#version').textContent = VERSION;
    $('#aIdioma').value = I.idioma();
  }
  function exportar() {
    for (const c of show.cues) { const m = lib.get(c.medio); if (m) show.nombresMedios[c.medio] = m.nombre; }
    const datos = Object.assign({}, show, { app: 'aQLite ' + VERSION, exportado: new Date().toISOString() });
    const blob = new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (show.nombre || 'show').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.aqlite.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    aviso(t('exportado'));
  }
  // ---------- proyecto empaquetado (.aqlite): el show y todos sus medios en un solo archivo ----------
  // Formato: «AQLITE01» + largo del encabezado (4 bytes) + encabezado JSON + los archivos tal cual, uno tras otro.
  // Sin base64 ni compresión: guardar es casi instantáneo aunque pese gigas, y al abrir solo se lee el encabezado.
  const MAGIA = 'AQLITE01';
  const nombreArchivo = () => (show.nombre || 'show').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'show';
  async function guardarProyecto() {
    const usados = new Set(show.cues.map(c => c.medio));
    const meds = [...lib.values()].filter(m => usados.has(m.id));
    for (const m of meds) show.nombresMedios[m.id] = m.nombre;
    let pos = 0;
    const indice = meds.map(m => { const r = { id: m.id, nombre: m.nombre, tipo: m.tipo, mime: m.blob.type || '', tam: m.blob.size, dur: m.dur || 0, w: m.w || 0, h: m.h || 0, inicio: pos, largo: m.blob.size }; pos += m.blob.size; return r; });
    const enc = new TextEncoder().encode(JSON.stringify({ formato: 'aqlite-proyecto/1', app: 'aQLite ' + VERSION, guardado: new Date().toISOString(), show, medios: indice }));
    const largo = new Uint8Array(4); new DataView(largo.buffer).setUint32(0, enc.length, true);
    const blob = new Blob([MAGIA, largo, enc].concat(meds.map(m => m.blob)), { type: 'application/x-aqlite' });
    const nombre = nombreArchivo() + '.aqlite';
    const resumen = t('proyecto_guardado', { n: meds.length, mb: mb(blob.size) });
    try {
      if ('showSaveFilePicker' in window) {
        const h = await window.showSaveFilePicker({ suggestedName: nombre, types: [{ description: 'aQLite', accept: { 'application/x-aqlite': ['.aqlite'] } }] });
        const w = await h.createWritable(); await w.write(blob); await w.close();
        aviso(resumen); return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    aviso(resumen);
  }
  async function esPaquete(f) {
    try { return (await f.slice(0, 8).text()) === MAGIA; } catch (e) { return false; }
  }
  async function abrirProyecto(f) {
    try {
      const cab = new DataView(await f.slice(8, 12).arrayBuffer()).getUint32(0, true);
      const d = JSON.parse(await f.slice(12, 12 + cab).text());
      if (!d || d.formato !== 'aqlite-proyecto/1' || !d.show || !Array.isArray(d.show.cues)) throw new Error('formato');
      if (show.cues.length && !confirm(t('conf_abrir'))) return;
      enviar({ t: 'panico', seg: 0 }); cancelarTimers(); corriendo.clear();
      const base = 12 + cab, mapa = {};
      let n = 0;
      for (const m of d.medios || []) {
        aviso(t('abriendo', { n: ++n, de: d.medios.length }));
        // si el mismo archivo ya está en este aparato, se reusa
        const ya = [...lib.values()].find(x => x.nombre === m.nombre && x.tipo === m.tipo && (x.tam || x.blob.size) === m.tam);
        if (ya) { mapa[m.id] = ya.id; continue; }
        const id = lib.has(m.id) ? uid() : m.id;
        const blob = new File([f.slice(base + m.inicio, base + m.inicio + m.largo, m.mime)], m.nombre, { type: m.mime });
        const med = { id, nombre: m.nombre, tipo: m.tipo, blob, tam: m.tam, dur: m.dur || 0, w: m.w || 0, h: m.h || 0 };
        lib.set(id, med); enviarMedio(med); mapa[m.id] = id;
        if (!dbFalla) { try { await DB.poner(med); } catch (e) { dbFalla = true; aviso(t('sin_espacio')); } }
      }
      const n0 = showNuevo();
      show = Object.assign(n0, d.show);
      if (!Array.isArray(show.superficies) || !show.superficies.length) show.superficies = n0.superficies;
      show.patron = show.patron || n0.patron;
      show.nombresMedios = {};
      for (const c of show.cues) if (c.medio && mapa[c.medio]) c.medio = mapa[c.medio];
      for (const c of show.cues) { const m = lib.get(c.medio); if (m) show.nombresMedios[c.medio] = m.nombre; }
      siguiente = 0; supSel = show.superficies[0].id;
      guardar(); todo();
      aviso(t('proyecto_abierto', { n: (d.medios || []).length }));
    } catch (e) { aviso(t('no_es_show')); }
  }
  async function abrirArchivo(f) {
    if (await esPaquete(f)) abrirProyecto(f); else importar(f);
  }

  async function importar(f) {
    try {
      const s = JSON.parse(await f.text());
      if (!s || s.formato !== 'aqlite/1' || !Array.isArray(s.cues)) throw new Error('formato');
      const n = showNuevo();
      show = Object.assign(n, s);
      if (!Array.isArray(show.superficies) || !show.superficies.length) show.superficies = n.superficies;
      show.nombresMedios = show.nombresMedios || {};
      show.patron = show.patron || { nombre: '', modo: 'salida' };
      reenlazar();
      const faltan = show.cues.filter(c => c.tipo !== 'fundido' && !lib.has(c.medio)).length;
      siguiente = 0; supSel = show.superficies[0].id;
      guardar(); todo();
      aviso(faltan ? t('importado_faltan', { n: faltan }) : t('importado'));
    } catch (e) { aviso(t('no_es_show')); }
  }
  function todo() { enviarConfig(); render(); renderMedios(); renderMapeo(); renderAjustes(); precargarSiguiente(); }

  // ---------- ejemplo: medios generados aquí mismo ----------
  function lienzo(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  const aBlob = (c, tipo) => new Promise(ok => c.toBlob(ok, tipo || 'image/png'));
  function imagenTexto(fondo, tinta, titulo, sub) {
    const c = lienzo(1280, 720), g = c.getContext('2d');
    g.fillStyle = fondo; g.fillRect(0, 0, 1280, 720);
    g.fillStyle = tinta; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 96px "Courier New", Courier, monospace';
    const letras = titulo.split('').join(String.fromCharCode(8202));
    g.fillText(letras, 640, 330);
    g.font = '400 30px "Hanken Grotesk", Arial, sans-serif';
    g.fillText(sub, 640, 430);
    g.font = 'bold 20px "Courier New", monospace'; g.textAlign = 'left';
    g.fillText('// aQLite · Espacio Resonancias', 48, 668);
    return aBlob(c);
  }
  function cartaMapeo() {
    const c = lienzo(1280, 720), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 1280, 720);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1;
    for (let x = 0; x <= 1280; x += 80) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, 720); g.stroke(); }
    for (let y = 0; y <= 720; y += 80) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(1280, y + .5); g.stroke(); }
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(2, 2, 1276, 716);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(1280, 720); g.moveTo(1280, 0); g.lineTo(0, 720); g.lineWidth = 1.5; g.stroke();
    g.beginPath(); g.arc(640, 360, 300, 0, Math.PI * 2); g.lineWidth = 3; g.stroke();
    g.beginPath(); g.arc(640, 360, 150, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#b4f000'; g.font = 'bold 56px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    [[60, 60], [1220, 60], [1220, 660], [60, 660]].forEach((p, i) => g.fillText(String(i + 1), p[0], p[1]));
    g.font = 'bold 28px "Courier New", monospace'; g.fillText(t('ej_carta_txt'), 640, 360);
    return aBlob(c);
  }
  function pulso() { // 16 s que se repiten sin costura
    const sr = 22050, seg = 16, n = sr * seg, b = new ArrayBuffer(44 + n * 4), d = new DataView(b);
    const s = (o, t) => { for (let i = 0; i < t.length; i++) d.setUint8(o + i, t.charCodeAt(i)); };
    s(0, 'RIFF'); d.setUint32(4, 36 + n * 4, true); s(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true);
    d.setUint32(24, sr, true); d.setUint32(28, sr * 4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); s(36, 'data'); d.setUint32(40, n * 4, true);
    const T = 2 * Math.PI;
    for (let i = 0; i < n; i++) {
      const t = i / sr, lfo = 0.55 + 0.45 * Math.sin(T * 0.125 * t), lfo2 = 0.5 + 0.5 * Math.sin(T * 0.25 * t + 1);
      const L = (Math.sin(T * 110 * t) * 0.5 + Math.sin(T * 165 * t) * 0.3 * lfo2 + Math.sin(T * 220 * t) * 0.15) * lfo;
      const R = (Math.sin(T * 110.5 * t) * 0.5 + Math.sin(T * 165.5 * t) * 0.3 * (1 - lfo2) + Math.sin(T * 220 * t) * 0.15) * lfo;
      d.setInt16(44 + i * 4, Math.round(L * 0.45 * 32767), true);
      d.setInt16(46 + i * 4, Math.round(R * 0.45 * 32767), true);
    }
    return new Blob([b], { type: 'audio/wav' });
  }
  function videoEjemplo(seg) {
    return new Promise(ok => {
      if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return ok(null);
      const tipos = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
      const tipo = tipos.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } });
      if (!tipo) return ok(null);
      const c = lienzo(1280, 720), g = c.getContext('2d');
      let rec, partes = [], t0 = performance.now(), vivo = true;
      try { rec = new MediaRecorder(c.captureStream(30), { mimeType: tipo, videoBitsPerSecond: 2500000 }); } catch (e) { return ok(null); }
      rec.ondataavailable = e => { if (e.data && e.data.size) partes.push(e.data); };
      rec.onstop = () => { vivo = false; ok(partes.length ? new Blob(partes, { type: tipo.split(';')[0] }) : null); };
      const cuadro = () => {
        if (!vivo) return;
        const tt = (performance.now() - t0) / 1000;
        g.fillStyle = '#000'; g.fillRect(0, 0, 1280, 720);
        for (let i = 0; i < 24; i++) {
          const x = (i * 53.3 + tt * 120 * (1 + (i % 3) * 0.4)) % 1400 - 60;
          g.fillStyle = i % 4 === 0 ? '#b4f000' : 'rgba(255,255,255,' + (0.15 + (i % 5) * 0.08) + ')';
          g.fillRect(x, 0, 6 + (i % 4) * 10, 720);
        }
        const r = 140 + 60 * Math.sin(tt * 2);
        g.strokeStyle = '#b4f000'; g.lineWidth = 6; g.beginPath(); g.arc(640, 360, r, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#fff'; g.font = 'bold 64px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(t('ej_senal_txt'), 640, 360);
        requestAnimationFrame(cuadro);
      };
      cuadro();
      rec.start(500);
      setTimeout(() => { try { rec.stop(); } catch (e) { ok(null); } }, seg * 1000);
      setTimeout(() => { if (vivo) { vivo = false; ok(null); } }, seg * 1000 + 6000);
    });
  }
  async function cargarEjemplo() {
    if (show.cues.length && !confirm(t('conf_ejemplo'))) return;
    aviso(t('preparando'));
    const piezas = [
      ['carta-de-mapeo.png', 'imagen', await cartaMapeo()],
      ['resonancias.png', 'imagen', await imagenTexto('#b4f000', '#000', 'RESONANCIAS', t('ej_sub1'))],
      ['aqlite.png', 'imagen', await imagenTexto('#ffffff', '#000', 'AQLITE', t('ej_sub2'))],
      ['pulso.wav', 'audio', pulso()]
    ];
    const ids = {};
    const archivos = piezas.map(([n, t, b]) => { const f = new File([b], n, { type: b.type }); f._tipo = t; return f; });
    const antes = new Set(lib.keys());
    await agregarArchivos(archivos);
    for (const m of lib.values()) if (!antes.has(m.id)) ids[m.nombre] = m.id;
    const mk = (tipo, medio, extra) => Object.assign(nuevoCue(tipo, ids[medio]), extra || {});
    show = showNuevo();
    show.nombre = t('ej_show');
    show.cues = [
      mk('imagen', 'carta-de-mapeo.png', { nombre: t('ej_carta'), fadeIn: 0 }),
      mk('audio', 'pulso.wav', { nombre: t('ej_pulso'), loop: true, fadeIn: 3, volumen: 0.6 }),
      mk('imagen', 'resonancias.png', { nombre: 'Resonancias', fadeIn: 2 }),
      mk('fundir-audio', null, { nombre: t('ej_bajar'), dur: 3, nivel: 30 }),
      mk('imagen', 'aqlite.png', { nombre: 'aQLite', fadeIn: 2, seguir: 'fin', espera: 4 }),
      mk('fundir-audio', null, { dur: 5, seguir: 'con', espera: 2 }),
      mk('fundir-video', null, { dur: 3 })
    ];
    siguiente = 0; supSel = 1;
    guardar(); todo();
    aviso(t('grabando'));
    const v = await videoEjemplo(6);
    if (v) {
      const ext = v.type.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
      const f = new File([v], 'media.' + ext, { type: v.type });
      const antes2 = new Set(lib.keys());
      await agregarArchivos([f]);
      const id = [...lib.keys()].find(k => !antes2.has(k));
      if (id && show.nombre === t('ej_show')) {
        const i = show.cues.findIndex(c => c.nombre === t('ej_bajar'));
        show.cues.splice(i < 0 ? show.cues.length : i, 0, Object.assign(nuevoCue('video', id), { nombre: t('ej_senal'), loop: true, fadeIn: 1.5, sonido: false }));
        if (siguiente > i && i >= 0) siguiente++;
        guardar(); render(); precargarSiguiente();
      }
      aviso(t('ejemplo_listo'));
    } else aviso(t('ejemplo_listo'));
  }

  // ---------- avisos ----------
  let avisoT = 0;
  function aviso(t) {
    const el = $('#aviso');
    el.textContent = t; el.classList.add('ver');
    clearTimeout(avisoT); avisoT = setTimeout(() => el.classList.remove('ver'), 3200);
  }

  // ---------- eventos ----------
  $('#bGo').addEventListener('click', go);
  $('#bAlto').addEventListener('click', detenerTodo);
  $('#bPausa').addEventListener('click', () => { despertar(); alternarPausa(); });
  $('#bFuncion').addEventListener('click', entrarFuncion);
  $('#bPatron').addEventListener('click', () => { despertar(); alternarPatron(); });
  $('#bPatron2').addEventListener('click', () => { despertar(); alternarPatron(); });
  $('#pNombre').addEventListener('input', e => { show.patron.nombre = e.target.value; guardar(); if (patronOn) enviarPatron(); });
  $('#pModo').addEventListener('change', e => { show.patron.modo = e.target.value; guardar(); if (patronOn) enviarPatron(); });
  $('#bSalida').addEventListener('click', abrirSalida);
  function cambiarIdioma(l) {
    pref.idioma = I.idioma(l); guardarPref();
    I.aplicar(); aplicarPref(); todo(); renderInstalar();
    if (editId) renderEditor();
    if (patronOn) enviarPatron();
    if (remota) aSalida({ t: 'idioma', lang: pref.idioma });
    aviso(t('idioma_cambiado'));
  }
  $('#bIdioma').addEventListener('click', () => cambiarIdioma(I.idioma() === 'es' ? 'en' : 'es'));
  $('#aIdioma').addEventListener('change', e => cambiarIdioma(e.target.value));
  $('#bTema').addEventListener('click', () => { pref.sala = !pref.sala; guardarPref(); aplicarPref(); });

  $$('.pestanas button').forEach(b => b.addEventListener('click', () => {
    pestana = b.dataset.p;
    document.body.classList.toggle('mapeando', pestana === 'mapeo');
    $$('.pestanas button').forEach(x => x.classList.toggle('on', x === b));
    $$('.pagina').forEach(p => p.classList.toggle('on', p.id === 'p-' + pestana));
    if (pestana === 'medios') renderMedios();
    if (pestana === 'mapeo') renderMapeo();
    enviarConfig(); dibujarMapa();
  }));

  $('#listaCues').addEventListener('click', e => {
    const li = e.target.closest('.cue'); if (!li) return;
    if (e.target.closest('.ed')) { abrirEditor(li.dataset.id); return; }
    elegir(+li.dataset.i);
  });
  $('#listaCues').addEventListener('dblclick', e => { const li = e.target.closest('.cue'); if (li) abrirEditor(li.dataset.id); });
  $$('[data-nuevo]').forEach(b => b.addEventListener('click', () => {
    const tipo = b.dataset.nuevo;
    if (['video', 'imagen', 'audio'].includes(tipo) && ![...lib.values()].some(m => m.tipo === tipo)) {
      const c = agregarCue(tipo, null, false);
      cueParaArchivo = c.id;
      $('#archivos').accept = tipo === 'imagen' ? 'image/*' : tipo + '/*';
      $('#archivos').click();
      abrirEditor(c.id);
      return;
    }
    agregarCue(tipo, null, true);
  }));
  $$('[data-accion="ejemplo"]').forEach(b => b.addEventListener('click', () => { despertar(); cargarEjemplo(); }));

  $('#bAgregarMedios').addEventListener('click', () => { cueParaArchivo = null; $('#archivos').accept = 'video/*,audio/*,image/*'; $('#archivos').click(); });
  $('#archivos').addEventListener('change', e => {
    const fs = Array.from(e.target.files || []); e.target.value = '';
    const para = cueParaArchivo; cueParaArchivo = null;
    if (fs.length) agregarArchivos(fs, para);
  });
  $('#listaMedios').addEventListener('click', async e => {
    const bc = e.target.closest('[data-cue]'), bb = e.target.closest('[data-borrar]');
    if (bc) { const m = lib.get(bc.dataset.cue); if (m) { agregarCue(m.tipo, m.id, false); aviso(t('cue_agregado')); } }
    if (bb) {
      const id = bb.dataset.borrar, usado = show.cues.some(c => c.medio === id);
      if (usado && !confirm(t('conf_borrar_medio'))) return;
      await quitarMedio(id); guardar(); renderMedios(); render();
    }
  });

  $('#supChips').addEventListener('click', e => { const b = e.target.closest('[data-sup]'); if (!b) return; supSel = +b.dataset.sup; renderMapeo(); enviarConfig(); });
  $$('#esqBotones button').forEach(b => b.addEventListener('click', () => { esqSel = +b.dataset.esq; renderMapeo(); }));
  $$('[data-mover]').forEach(b => b.addEventListener('click', () => {
    const [dx, dy] = b.dataset.mover.split(',').map(Number), paso = $('#pasoGrande').checked ? 10 : 1;
    const e = supActual().esquinas[esqSel];
    e[0] += dx * paso / show.resolucion[0]; e[1] += dy * paso / show.resolucion[1];
    enviarConfig(); guardar(); renderMapeo();
  }));
  $('#bSupNueva').addEventListener('click', () => {
    if (show.superficies.length >= 4) return;
    const id = Math.max(...show.superficies.map(s => s.id)) + 1;
    show.superficies.push({ id, esquinas: [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]] });
    supSel = id; guardar(); enviarConfig(); renderMapeo(); render();
  });
  $('#bSupReset').addEventListener('click', () => { supActual().esquinas = ESQ_DEF.map(p => p.slice()); guardar(); enviarConfig(); renderMapeo(); });
  $('#bSupBorrar').addEventListener('click', () => {
    if (show.superficies.length <= 1) return;
    if (!confirm(t('conf_borrar_sup', { n: supSel }))) return;
    show.superficies = show.superficies.filter(s => s.id !== supSel);
    const primera = show.superficies[0].id;
    for (const c of show.cues) { if (c.superficie === supSel) c.superficie = primera; if (c.objetivo === 'sup:' + supSel) c.objetivo = 'todo'; }
    supSel = primera; guardar(); enviarConfig(); renderMapeo(); render();
  });

  $('#aNombre').addEventListener('input', e => { show.nombre = e.target.value; guardar(); });
  $('#aRes').addEventListener('change', e => { show.resolucion = e.target.value.split('x').map(Number); guardar(); enviarConfig(); renderMapeo(); });
  $('#aAlto').addEventListener('change', e => { show.alto = Math.max(0, +e.target.value || 0); guardar(); });
  $('#aSala').addEventListener('change', e => { pref.sala = e.target.checked; guardarPref(); aplicarPref(); });
  $('#aAyuda').addEventListener('change', e => { pref.ayuda = e.target.checked; guardarPref(); });
  $('#bExportar').addEventListener('click', exportar);
  $('#bImportar').addEventListener('click', () => $('#archivoShow').click());
  $$('[data-accion="abrir"]').forEach(b => b.addEventListener('click', () => $('#archivoShow').click()));
  $$('[data-accion="guardar"]').forEach(b => b.addEventListener('click', guardarProyecto));
  $('#archivoShow').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) abrirArchivo(f); });
  // la app instalada en computadora puede abrir un .aqlite con doble clic
  let archivosPendientes = [];
  if ('launchQueue' in window) window.launchQueue.setConsumer(async p => {
    for (const h of (p.files || [])) { const f = await h.getFile(); if (listo) abrirArchivo(f); else archivosPendientes.push(f); }
  });
  $('#bNuevo').addEventListener('click', () => {
    if (!confirm(t('conf_nuevo'))) return;
    enviar({ t: 'panico', seg: 0 }); cancelarTimers(); corriendo.clear();
    show = showNuevo(); siguiente = 0; supSel = 1; guardar(); todo();
  });
  $('#bLimpiar').addEventListener('click', async () => {
    const usados = new Set(show.cues.map(c => c.medio));
    const sobran = [...lib.keys()].filter(id => !usados.has(id));
    if (!sobran.length) { aviso(t('sin_sobrantes')); return; }
    if (!confirm(t('conf_limpiar', { n: sobran.length }))) return;
    for (const id of sobran) await quitarMedio(id);
    renderMedios(); aviso(t('borrados', { n: sobran.length }));
  });

  $('#hoja').addEventListener('input', cambioEditor);
  $('#hoja').addEventListener('change', cambioEditor);
  $('#hoja').addEventListener('click', e => { const b = e.target.closest('[data-ed]'); if (b) accionEditor(b.dataset.ed); });
  $('#hojaFondo').addEventListener('click', cerrarEditor);

  document.addEventListener('keydown', e => {
    const t = e.target, escribiendo = t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
    if (e.key === 'Escape') { if (editId) { cerrarEditor(); return; } if (funcion) { salirFuncion(); return; } detenerTodo(); return; }
    // Ctrl/Cmd+S guarda el proyecto con medios; Ctrl/Cmd+O abre uno
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); guardarProyecto(); return; }
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'o' || e.key === 'O')) { e.preventDefault(); $('#archivoShow').click(); return; }
    if (escribiendo || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); go(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); elegir(siguiente + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); elegir(siguiente - 1); }
    else if (e.key === 'p' || e.key === 'P') { despertar(); alternarPausa(); }
  });

  // ---------- instalar como app ----------
  let promptInstalar = null;
  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalada = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  function renderInstalar() {
    const ya = instalada();
    $('#instalada').hidden = !ya;
    $('#bInstalar').hidden = ya || !promptInstalar;
    $('#instalarIOS').hidden = ya || !esIOS;
    $('#instalarTexto').hidden = ya;
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptInstalar = e; renderInstalar(); });
  addEventListener('appinstalled', () => { promptInstalar = null; aviso(t('instalada_ok')); renderInstalar(); });
  $('#bInstalar').addEventListener('click', async () => {
    if (!promptInstalar) return;
    promptInstalar.prompt();
    try { await promptInstalar.userChoice; } catch (e) {}
    promptInstalar = null; renderInstalar();
  });

  addEventListener('beforeunload', e => { if (corriendo.size) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- arranque ----------
  async function iniciar() {
    I.aplicar();
    aplicarPref();
    try {
      await DB.abrir();
      const todos = await DB.todos();
      for (const m of todos || []) { lib.set(m.id, m); motor.recibir({ t: 'medio', id: m.id, tipo: m.tipo, blob: m.blob }); }
    } catch (e) {
      dbFalla = true;
      aviso(t('sin_db'));
    }
    reenlazar();
    try { siguiente = Math.max(0, Math.min(show.cues.length, +sessionStorage.getItem('aqlite.siguiente') || 0)); } catch (e) { siguiente = 0; }
    listo = true;
    todo();
    renderInstalar();
    for (const f of archivosPendientes.splice(0)) abrirArchivo(f);
    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  window.__aqlite = { get show() { return show; }, lib, go, detenerTodo, motor, version: VERSION };
  iniciar();
})();
