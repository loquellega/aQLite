/*
  aQLite · motor de salida
  Vive donde está la imagen: en la vista del teléfono o en la ventana de salida.
  Recibe órdenes (go, fundir, detener, configurar) y avisa del estado.

  Para que no se trabe:
  - No hay bucle de dibujo. Los videos e imágenes son elementos del navegador,
    deformados con una sola transformación CSS por superficie (matrix3d), así que
    el compositor del sistema hace todo el trabajo.
  - Los fundidos son transiciones CSS (imagen) y rampas de WebAudio (sonido).
  - Cada superficie tiene una sola capa visible; un cue nuevo funde sobre el anterior
    y el anterior se apaga de verdad al terminar el fundido.
  - Los elementos de video y audio se reciclan en un pequeño grupo, desbloqueado
    con el primer toque, para que los cues automáticos suenen también en iPhone.

  Parte de la colección Alchemy of Meaning (Alquimia del Significado).
  © 2026 Héctor Cruz Juárez · https://hectorcruz.com.mx
  Software libre bajo licencia GPL-3.0-or-later.
*/
(function (global) {
  'use strict';

  // ---------- homografía: rectángulo → cuatro esquinas ----------
  function adj(m) {
    return [
      m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4],
      m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5],
      m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]
    ];
  }
  function mm(a, b) {
    const c = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      let s = 0; for (let k = 0; k < 3; k++) s += a[3 * i + k] * b[3 * k + j]; c[3 * i + j] = s;
    }
    return c;
  }
  function mv(m, v) {
    return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  }
  function base(p) { // p: [[x,y]×4] en orden sup-izq, sup-der, inf-izq, inf-der
    const m = [p[0][0], p[1][0], p[2][0], p[0][1], p[1][1], p[2][1], 1, 1, 1];
    const v = mv(adj(m), [p[3][0], p[3][1], 1]);
    return mm(m, [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]]);
  }
  // esquinas en orden de dibujo: sup-izq, sup-der, inf-der, inf-izq (en píxeles)
  function matriz(w, h, e) {
    const src = base([[0, 0], [w, 0], [0, h], [w, h]]);
    const dst = base([e[0], e[1], e[3], e[2]]);
    const t = mm(dst, adj(src));
    if (!t[8]) return 'none';
    for (let i = 0; i < 9; i++) t[i] /= t[8];
    const r = [t[0], t[3], 0, t[6], t[1], t[4], 0, t[7], 0, 0, 1, 0, t[2], t[5], 0, t[8]];
    if (r.some(n => !isFinite(n))) return 'none';
    return 'matrix3d(' + r.map(n => +n.toFixed(9)).join(',') + ')';
  }

  const AJUSTE = { cubrir: 'cover', contener: 'contain', estirar: 'fill' };
  const VISUAL = { video: 1, imagen: 1, senal: 1 }; // lo que se dibuja en una superficie
  const ESQ_DEF = [[0, 0], [1, 0], [1, 1], [0, 1]];

  // un WAV de silencio, muy corto, para desbloquear los elementos con el primer toque
  function silencio() {
    const n = 441, b = new ArrayBuffer(44 + n * 2), d = new DataView(b);
    const s = (o, t) => { for (let i = 0; i < t.length; i++) d.setUint8(o + i, t.charCodeAt(i)); };
    s(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); d.setUint32(16, 16, true);
    d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 44100, true); d.setUint32(28, 88200, true);
    d.setUint16(32, 2, true); d.setUint16(34, 16, true); s(36, 'data'); d.setUint32(40, n * 2, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }

  const escX = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // patrón de prueba: rejilla, círculos, diagonales, esquinas numeradas, barras de color y grises
  function patronSVG(W, H, nombre, num, rotulo, rotSup) {
    const u = H / 100, f = 'font-family="Courier New,Courier,monospace" font-weight="700"';
    let h = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">';
    h += '<rect width="' + W + '" height="' + H + '" fill="#000"/>';
    const cols = 16, filas = 9;
    for (let i = 1; i < cols; i++) { const x = W * i / cols; h += '<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + H + '" stroke="' + (i % 4 ? '#4a4a4a' : '#9a9a9a') + '" stroke-width="' + (i % 4 ? 1 : 2) + '"/>'; }
    for (let j = 1; j < filas; j++) { const y = H * j / filas; h += '<line x1="0" y1="' + y + '" x2="' + W + '" y2="' + y + '" stroke="#4a4a4a" stroke-width="1"/>'; }
    h += '<line x1="0" y1="0" x2="' + W + '" y2="' + H + '" stroke="#fff" stroke-width="1.5" opacity=".6"/><line x1="' + W + '" y1="0" x2="0" y2="' + H + '" stroke="#fff" stroke-width="1.5" opacity=".6"/>';
    h += '<circle cx="' + W / 2 + '" cy="' + H / 2 + '" r="' + 45 * u + '" fill="none" stroke="#fff" stroke-width="3"/>';
    h += '<circle cx="' + W / 2 + '" cy="' + H / 2 + '" r="' + 22 * u + '" fill="none" stroke="#fff" stroke-width="2"/>';
    h += '<line x1="' + (W / 2 - 6 * u) + '" y1="' + H / 2 + '" x2="' + (W / 2 + 6 * u) + '" y2="' + H / 2 + '" stroke="#b4f000" stroke-width="3"/><line x1="' + W / 2 + '" y1="' + (H / 2 - 6 * u) + '" x2="' + W / 2 + '" y2="' + (H / 2 + 6 * u) + '" stroke="#b4f000" stroke-width="3"/>';
    h += '<rect x="2" y="2" width="' + (W - 4) + '" height="' + (H - 4) + '" fill="none" stroke="#fff" stroke-width="4"/>';
    const L = 8 * u, esq = [[0, 0, 1, 1], [W, 0, -1, 1], [W, H, -1, -1], [0, H, 1, -1]];
    esq.forEach((e, i) => {
      h += '<path d="M' + (e[0] + e[2] * L) + ' ' + (e[1] + e[3] * 3) + ' L' + (e[0] + e[2] * 3) + ' ' + (e[1] + e[3] * 3) + ' L' + (e[0] + e[2] * 3) + ' ' + (e[1] + e[3] * L) + '" fill="none" stroke="#b4f000" stroke-width="6"/>';
      h += '<text x="' + (e[0] + e[2] * 12 * u) + '" y="' + (e[1] + e[3] * 12 * u + 2.5 * u) + '" ' + f + ' font-size="' + 7 * u + '" text-anchor="middle" fill="#b4f000">' + (i + 1) + '</text>';
    });
    if (num) h += '<text x="' + W / 2 + '" y="' + (H / 2 + 12 * u) + '" ' + f + ' font-size="' + 30 * u + '" text-anchor="middle" fill="#fff" opacity=".18">' + num + '</text>';
    const titulo = (nombre || '').trim() || rotulo || 'PATRÓN DE PRUEBA';
    h += '<rect x="' + (W * 0.2) + '" y="' + 14 * u + '" width="' + (W * 0.6) + '" height="' + 17 * u + '" fill="#000"/>';
    h += '<text x="' + W / 2 + '" y="' + 23.5 * u + '" ' + f + ' font-size="' + 7 * u + '" text-anchor="middle" fill="#fff" textLength="' + Math.min(W * 0.56, titulo.length * 4.6 * u) + '" lengthAdjust="spacingAndGlyphs">' + escX(titulo.toUpperCase()) + '</text>';
    h += '<text x="' + W / 2 + '" y="' + 29 * u + '" ' + f + ' font-size="' + 3 * u + '" text-anchor="middle" fill="#9a9a9a" letter-spacing="2">' + W + ' × ' + H + (num ? ' · ' + (rotSup || 'SUPERFICIE') + ' ' + num : '') + ' · aQLite</text>';
    const col = ['#ffffff', '#ffff00', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#0000ff'];
    const bw = W * 0.5 / col.length, bx = W * 0.25, by = H - 22 * u;
    h += '<rect x="' + (bx - 4) + '" y="' + (by - 4) + '" width="' + (W * 0.5 + 8) + '" height="' + (14 * u + 8) + '" fill="#000"/>';
    col.forEach((c, i) => { h += '<rect x="' + (bx + i * bw) + '" y="' + by + '" width="' + (bw + 0.5) + '" height="' + 8 * u + '" fill="' + c + '"/>'; });
    const g = 11, gw = W * 0.5 / g;
    for (let i = 0; i < g; i++) { const v = Math.round(255 * i / (g - 1)); h += '<rect x="' + (bx + i * gw) + '" y="' + (by + 8 * u) + '" width="' + (gw + 0.5) + '" height="' + 6 * u + '" fill="rgb(' + v + ',' + v + ',' + v + ')"/>'; }
    return h + '</svg>';
  }

  class Motor {
    constructor(raiz, opciones) {
      opciones = opciones || {};
      this.raiz = raiz;
      this.on = opciones.on || function () {};
      this.W = 1280; this.H = 720;
      this.escenario = document.createElement('div');
      this.escenario.className = 'aql-escenario';
      this.capaGuias = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.capaGuias.setAttribute('class', 'aql-guias');
      this.escenario.appendChild(this.capaGuias);
      raiz.appendChild(this.escenario);
      this.sup = new Map();      // id → { id, el, capa }
      this.orden = [];
      this.medios = new Map();   // id → { url, tipo }
      this.prep = new Map();     // cueId → { e, medio }
      this.activos = new Map();  // run → registro
      this.grupo = { video: [], audio: [] };
      this.senales = new Map(); // cámaras abiertas: clave → { stream, usos, cierre }
      this.ctx = null;
      this.pausado = false;
      this.guias = { on: false, sel: 0 };
      this.estiloBase();
      this.caja = { s: 1, tx: 0, ty: 0 };
      if (global.ResizeObserver) new ResizeObserver(() => this.escala()).observe(raiz);
      else global.addEventListener('resize', () => this.escala());
      this.reloj = setInterval(() => this.reportar(), 250);
      this.config({ resolucion: [1280, 720], superficies: [{ id: 1, esquinas: ESQ_DEF }] });
    }

    estiloBase() {
      if (document.getElementById('aql-estilo-motor')) return;
      const st = document.createElement('style');
      st.id = 'aql-estilo-motor';
      st.textContent =
        '.aql-escenario{position:absolute;left:0;top:0;transform-origin:0 0;background:#000;overflow:hidden;contain:strict}' +
        '.aql-sup{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden;backface-visibility:hidden}' +
        '.aql-capa{position:absolute;inset:0;width:100%;height:100%;opacity:0;will-change:opacity;pointer-events:none;background:transparent}' +
        '.aql-guias{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:9;display:none}' +
        '.aql-guias.on{display:block}' +
        '.aql-patron{position:absolute;inset:0;z-index:50;pointer-events:none}.aql-patron svg{display:block;width:100%;height:100%}';
      document.head.appendChild(st);
    }

    escala() {
      const r = this.raiz.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const s = Math.min(r.width / this.W, r.height / this.H);
      const tx = (r.width - this.W * s) / 2, ty = (r.height - this.H * s) / 2;
      this.caja = { s, tx, ty, W: this.W, H: this.H };
      this.escenario.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
      this.on({ t: 'caja', caja: this.caja });
    }

    // ---------- audio ----------
    audio() {
      if (this.ctx) return this.ctx;
      const C = global.AudioContext || global.webkitAudioContext;
      if (!C) return null;
      try { this.ctx = new C(); } catch (e) { this.ctx = null; }
      return this.ctx;
    }

    // llamar dentro de un toque o clic: despierta el audio y bendice un grupo de elementos
    desbloquear() {
      // iPhone (iOS 17+): reproducir aunque el interruptor de silencio esté activado
      try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}
      const ctx = this.audio();
      if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
      if (this._desbloqueado) return;
      this._desbloqueado = true;
      const url = silencio();
      for (const tipo of ['video', 'audio']) {
        for (let i = 0; i < 3; i++) {
          const e = this.nuevoElem(tipo);
          e.el.src = url;
          const p = e.el.play();
          if (p && p.then) p.then(() => e.el.pause()).catch(() => {});
          this.grupo[tipo].push(e);
        }
      }
      setTimeout(() => { for (const t in this.grupo) for (const e of this.grupo[t]) this.limpiarElem(e); URL.revokeObjectURL(url); }, 600);
    }

    nuevoElem(tipo) {
      const el = document.createElement(tipo === 'audio' ? 'audio' : 'video');
      el.preload = 'auto';
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.disableRemotePlayback = true;
      el.className = 'aql-capa';
      return { el, tipo, src: null, gain: null };
    }

    limpiarElem(e) {
      const el = e.el;
      try { el.pause(); } catch (err) {}
      el.onended = null; el.onerror = null;
      if (el.srcObject) el.srcObject = null;
      el.removeAttribute('src');
      try { el.load(); } catch (err) {}
      el.style.transition = 'none'; el.style.opacity = '0'; el.style.transform = '';
      if (el.parentNode) el.parentNode.removeChild(el);
      if (e.gain) { e.gain.gain.cancelScheduledValues(0); e.gain.gain.value = 0; }
    }

    tomarElem(tipo) {
      const g = this.grupo[tipo === 'audio' ? 'audio' : 'video'];
      return g.length ? g.pop() : this.nuevoElem(tipo);
    }

    devolverElem(e) {
      this.limpiarElem(e);
      const g = this.grupo[e.tipo === 'audio' ? 'audio' : 'video'];
      if (g.length < 4) g.push(e);
      else if (e.src) { try { e.src.disconnect(); e.gain.disconnect(); } catch (err) {} }
    }

    // conecta el sonido del elemento a una ganancia propia (una sola vez por elemento)
    conectar(e) {
      if (e.gain) return true;
      const ctx = this.audio();
      if (!ctx) return false;
      try {
        e.src = ctx.createMediaElementSource(e.el);
        e.gain = ctx.createGain();
        e.gain.gain.value = 0;
        e.src.connect(e.gain); e.gain.connect(ctx.destination);
        return true;
      } catch (err) { e.src = null; e.gain = null; return false; }
    }

    rampa(e, desde, hasta, seg) {
      if (e.gain) {
        const ctx = this.ctx, t = ctx.currentTime, g = e.gain.gain;
        g.cancelScheduledValues(t);
        g.setValueAtTime(desde == null ? g.value : desde, t);
        if (seg > 0) g.linearRampToValueAtTime(hasta, t + seg); else g.setValueAtTime(hasta, t);
        return;
      }
      // sin WebAudio: volumen del elemento en pasos (no funciona en iPhone, pero en escritorio sí)
      const el = e.el, v0 = desde == null ? el.volume : desde, t0 = performance.now();
      clearInterval(e._vol);
      if (!(seg > 0)) { el.volume = Math.max(0, Math.min(1, hasta)); return; }
      e._vol = setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / (seg * 1000));
        el.volume = Math.max(0, Math.min(1, v0 + (hasta - v0) * k));
        if (k >= 1) clearInterval(e._vol);
      }, 40);
    }

    // ---------- órdenes ----------
    recibir(m) {
      if (!m || !m.t) return;
      try {
        switch (m.t) {
          case 'medio': this.medio(m); break;
          case 'quitarMedio': this.quitarMedio(m.id); break;
          case 'config': this.config(m); break;
          case 'precargar': this.precargar(m.cue); break;
          case 'go': this.go(m.cue, m.run); break;
          case 'fundir': this.fundir(m.run, m.seg); break;
          case 'panico': this.panico(m.seg); break;
          case 'pausa': this.pausa(!!m.on); break;
          case 'patron': this.patron(m); break;
          case 'guias': this.guias = { on: !!m.on, sel: m.sel || 0 }; this.dibujarGuias(); break;
          case 'desbloquear': this.desbloquear(); break;
          case 'cerrarSenales': for (const [k, sn] of this.senales) { if (sn.stream) sn.stream.getTracks().forEach(tr => tr.stop()); this.senales.delete(k); } break;
        }
      } catch (err) {
        this.on({ t: 'error', run: m.run, texto: String(err && err.message || err) });
      }
    }

    medio(m) {
      const viejo = this.medios.get(m.id);
      if (viejo) URL.revokeObjectURL(viejo.url);
      this.medios.set(m.id, { url: URL.createObjectURL(m.blob), tipo: m.tipo });
    }

    quitarMedio(id) {
      const v = this.medios.get(id);
      if (v) { URL.revokeObjectURL(v.url); this.medios.delete(id); }
    }

    config(m) {
      if (m.resolucion) {
        this.W = m.resolucion[0] | 0 || 1280; this.H = m.resolucion[1] | 0 || 720;
        this.escenario.style.width = this.W + 'px';
        this.escenario.style.height = this.H + 'px';
      }
      if (m.superficies) {
        const ids = new Set(m.superficies.map(s => s.id));
        for (const [id, s] of this.sup) {
          if (!ids.has(id)) {
            for (const [run, a] of this.activos) if (a.sup === id) this.liberar(run);
            s.el.remove(); this.sup.delete(id);
          }
        }
        this.orden = [];
        m.superficies.forEach((d, i) => {
          let s = this.sup.get(d.id);
          if (!s) {
            const el = document.createElement('div');
            el.className = 'aql-sup';
            s = { id: d.id, el, capa: null };
            this.sup.set(d.id, s);
          }
          s.esquinas = (d.esquinas || ESQ_DEF).map(p => [p[0], p[1]]);
          s.el.style.width = this.W + 'px'; s.el.style.height = this.H + 'px';
          s.el.style.zIndex = String(i + 1);
          s.el.style.transform = matriz(this.W, this.H, s.esquinas.map(p => [p[0] * this.W, p[1] * this.H]));
          this.escenario.insertBefore(s.el, this.capaGuias);
          this.orden.push(d.id);
        });
      }
      if ('guias' in m) this.guias = m.guias || { on: false };
      this.dibujarGuias();
      const clave = this.W + 'x' + this.H + ':' + this.orden.join(',');
      if (this.pat && this.pat.on && clave !== this._clavePatron) this.patron();
      this.escala();
    }

    dibujarGuias() {
      const g = this.capaGuias;
      g.classList.toggle('on', !!this.guias.on);
      if (!this.guias.on) { if (g.firstChild) g.innerHTML = ''; return; }
      g.setAttribute('viewBox', '0 0 ' + this.W + ' ' + this.H);
      let h = '';
      for (const id of this.orden) {
        const s = this.sup.get(id); if (!s) continue;
        const p = s.esquinas.map(q => [q[0] * this.W, q[1] * this.H]);
        const sel = id === this.guias.sel;
        const col = sel ? '#b4f000' : '#ffffff';
        h += '<polygon points="' + p.map(q => q.join(',')).join(' ') + '" fill="none" stroke="' + col + '" stroke-width="' + (sel ? 4 : 2) + '"/>';
        // diagonales para ver la deformación
        h += '<line x1="' + p[0][0] + '" y1="' + p[0][1] + '" x2="' + p[2][0] + '" y2="' + p[2][1] + '" stroke="' + col + '" stroke-width="1" opacity=".5"/>';
        h += '<line x1="' + p[1][0] + '" y1="' + p[1][1] + '" x2="' + p[3][0] + '" y2="' + p[3][1] + '" stroke="' + col + '" stroke-width="1" opacity=".5"/>';
        p.forEach((q, i) => { h += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="' + (sel ? 14 : 9) + '" fill="' + col + '"/><text x="' + q[0] + '" y="' + (q[1] + 5) + '" font-family="Courier New,monospace" font-weight="700" font-size="14" text-anchor="middle" fill="#000">' + (i + 1) + '</text>'; });
        const cx = p.reduce((a, q) => a + q[0], 0) / 4, cy = p.reduce((a, q) => a + q[1], 0) / 4;
        h += '<text x="' + cx + '" y="' + (cy + 24) + '" font-family="Courier New,monospace" font-weight="700" font-size="64" text-anchor="middle" fill="' + col + '">' + id + '</text>';
      }
      g.innerHTML = h;
    }

    crear(cue) {
      const md = this.medios.get(cue.medio);
      if (!md) return null;
      if (cue.tipo === 'imagen') {
        const el = new Image();
        el.decoding = 'async';
        el.className = 'aql-capa';
        el.src = md.url;
        if (el.decode) el.decode().catch(() => {}); // decodifica antes del GO, fuera del fundido
        return { el, tipo: 'imagen' };
      }
      const e = this.tomarElem(cue.tipo);
      const el = e.el;
      el.loop = !!cue.loop;
      if (cue.tipo === 'video') {
        const mudo = !cue.sonido;
        el.muted = mudo; el.defaultMuted = mudo;
        if (mudo) el.setAttribute('muted', ''); else el.removeAttribute('muted');
      }
      el.src = md.url;
      try { el.load(); } catch (err) {}
      return e;
    }

    precargar(cue) {
      // una señal se precarga abriendo la cámara: así el GO no espera a que encienda
      if (cue && cue.tipo === 'senal') { this.abrirSenal(cue.camara, 30000).catch(() => {}); return; }
      if (!cue || !(cue.tipo === 'video' || cue.tipo === 'audio' || cue.tipo === 'imagen')) return;
      const p = this.prep.get(cue.id);
      if (p && p.medio === cue.medio) return;
      if (p) { this.prep.delete(cue.id); if (p.e.tipo !== 'imagen') this.devolverElem(p.e); }
      while (this.prep.size >= 2) {
        const [k, v] = this.prep.entries().next().value;
        this.prep.delete(k); if (v.e.tipo !== 'imagen') this.devolverElem(v.e);
      }
      const e = this.crear(cue);
      if (e) this.prep.set(cue.id, { e, medio: cue.medio });
    }

    tomar(cue) {
      const p = this.prep.get(cue.id);
      if (p) {
        this.prep.delete(cue.id);
        if (p.medio === cue.medio) {
          const el = p.e.el;
          if (p.e.tipo !== 'imagen') {
            el.loop = !!cue.loop;
            if (cue.tipo === 'video') { el.muted = !cue.sonido; el.defaultMuted = !cue.sonido; }
          }
          return p.e;
        }
        if (p.e.tipo !== 'imagen') this.devolverElem(p.e);
      }
      return this.crear(cue);
    }

    go(cue, run) {
      if (cue.tipo === 'fundido') return this.goFundido(cue, run);
      const e = cue.tipo === 'senal' ? this.tomarElem('video') : this.tomar(cue);
      if (!e) { this.on({ t: 'error', run, codigo: 'falta', n: cue.n || cue.nombre || '' }); this.on({ t: 'libre', run }); return; }
      const el = e.el;
      const fi = Math.max(0, +cue.fadeIn || 0);
      const a = { run, cue, e, tipo: cue.tipo, sup: null, inicio: performance.now(), saliendo: false, timers: [] };
      this.activos.set(run, a);

      if (VISUAL[cue.tipo]) {
        const s = this.sup.get(cue.superficie) || this.sup.get(this.orden[0]);
        a.sup = s.id;
        el.style.objectFit = AJUSTE[cue.ajuste] || 'cover';
        el.style.transform = cue.tipo === 'senal' && cue.espejo ? 'scaleX(-1)' : '';
        el.style.transition = 'none';
        el.style.opacity = '0';
        s.el.appendChild(el);
        const previa = s.capa;
        s.capa = run;
        if (previa != null && previa !== run) this.fundir(previa, fi);
        // el fundido de entrada es una transición CSS: no ocupa al procesador
        void el.offsetWidth;
        el.style.transition = 'opacity ' + fi + 's linear';
        el.style.opacity = String(cue.opacidad == null ? 1 : cue.opacidad);
      } else {
        // audio: el elemento no se dibuja, pero vive en el documento para que el navegador no lo duerma
        this.escenario.appendChild(el);
        el.style.display = 'none';
      }

      if (cue.tipo === 'imagen') {
        a.timers.push(setTimeout(() => this.fin(run), fi * 1000));
        return;
      }

      if (cue.tipo === 'senal') {
        // señal en vivo: sin sonido (evita la retroalimentación) y sin final
        el.muted = true; el.defaultMuted = true; el.setAttribute('muted', '');
        a.senal = cue.camara || '';
        this.abrirSenal(a.senal).then(sn => {
          if (!this.activos.has(run)) { this.soltarSenal(a.senal); return; }
          sn.usos.add(run);
          el.srcObject = sn.stream;
          if (!this.pausado) el.play().catch(() => {});
        }).catch(err => {
          const n = err && err.name;
          this.on({ t: 'error', run, codigo: n === 'NotAllowedError' || n === 'SecurityError' ? 'camara_permiso' : 'camara', n: cue.n || cue.nombre || '' });
        });
        return;
      }

      const vol = Math.max(0, Math.min(1, cue.volumen == null ? 1 : +cue.volumen));
      const conSonido = cue.tipo === 'audio' || cue.sonido;
      if (conSonido) {
        if (this.conectar(e)) { this.rampa(e, 0, vol, fi); }
        else { el.volume = 0; this.rampa(e, 0, vol, fi); }
      }
      el.onended = () => {
        this.fin(run);
        if (cue.tipo === 'audio') this.liberar(run);
        else if (cue.alTerminar === 'negro') this.fundir(run, Math.max(0, +cue.fadeOut || 0));
      };
      el.onerror = () => { this.on({ t: 'error', run, codigo: 'reproducir', n: cue.n || cue.nombre || '' }); };
      if (this.pausado) return;
      const p = el.play();
      if (p && p.catch) p.catch(err => {
        if (err && err.name === 'NotAllowedError') {
          this.on({ t: 'bloqueado', run });
          // último intento: sin sonido, para que al menos la imagen salga
          if (cue.tipo === 'video' && !el.muted) { el.muted = true; el.play().catch(() => {}); }
        } else if (err && err.name !== 'AbortError') {
          this.on({ t: 'error', run, codigo: 'reproducir', n: cue.n || cue.nombre || '' });
        }
      });
    }

    goFundido(cue, run) {
      const seg = Math.max(0, +cue.dur || 0);
      const obj = cue.objetivo || 'todo';
      // nivel: 0 % apaga y detiene; cualquier otro valor deja el cue vivo a ese nivel
      const k = Math.max(0, Math.min(1, (+cue.nivel || 0) / 100));
      for (const [r, a] of this.activos) {
        if (r === run || a.tipo === 'fundido' || a.saliendo) continue;
        const visual = !!VISUAL[a.tipo];
        const sonoro = a.tipo === 'audio' || (a.tipo === 'video' && !!a.cue.sonido);
        let img = false, son = false;
        if (obj === 'todo' || (obj.indexOf('cue:') === 0 && a.cue.id === obj.slice(4))) { img = visual; son = sonoro; }
        else if (obj === 'video') img = visual;
        else if (obj === 'audio') son = sonoro;
        else if (obj.indexOf('sup:') === 0) img = visual && a.sup === +obj.slice(4);
        if (!img && !son) continue;
        if (k === 0 && (img || a.tipo === 'audio')) this.fundir(r, seg);
        else this.nivelar(a, img, son, k, seg); // p. ej. bajar solo el sonido de un video
      }
      const a = { run, cue, e: null, tipo: 'fundido', sup: null, inicio: performance.now(), saliendo: true, timers: [] };
      this.activos.set(run, a);
      a.timers.push(setTimeout(() => { this.fin(run); this.liberar(run); }, seg * 1000));
    }

    nivelar(a, img, son, k, seg) {
      if (!a.e) return;
      if (img) {
        const el = a.e.el, actual = getComputedStyle(el).opacity;
        el.style.transition = 'none'; el.style.opacity = actual;
        void el.offsetWidth;
        el.style.transition = 'opacity ' + seg + 's linear';
        el.style.opacity = String((a.cue.opacidad == null ? 1 : a.cue.opacidad) * k);
      }
      if (son && a.e.tipo !== 'imagen') {
        const vol = a.cue.volumen == null ? 1 : +a.cue.volumen;
        this.rampa(a.e, null, vol * k, seg);
      }
    }

    // ---------- patrón de prueba ----------
    patron(m) {
      if (m) this.pat = { on: !!m.on, nombre: m.nombre || '', modo: m.modo || 'salida', titulo: m.titulo, sup: m.sup };
      const p = this.pat || { on: false };
      this.escenario.querySelectorAll('.aql-patron').forEach(n => n.remove());
      this._clavePatron = this.W + 'x' + this.H + ':' + this.orden.join(',');
      if (!p.on) return;
      const hacer = (num) => {
        const d = document.createElement('div');
        d.className = 'aql-patron';
        d.innerHTML = patronSVG(this.W, this.H, p.nombre, num, p.titulo, p.sup);
        return d;
      };
      if (p.modo === 'superficies') { for (const id of this.orden) { const s = this.sup.get(id); if (s) s.el.appendChild(hacer(id)); } }
      else this.escenario.insertBefore(hacer(0), this.capaGuias);
    }

    fin(run) {
      const a = this.activos.get(run);
      if (!a || a.terminado) return;
      a.terminado = true;
      this.on({ t: 'fin', run, cueId: a.cue.id });
    }

    fundir(run, seg) {
      const a = this.activos.get(run);
      if (!a || (a.saliendo && a.tipo !== 'fundido')) return;
      if (a.tipo === 'fundido') return;
      a.saliendo = true;
      seg = Math.max(0, +seg || 0);
      const el = a.e.el;
      if (VISUAL[a.tipo]) {
        const actual = getComputedStyle(el).opacity;
        el.style.transition = 'none';
        el.style.opacity = actual;
        void el.offsetWidth;
        el.style.transition = 'opacity ' + seg + 's linear';
        el.style.opacity = '0';
        const s = this.sup.get(a.sup);
        if (s && s.capa === run) s.capa = null;
      }
      if (a.e.tipo !== 'imagen' && a.tipo !== 'senal' && (a.tipo === 'audio' || a.cue.sonido)) this.rampa(a.e, null, 0, seg);
      a.timers.push(setTimeout(() => this.liberar(run), seg * 1000 + 60));
    }

    // ---------- señales: cámaras del teléfono, USB o capturadoras ----------
    restricciones(clave) {
      const v = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
      if (clave === 'user' || clave === 'environment') v.facingMode = { ideal: clave };
      else if (clave) v.deviceId = { exact: clave };
      return { video: v, audio: false };
    }
    abrirSenal(clave, reservaMs) {
      clave = clave || '';
      let sn = this.senales.get(clave);
      if (!sn) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('sin cámara'));
        sn = { stream: null, usos: new Set(), cierre: 0, abriendo: null };
        sn.abriendo = navigator.mediaDevices.getUserMedia(this.restricciones(clave)).then(st => {
          sn.stream = st;
          // si la cámara se desconecta, se avisa una vez
          st.getVideoTracks().forEach(tr => { tr.onended = () => { if (this.senales.get(clave) === sn) { this.senales.delete(clave); this.on({ t: 'error', codigo: 'camara', n: '' }); } }; });
          return sn;
        }).catch(err => { this.senales.delete(clave); throw err; });
        this.senales.set(clave, sn);
      }
      clearTimeout(sn.cierre);
      if (reservaMs) sn.cierre = setTimeout(() => this.soltarSenal(clave), reservaMs);
      return sn.stream ? Promise.resolve(sn) : sn.abriendo;
    }
    // apaga la cámara cuando ya nadie la usa (con un margen para reusarla entre cues)
    soltarSenal(clave) {
      const sn = this.senales.get(clave || '');
      if (!sn || sn.usos.size) return;
      clearTimeout(sn.cierre);
      sn.cierre = setTimeout(() => {
        if (sn.usos.size) return;
        if (sn.stream) sn.stream.getTracks().forEach(tr => tr.stop());
        if (this.senales.get(clave || '') === sn) this.senales.delete(clave || '');
      }, 3000);
    }

    liberar(run) {
      const a = this.activos.get(run);
      if (!a) return;
      this.activos.delete(run);
      a.timers.forEach(clearTimeout);
      if (a.e) {
        if (a.e.tipo === 'imagen') { a.e.el.remove(); a.e.el.removeAttribute('src'); }
        else { clearInterval(a.e._vol); this.devolverElem(a.e); }
      }
      if (a.senal != null) { const sn = this.senales.get(a.senal); if (sn) sn.usos.delete(run); this.soltarSenal(a.senal); }
      const s = a.sup != null && this.sup.get(a.sup);
      if (s && s.capa === run) s.capa = null;
      this.on({ t: 'libre', run });
    }

    panico(seg) {
      seg = Math.max(0, +seg || 0);
      for (const [run, a] of this.activos) {
        if (a.tipo === 'fundido') this.liberar(run);
        else if (seg === 0) this.liberar(run);
        else { a.saliendo = false; this.fundir(run, seg); }
      }
    }

    pausa(on) {
      this.pausado = on;
      for (const a of this.activos.values()) {
        if (!a.e || a.e.tipo === 'imagen') continue;
        if (on) a.e.el.pause();
        else if (!a.terminado) a.e.el.play().catch(() => {});
      }
      if (this.ctx) { if (on) this.ctx.suspend().catch(() => {}); else this.ctx.resume().catch(() => {}); }
    }

    reportar() {
      if (!this.activos.size) {
        if (this._vacio) return;
        this._vacio = true;
      } else this._vacio = false;
      const lista = [];
      const ahora = performance.now();
      for (const a of this.activos.values()) {
        let t = (ahora - a.inicio) / 1000, dur = 0;
        if (a.e && a.e.tipo !== 'imagen') { t = a.e.el.currentTime || 0; dur = isFinite(a.e.el.duration) ? a.e.el.duration : 0; }
        else if (a.tipo === 'fundido') dur = +a.cue.dur || 0;
        lista.push({ run: a.run, cueId: a.cue.id, t, dur, saliendo: a.saliendo, loop: !!a.cue.loop });
      }
      const ctx = this.ctx;
      this.on({ t: 'estado', activos: lista, audio: ctx ? ctx.state : 'sin' });
    }
  }

  Motor.matriz = matriz;
  global.AQLMotor = Motor;
})(window);
