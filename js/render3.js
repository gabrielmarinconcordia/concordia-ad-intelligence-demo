/* AAI v0.3 · Producción multimedia en el navegador (Canvas 2D + MediaRecorder).
 * - Fotografías: sólo si la ficha pública las marca como utilizables (derechos registrados) y el servidor
 *   permite CORS; si no, ilustración ORIGINAL etiquetada (nunca disfrazada de fotografía del desarrollo).
 * - Carrusel 1080×1080 (3 escenas distintas), portada 1080×1920 y video 9:16 real (~20 s) grabado del canvas.
 * - Cada pieza devuelve blob, dimensiones, sha256 y los textos dibujados (para el Quality Gate). */
(function (root) {
  'use strict';
  var DISPLAY = '"Geist Variable", "Helvetica Neue", Arial, sans-serif';
  var BODY = '"Inter Variable", "Helvetica Neue", Arial, sans-serif';
  var PAL = { ink: '#14211a', cream: '#f6f1e7', sand: '#e9dcc3', olive: '#5f7a3c', deep: '#21321f', sun: '#f2b45a', dusk: '#e98b5b', sky1: '#9cc3d9', sky2: '#f4d7b0' };

  function rng(seed) { var s = (seed >>> 0) || 3; return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  function sha256(buf) { return crypto.subtle.digest('SHA-256', buf).then(function (h) { return Array.from(new Uint8Array(h)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }); }
  function wrap(ctx, text, maxW) { var w = String(text).split(/\s+/), lines = [], l = ''; w.forEach(function (x) { var t = l ? l + ' ' + x : x; if (ctx.measureText(t).width > maxW && l) { lines.push(l); l = x; } else l = t; }); if (l) lines.push(l); return lines; }
  function fit(ctx, text, maxW, maxLines, size, min, family, weight) { var s = size, lines; do { ctx.font = weight + ' ' + s + 'px ' + family; lines = wrap(ctx, text, maxW); s -= 2; } while (lines.length > maxLines && s >= min); return { lines: lines, size: s + 2 }; }
  function draw(ctx, f, x, y, lh, family, weight, color, track) {
    ctx.font = weight + ' ' + f.size + 'px ' + family; ctx.fillStyle = color;
    if ('letterSpacing' in ctx) ctx.letterSpacing = (track || 0) + 'px';
    f.lines.forEach(function (l, i) { ctx.fillText(l, x, y + i * f.size * lh); });
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    return y + f.lines.length * f.size * lh;
  }

  /* ---------- Escenas ilustradas originales (paisaje, terreno, plano) ---------- */
  function sceneLandscape(ctx, W, H, t, seed) {
    var r = rng(seed); var g = ctx.createLinearGradient(0, 0, 0, H * 0.7);
    g.addColorStop(0, PAL.sky1); g.addColorStop(0.65, PAL.sky2); g.addColorStop(1, '#f7e3c7'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var sx = W * (0.68 + 0.04 * Math.sin(t * 0.3)), sy = H * (0.34 - 0.02 * t / 20);
    var sg = ctx.createRadialGradient(sx, sy, 10, sx, sy, W * 0.45); sg.addColorStop(0, 'rgba(255,214,150,.95)'); sg.addColorStop(0.15, 'rgba(255,200,130,.55)'); sg.addColorStop(1, 'rgba(255,200,130,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff3dd'; ctx.beginPath(); ctx.arc(sx, sy, W * 0.055, 0, Math.PI * 2); ctx.fill();
    var layers = [['#b9a98f', 0.5, 0.05], ['#8f9a6e', 0.58, 0.06], ['#6d7f48', 0.66, 0.05], ['#4e6233', 0.74, 0.04]];
    layers.forEach(function (L, i) {
      var ph = r() * 6, drift = t * (4 + i * 6);
      ctx.fillStyle = L[0]; ctx.beginPath(); ctx.moveTo(0, H);
      for (var x = 0; x <= W; x += 12) ctx.lineTo(x, H * L[1] + Math.sin((x + drift) / W * (2.5 + i) + ph) * H * L[2] + Math.sin((x + drift) / W * 9 + ph) * H * 0.008);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    });
    // parcelas en perspectiva (terreno, sin casas ni personas)
    ctx.save(); ctx.globalAlpha = 0.35; ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2;
    var horizon = H * 0.78, vx = W * 0.5;
    for (var k = -8; k <= 8; k++) { ctx.beginPath(); ctx.moveTo(vx + k * 18, horizon); ctx.lineTo(vx + k * W * 0.22, H); ctx.stroke(); }
    for (var j = 1; j < 7; j++) { var y = horizon + (H - horizon) * Math.pow(j / 7, 1.8); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.restore();
  }
  function sceneAerial(ctx, W, H, t, seed) {
    var r = rng(seed + 11); ctx.fillStyle = '#cdbf9f'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-0.18 + t * 0.004); ctx.scale(1.1 + t * 0.01, 1.1 + t * 0.01); ctx.translate(-W / 2, -H / 2);
    for (var i = 0; i < 260; i++) { ctx.fillStyle = ['#c3b28f', '#d2c4a5', '#b8a67f', '#a9a072'][i % 4]; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(r() * W * 1.3 - W * 0.15, r() * H * 1.3 - H * 0.15, 20 + r() * 80, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.strokeStyle = '#f4ecda'; ctx.lineWidth = 14;     // vialidad
    ctx.beginPath(); ctx.moveTo(-50, H * 0.55); ctx.bezierCurveTo(W * 0.3, H * 0.45, W * 0.6, H * 0.62, W + 50, H * 0.5); ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.75)';            // lotes
    for (var a = 0; a < 6; a++) for (var b = 0; b < 4; b++) { var x0 = W * 0.12 + a * W * 0.13, y0 = H * 0.18 + b * H * 0.075; ctx.strokeRect(x0, y0, W * 0.12, H * 0.07); }
    for (var c = 0; c < 18; c++) { ctx.fillStyle = 'rgba(85,110,55,.85)'; ctx.beginPath(); ctx.arc(r() * W, H * 0.7 + r() * H * 0.25, 10 + r() * 14, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  function scenePlan(ctx, W, H, t, seed) {
    ctx.fillStyle = PAL.cream; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(33,50,31,.18)'; ctx.lineWidth = 2;
    for (var x = 0; x < W; x += 54) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (var y = 0; y < H; y += 54) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    var reveal = Math.min(1, t / 3);
    ctx.lineWidth = 5; ctx.strokeStyle = PAL.olive;
    for (var i = 0; i < 4; i++) for (var j = 0; j < 3; j++) { if ((i * 3 + j) / 12 > reveal) continue; ctx.strokeRect(W * 0.14 + i * W * 0.18, H * 0.3 + j * H * 0.13, W * 0.16, H * 0.11); }
    ctx.fillStyle = PAL.dusk; ctx.beginPath(); ctx.arc(W * 0.78, H * 0.22, 16, 0, Math.PI * 2); ctx.fill();
  }
  var SCENES = [sceneLandscape, sceneAerial, scenePlan];

  function photoScene(img, focus) {
    return function (ctx, W, H, t) {          // encuadre por foco vertical + movimiento lento (Ken Burns)
      var s = Math.max(W / img.naturalWidth, H / img.naturalHeight) * (1.08 + t * 0.006);
      var w = img.naturalWidth * s, h = img.naturalHeight * s;
      var y = Math.min(0, Math.max(H - h, H / 2 - h * (focus || 0.5)));
      ctx.drawImage(img, (W - w) / 2 - t * 3, y, w, h);
    };
  }

  function overlay(ctx, W, H, strength) {
    var g = ctx.createLinearGradient(0, H * 0.35, 0, H); g.addColorStop(0, 'rgba(10,18,12,0)'); g.addColorStop(1, 'rgba(10,18,12,' + strength + ')');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function pill(ctx, text, x, y, h) {
    ctx.font = '600 ' + Math.round(h * 0.42) + 'px ' + BODY; var w = ctx.measureText(text).width + h * 1.1, r = h / 2;
    ctx.fillStyle = PAL.cream; ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fill();
    ctx.fillStyle = PAL.ink; ctx.fillText(text, x + h * 0.55, y + h * 0.64); return w;
  }
  function badge(ctx, text, x, y) { ctx.font = '500 22px ' + BODY; ctx.fillStyle = 'rgba(255,255,255,.82)'; ctx.fillText(text, x, y); }

  function compose(ctx, W, H, scene, t, seed, txt) {
    scene(ctx, W, H, t, seed);
    overlay(ctx, W, H, txt.dark ? 0.86 : 0.78);
    var top = ctx.createLinearGradient(0, 0, 0, H * 0.22); top.addColorStop(0, 'rgba(10,18,12,.55)'); top.addColorStop(1, 'rgba(10,18,12,0)');
    ctx.fillStyle = top; ctx.fillRect(0, 0, W, H * 0.22);
    var pad = Math.round(W * 0.075), drawn = [], gap = Math.round(W * 0.028);
    ctx.textBaseline = 'alphabetic';
    if (txt.kicker) { ctx.font = '600 ' + Math.round(W * 0.026) + 'px ' + BODY; ctx.fillStyle = 'rgba(255,255,255,.95)'; if ('letterSpacing' in ctx) ctx.letterSpacing = '3px'; ctx.fillText(txt.kicker.toUpperCase(), pad, pad + 20); if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'; drawn.push(txt.kicker); }
    // Layout de abajo hacia arriba con alturas medidas (sin solapamientos): etiqueta → CTA → subtítulo → titular
    var labelY = H - Math.round(pad * 0.45);
    var bottom = labelY - Math.round(W * 0.05);
    var ctaH = Math.round(W * 0.085);
    var ctaTop = txt.cta ? bottom - ctaH : bottom;
    var fs = txt.sub ? fit(ctx, txt.sub, W - pad * 2, 3, Math.round(W * 0.036), Math.round(W * 0.026), BODY, '400') : null;
    var subH = fs ? fs.lines.length * fs.size * 1.32 : 0;
    var subTop = (txt.cta ? ctaTop - gap : bottom) - subH;
    var f = fit(ctx, txt.title, W - pad * 2, 3, Math.round(W * 0.085), Math.round(W * 0.05), DISPLAY, '700');
    var titleH = f.lines.length * f.size * 1.05;
    var titleTop = subTop - (fs ? gap : 0) - titleH;
    draw(ctx, f, pad, titleTop + f.size * 0.88, 1.05, DISPLAY, '700', '#ffffff', -W * 0.002); drawn.push(txt.title);
    if (fs) { draw(ctx, fs, pad, subTop + fs.size * 0.95, 1.32, BODY, '400', 'rgba(255,255,255,.94)'); drawn.push(txt.sub); }
    if (txt.cta) { pill(ctx, txt.cta, pad, ctaTop, ctaH); drawn.push(txt.cta); }
    badge(ctx, txt.label, pad, labelY);
    return drawn;
  }

  function canvasToPiece(c, name, texts) {
    return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error('toBlob')); }, 'image/png'); }).then(function (blob) {
      return blob.arrayBuffer().then(sha256).then(function (h) { return { name: name, blob: blob, url: URL.createObjectURL(blob), width: c.width, height: c.height, bytes: blob.size, sha256: h, texts: texts, mime: 'image/png', kind: 'imagen' }; });
    });
  }

  function loadPhotos(media) {
    return Promise.all((media || []).map(function (m) {
      return new Promise(function (res) { var i = new Image(); i.crossOrigin = 'anonymous'; i.onload = function () { i._focus = m.focus; i._credit = m.credit; res(i); }; i.onerror = function () { res(null); }; i.src = m.url; });
    })).then(function (arr) { return arr.filter(Boolean); });
  }

  function scenesFor(photos) {
    if (photos.length >= 3) return { scenes: photos.slice(0, 3).map(function (p) { return photoScene(p, p._focus); }), label: 'Fotografía aérea oficial del desarrollo', photo: true };
    return { scenes: SCENES, label: 'Ilustración conceptual · no es fotografía del desarrollo', photo: false };
  }

  function carousel(cr, pubName, seed, media) {
    return loadPhotos(media).then(function (photos) {
      var S = scenesFor(photos);
      return Promise.all(cr.slides.map(function (s, i) {
        var c = document.createElement('canvas'); c.width = 1080; c.height = 1080; var ctx = c.getContext('2d');
        var texts = compose(ctx, 1080, 1080, S.scenes[i % S.scenes.length], 2 + i, seed + i * 7, { kicker: i === 0 ? pubName : (i + 1) + ' / 3', title: s.text, sub: s.sub, cta: i === 2 ? cr.cta : null, label: S.label, dark: i === 1 });
        return canvasToPiece(c, 'carrusel_' + (i + 1) + '.png', texts);
      })).then(function (ps) { ps.forEach(function (p) { p.visual = S.label; p.photo = S.photo; }); return ps; });
    });
  }

  function cover(cr, pubName, seed, media) {
    return loadPhotos(media).then(function (photos) {
      var S = scenesFor(photos), c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
      var texts = compose(c.getContext('2d'), 1080, 1920, S.scenes[0], 6, seed, { kicker: pubName, title: cr.piece_headline, sub: cr.piece_sub, cta: cr.cta, label: S.label });
      return canvasToPiece(c, 'portada_9x16.png', texts).then(function (p) { p.visual = S.label; p.photo = S.photo; return p; });
    });
  }

  function videoMime() {
    if (typeof MediaRecorder === 'undefined') return null;
    var opts = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (var i = 0; i < opts.length; i++) if (MediaRecorder.isTypeSupported(opts[i])) return opts[i];
    return null;
  }

  // Video 9:16 real grabado en tiempo real desde el canvas (~20 s). onProgress(0..1).
  function video(cr, pubName, seed, media, onProgress, seconds) {
    var mime = videoMime();
    if (!mime || !HTMLCanvasElement.prototype.captureStream) return Promise.resolve({ blocked: 'El navegador no permite grabar video desde canvas (MediaRecorder/captureStream no disponible).' });
    var DUR = seconds || 20, W = 1080, H = 1920;
    return loadPhotos(media).then(function (photos) {
      var S = scenesFor(photos), c = document.createElement('canvas'); c.width = W; c.height = H;
      var ctx = c.getContext('2d'), stream = c.captureStream(30), rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 }), chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      var beats = cr.video_script, drawnAll = {};
      function frame(t) {
        var idx = t < 3 ? 0 : t < 8 ? 1 : t < 13 ? 2 : t < 18 ? 3 : 4;
        var b = beats[idx], sceneIdx = [0, 2, 1, 0, 2][idx];   // gancho frontal · producto lateral · evidencia cenital
        var local = t - [0, 3, 8, 13, 18][idx];
        ctx.globalAlpha = 1;
        var d = compose(ctx, W, H, S.scenes[sceneIdx % S.scenes.length], local + idx * 2, seed + idx, { kicker: idx === 0 ? pubName : null, title: b.on_screen, sub: idx === 3 ? cr.piece_sub : null, cta: idx >= 3 ? cr.cta : null, label: S.label });
        d.forEach(function (x) { drawnAll[x] = 1; });
        if (local < 0.35) { ctx.fillStyle = 'rgba(10,18,12,' + (1 - local / 0.35) * 0.9 + ')'; ctx.fillRect(0, 0, W, H); }   // transición
      }
      return new Promise(function (resolve) {
        var t0 = performance.now(), timer;
        rec.onstop = function () {
          var blob = new Blob(chunks, { type: mime.split(';')[0] });
          blob.arrayBuffer().then(sha256).then(function (h) {
            resolve({ name: 'video_9x16.' + (mime.indexOf('mp4') >= 0 ? 'mp4' : 'webm'), blob: blob, url: URL.createObjectURL(blob), width: W, height: H, bytes: blob.size, sha256: h,
                      mime: blob.type, seconds: DUR, texts: Object.keys(drawnAll), kind: 'video', visual: S.label, photo: S.photo, audio: 'sin audio (no hay música o voz autorizada)' });
          });
        };
        rec.start(500); frame(0);
        timer = setInterval(function () {
          var t = (performance.now() - t0) / 1000;
          if (t >= DUR) { clearInterval(timer); frame(DUR - 0.01); setTimeout(function () { rec.stop(); }, 150); return; }
          frame(t); if (onProgress) onProgress(t / DUR);
        }, 33);
      });
    });
  }

  root.AAI = root.AAI || {};
  root.AAI.render3 = { carousel: carousel, cover: cover, video: video, videoMime: videoMime, sha256: sha256 };
})(window);
