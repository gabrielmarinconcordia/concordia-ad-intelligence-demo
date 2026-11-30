/* AAI v0.2 · Render real a PNG con Canvas 2D (sin dependencias).
 * Concepto gráfico ORIGINAL y abstracto: no fotografía, mapa ni render del desarrollo.
 * Devuelve por archivo: blob PNG, dimensiones, sha256 y los textos efectivamente dibujados
 * (para que el Quality Gate verifique que la pieza coincide con el copy). */
(function (root) {
  'use strict';
  var PALETTES = {
    campestre: { bg: '#F2EBDD', ink: '#1E3A2B', accent: '#C2683A', soft: '#D9CDB4', line: '#8FA48A' },
    costa: { bg: '#EAF1F2', ink: '#12304A', accent: '#D9735B', soft: '#C9DCE0', line: '#7FA3B5' },
    urbano: { bg: '#F3EFE7', ink: '#23262C', accent: '#C9962F', soft: '#DED7C8', line: '#9A958A' }
  };
  var SERIF = 'Georgia, "Times New Roman", serif';
  var SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  var LABEL = 'Concepto visual, no fotografía del desarrollo';
  var STATUS = 'Propuesta pendiente de aprobación · No publicada';

  function wrap(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    words.forEach(function (w) {
      var t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    });
    if (line) lines.push(line);
    return lines;
  }

  function fitText(ctx, text, maxW, maxLines, size, minSize, family, weight) {
    var s = size, lines;
    do { ctx.font = (weight || '') + ' ' + s + 'px ' + family; lines = wrap(ctx, text, maxW); s -= 2; }
    while (lines.length > maxLines && s >= minSize);
    return { lines: lines, size: s + 2 };
  }

  function drawLines(ctx, fit, x, y, lh, family, weight, color) {
    ctx.font = (weight || '') + ' ' + fit.size + 'px ' + family;
    ctx.fillStyle = color;
    fit.lines.forEach(function (l, i) { ctx.fillText(l, x, y + i * fit.size * lh); });
    return y + fit.lines.length * fit.size * lh;
  }

  function seeded(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  function illustration(ctx, angle, pal, x, y, w, h, seed) {
    var rnd = seeded(seed);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = pal.soft; ctx.fillRect(x, y, w, h);
    ctx.lineWidth = 3; ctx.strokeStyle = pal.line;
    if (angle === 'compatibilidad_geografica') {
      var cx = x + w * (0.55 + rnd() * 0.15), cy = y + h * 0.5;
      for (var r = 40; r < Math.max(w, h); r += 46) { ctx.globalAlpha = Math.max(0.15, 1 - r / w); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.setLineDash([14, 12]); ctx.lineWidth = 6; ctx.strokeStyle = pal.ink;
      ctx.beginPath(); ctx.moveTo(x + 20, y + h - 30);
      ctx.bezierCurveTo(x + w * 0.25, y + h * (0.2 + rnd() * 0.3), x + w * 0.4, y + h * 0.9, cx, cy); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.bg; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
    } else if (angle === 'topografia') {
      for (var i = 0; i < 11; i++) {
        ctx.globalAlpha = 0.35 + i * 0.06; ctx.beginPath();
        var base = y + h * 0.15 + i * h * 0.075, amp = 18 + rnd() * 26, ph = rnd() * 6;
        for (var xx = 0; xx <= w; xx += 8) { var yy = base + Math.sin(xx / w * 5 + ph) * amp + Math.sin(xx / w * 13) * amp * 0.25; xx ? ctx.lineTo(x + xx, yy) : ctx.moveTo(x, yy); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.fillStyle = pal.accent; ctx.fillRect(x + w * 0.62, y + h * 0.42, 22, 22);
    } else if (angle === 'viabilidad_economica') {
      var cols = 6, rows = 3, gw = (w - 80) / cols, gh = (h - 80) / rows;
      for (var a = 0; a < rows; a++) for (var b = 0; b < cols; b++) {
        ctx.fillStyle = (a * cols + b) % 7 === Math.floor(rnd() * 7) ? pal.accent : pal.bg;
        ctx.fillRect(x + 40 + b * gw + 6, y + 40 + a * gh + 6, gw - 12, gh - 12);
        ctx.strokeRect(x + 40 + b * gw + 6, y + 40 + a * gh + 6, gw - 12, gh - 12);
      }
    } else {
      var sunx = x + w * (0.65 + rnd() * 0.15);
      ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(sunx, y + h * 0.38, h * 0.16, 0, Math.PI * 2); ctx.fill();
      [0.55, 0.7, 0.85].forEach(function (lvl, j) {
        ctx.fillStyle = j === 2 ? pal.ink : (j === 1 ? pal.line : pal.bg);
        ctx.beginPath(); ctx.moveTo(x, y + h);
        for (var q = 0; q <= w; q += 10) ctx.lineTo(x + q, y + h * lvl + Math.sin(q / w * 3 + j + rnd()) * h * 0.06);
        ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
      });
    }
    ctx.restore();
  }

  function pill(ctx, text, x, y, pal) {
    ctx.font = '600 38px ' + SANS;
    var w = ctx.measureText(text).width + 80, h = 84, r = 42;
    ctx.fillStyle = pal.ink; ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fill();
    ctx.fillStyle = pal.bg; ctx.fillText(text, x + 40, y + 55);
  }

  function frame(ctx, W, H, pal, brand) {
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = pal.ink; ctx.font = '600 24px ' + SANS;
    ctx.fillText(brand.toUpperCase(), 72, 84);
    ctx.fillStyle = pal.accent; ctx.fillRect(72, 100, 64, 5);
    ctx.font = '22px ' + SANS; ctx.fillStyle = pal.ink; ctx.globalAlpha = 0.75;
    ctx.fillText(LABEL, 72, H - 74); ctx.fillText(STATUS, 72, H - 42); ctx.globalAlpha = 1;
  }

  function toBlob(canvas) {
    return new Promise(function (res, rej) { canvas.toBlob(function (b) { b ? res(b) : rej(new Error('toBlob falló')); }, 'image/png'); });
  }
  function sha256(buf) {
    return crypto.subtle.digest('SHA-256', buf).then(function (h) { return Array.from(new Uint8Array(h)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join(''); });
  }

  function piece(W, H, draw) {
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d'); ctx.textBaseline = 'alphabetic';
    var texts = draw(ctx) || [];
    return toBlob(c).then(function (blob) {
      return blob.arrayBuffer().then(function (ab) {
        return sha256(ab).then(function (h) { return { blob: blob, url: URL.createObjectURL(blob), width: c.width, height: c.height, bytes: blob.size, sha256: h, texts: texts, mime: 'image/png' }; });
      });
    });
  }

  function renderPackage(proposal, seed) {
    var pal = PALETTES[proposal.product.palette] || PALETTES.urbano;
    var brand = proposal.product.name;
    var angle = proposal.angle.chosen.angle;
    var copy = proposal.copy;
    var base = proposal.product.id + '_' + proposal.format.format;
    if (proposal.format.format === 'carrusel') {
      var W = 1080, H = 1080;
      var cards = copy.cards;
      return Promise.all(cards.map(function (txt, i) {
        return piece(W, H, function (ctx) {
          frame(ctx, W, H, pal, brand + '  ·  ' + (i + 1) + '/3');
          var drawn = [];
          if (i === 0) {
            illustration(ctx, angle, pal, 72, 380, W - 144, 520, seed + i);
            var f = fitText(ctx, txt, W - 144, 3, 92, 48, SERIF, '700'); drawLines(ctx, f, 72, 230, 1.08, SERIF, '700', pal.ink); drawn.push(txt);
          } else if (i === 1) {
            ctx.fillStyle = pal.accent; ctx.fillRect(72, 170, 120, 6);
            var f2 = fitText(ctx, txt, W - 144, 5, 68, 36, SERIF, '400'); var y2 = drawLines(ctx, f2, 72, 270, 1.22, SERIF, '400', pal.ink); drawn.push(txt);
            illustration(ctx, angle, pal, 72, Math.max(y2 + 30, 560), W - 144, 900 - Math.max(y2 + 30, 560), seed + i);
          } else {
            var f3 = fitText(ctx, txt, W - 144, 3, 80, 44, SERIF, '700'); var yEnd = drawLines(ctx, f3, 72, 300, 1.1, SERIF, '700', pal.ink); drawn.push(txt);
            pill(ctx, copy.cta, 72, yEnd + 60, pal); drawn.push(copy.cta);
            var fh = fitText(ctx, copy.headline, W - 144, 2, 40, 28, SANS, '600'); drawLines(ctx, fh, 72, yEnd + 260, 1.2, SANS, '600', pal.ink); drawn.push(copy.headline);
            var fb = fitText(ctx, copy.body, W - 144, 4, 32, 24, SANS, '400'); drawLines(ctx, fb, 72, yEnd + 260 + fh.lines.length * fh.size * 1.2 + 20, 1.3, SANS, '400', pal.ink); drawn.push(copy.body);
          }
          return drawn;
        }).then(function (r) { r.name = base + '_' + (i + 1) + '.png'; return r; });
      }));
    }
    return piece(1080, 1350, function (ctx) {
      var W = 1080, H = 1350;
      frame(ctx, W, H, pal, brand);
      illustration(ctx, angle, pal, 72, 150, W - 144, 470, seed);
      var fh = fitText(ctx, copy.headline, W - 144, 3, 84, 46, SERIF, '700');
      var y = drawLines(ctx, fh, 72, 730, 1.08, SERIF, '700', pal.ink);
      var fb = fitText(ctx, copy.body, W - 144, 4, 40, 28, SANS, '400');
      y = drawLines(ctx, fb, 72, y + 40, 1.32, SANS, '400', pal.ink);
      pill(ctx, copy.cta, 72, Math.min(y + 40, H - 230), pal);
      return [copy.headline, copy.body, copy.cta];
    }).then(function (r) { r.name = base + '.png'; return [r]; });
  }

  root.AAI = root.AAI || {};
  root.AAI.render = { renderPackage: renderPackage, sha256: sha256, PALETTES: PALETTES, LABEL: LABEL, STATUS: STATUS };
})(window);
