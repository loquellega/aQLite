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
        '.aql-guias.on{display:block}';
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
      el.removeAttribute('src');
      try { el.load(); } catch (err) {}
      el.style.transition = 'none'; el.style.opacity = '0';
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
          case 'guias': this.guias = { on: !!m.on, sel: m.sel || 0 }; this.dibujarGuias(); break;
          case 'desbloquear': this.desbloquear(); break;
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
      this.escala();
    }

    dibujarGuias() {
      const g = this.capaGuias;
      g.classList.toggle('on', !!this.guias.on);
      if (!this.guias.on) { g.innerHTML = ''; return; }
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
      const e = this.tomar(cue);
      if (!e) { this.on({ t: 'error', run, texto: 'Falta el medio del cue ' + (cue.n || '') }); this.on({ t: 'libre', run }); return; }
      const el = e.el;
      const fi = Math.max(0, +cue.fadeIn || 0);
      const a = { run, cue, e, tipo: cue.tipo, sup: null, inicio: performance.now(), saliendo: false, timers: [] };
      this.activos.set(run, a);

      if (cue.tipo === 'video' || cue.tipo === 'imagen') {
        const s = this.sup.get(cue.superficie) || this.sup.get(this.orden[0]);
        a.sup = s.id;
        el.style.objectFit = AJUSTE[cue.ajuste] || 'cover';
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
      el.onerror = () => { this.on({ t: 'error', run, texto: 'No se pudo reproducir el medio del cue ' + (cue.n || '') }); };
      if (this.pausado) return;
      const p = el.play();
      if (p && p.catch) p.catch(err => {
        if (err && err.name === 'NotAllowedError') {
          this.on({ t: 'bloqueado', run });
          // último intento: sin sonido, para que al menos la imagen salga
          if (cue.tipo === 'video' && !el.muted) { el.muted = true; el.play().catch(() => {}); }
        } else if (err && err.name !== 'AbortError') {
          this.on({ t: 'error', run, texto: 'No se pudo reproducir: ' + err.message });
        }
      });
    }

    goFundido(cue, run) {
      const seg = Math.max(0, +cue.dur || 0);
      const obj = cue.objetivo || 'todo';
      for (const [r, a] of this.activos) {
        if (r === run || a.tipo === 'fundido') continue;
        let si = false;
        if (obj === 'todo') si = true;
        else if (obj === 'video') si = a.tipo === 'video' || a.tipo === 'imagen';
        else if (obj === 'audio') si = a.tipo === 'audio';
        else if (obj.indexOf('sup:') === 0) si = a.sup === +obj.slice(4);
        else if (obj.indexOf('cue:') === 0) si = a.cue.id === obj.slice(4);
        if (si) this.fundir(r, seg);
        // fundir audio también baja el sonido de los videos, sin tocar su imagen
        else if (obj === 'audio' && a.tipo === 'video' && a.cue.sonido && a.e && !a.saliendo) this.rampa(a.e, null, 0, seg);
      }
      const a = { run, cue, e: null, tipo: 'fundido', sup: null, inicio: performance.now(), saliendo: true, timers: [] };
      this.activos.set(run, a);
      a.timers.push(setTimeout(() => { this.fin(run); this.liberar(run); }, seg * 1000));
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
      if (a.tipo === 'video' || a.tipo === 'imagen') {
        const actual = getComputedStyle(el).opacity;
        el.style.transition = 'none';
        el.style.opacity = actual;
        void el.offsetWidth;
        el.style.transition = 'opacity ' + seg + 's linear';
        el.style.opacity = '0';
        const s = this.sup.get(a.sup);
        if (s && s.capa === run) s.capa = null;
      }
      if (a.e.tipo !== 'imagen' && (a.tipo === 'audio' || a.cue.sonido)) this.rampa(a.e, null, 0, seg);
      a.timers.push(setTimeout(() => this.liberar(run), seg * 1000 + 60));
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
