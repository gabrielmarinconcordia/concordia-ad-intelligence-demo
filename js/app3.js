/* Concordia Ad Intelligence v1.1 (AAI v0.3) · experiencia de una pantalla, resultado primero.
 * No existe código de publicación ni de gasto. La aprobación es simulada y ligada al hash de la versión. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = { pub: null, priv: null, eco: null, decision: null, current: null, n: 0, pieces: [], video: null };
  var STORE = 'aai_v03_proposals';
  var L = AAI.intel.VALUE_LABEL;
  var TOPIC = { dejar_de_rentar: 'dejar de rentar', construir_a_su_ritmo: 'construir a su ritmo', patrimonio: 'patrimonio', ubicacion: 'ubicación', tamano_lote: 'tamaño del lote',
    solo_informando: 'sólo están informándose', precio_distinto_al_anuncio: 'precio distinto al entendido', lote_no_disponible: 'lote no disponible', hora_vendedor_distinta: 'cambio de hora o asesor',
    forma_pago: 'formas de pago', servicios: 'servicios', topografia: 'topografía' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function load() { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch (e) { return []; } }
  function save(l) { try { localStorage.setItem(STORE, JSON.stringify(l.slice(-40))); } catch (e) { /* sin almacenamiento: la demo sigue */ } }
  function canonical(o) { if (Array.isArray(o)) return '[' + o.map(canonical).join(',') + ']'; if (o && typeof o === 'object') return '{' + Object.keys(o).sort().map(function (k) { return JSON.stringify(k) + ':' + canonical(o[k]); }).join(',') + '}'; return JSON.stringify(o); }
  function mxn(v) { return 'MXN ' + Number(v).toLocaleString('es-MX', { maximumFractionDigits: 0 }); }
  function step(pct, text) { $('bar').style.width = pct + '%'; $('progress').textContent = text; }
  function pause() { return new Promise(function (r) { setTimeout(r, 30); }); }
  function getJSON(u) { return fetch(u, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function kv(el, rows) { $(el).innerHTML = rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join(''); }

  function init() {
    getJSON('data/los_olivos_public.json').then(function (pub) {
      S.pub = pub;
      $('source-line').innerHTML = 'Fuente pública: <a href="' + esc(pub.source_url) + '" rel="noopener noreferrer" target="_blank">ficha del desarrollo</a> · consultada ' + esc(pub.retrieved_at.slice(0, 10));
      return getJSON('data/private_priors.json').then(function (p) { S.priv = p; }).catch(function () { S.priv = null; });   // sólo existe en local
    }).then(function () { renderSources(); }).catch(function (e) { step(0, 'No se pudo cargar la ficha pública: ' + e.message); });
  }

  function renderSources() {
    var rows = [
      ['Información pública del desarrollo', 'real'], ['Versión exacta del anuncio, copy, guion y activos', 'simulado'], ['Precio y oferta vigente', 'pendiente'],
      ['Precalificación (conversación inicial)', 'simulado'], ['Conversación con el vendedor', 'simulado'], ['Inventario y disponibilidad', 'público parcial'],
      ['Compra, cancelación y cobro', 'simulado'], ['Costos y margen', 'simulado'], ['Audiencia y canal', 'simulado'], ['AuditorIA, OmniCanal, 4X', 'futuro']];
    if (S.priv) rows.push(['Evidencia interna (sólo local, privada)', 'privado']);
    $('sources').innerHTML = rows.map(function (r) { return '<div>' + esc(r[0]) + '<span class="tag">' + esc(r[1]) + '</span></div>'; }).join('');
  }

  function generate(isRegen) {
    ['generate', 'regenerate', 'download', 'approve'].forEach(function (b) { $(b).disabled = true; });
    var variant = isRegen ? S.n : 0, seed = 1000 + Math.floor(Math.random() * 90000);
    var d, cr, tg, pieces = [], vid = null;
    step(8, 'Analizando qué atrae compradores…');
    return pause().then(function () {
      S.eco = S.eco || AAI.sim.generate({ as_of: S.pub.as_of });
      d = AAI.intel.decide(S.eco, { as_of: S.pub.as_of });
      if (isRegen && variant % 2 === 1) {           // alternativa a probar: segunda mejor narrativa por ventas
        var alt = d.effects.narrative.values[1];
        if (alt) { d = Object.assign({}, d, { choice: Object.assign({}, d.choice, { narrative: alt.value }), exploring: alt.value }); }
      }
      step(28, 'Comparando conversaciones y ventas…'); return pause();
    }).then(function () {
      cr = AAI.creative.build(d, S.pub, variant); tg = AAI.creative.targeting(d, S.pub);
      step(46, 'Diseñando propuesta…');
      var media = (S.pub.media || []).filter(function (m) { return m.usable_in_ads; });
      return AAI.render3.carousel(cr, S.pub.name, seed, media).then(function (ps) { pieces = ps; return AAI.render3.cover(cr, S.pub.name, seed, media); })
        .then(function (c) { pieces.push(c); step(62, 'Produciendo video vertical…');
          return AAI.render3.video(cr, S.pub.name, seed, media, function (p) { step(62 + Math.round(p * 28), 'Produciendo video vertical… ' + Math.round(p * 100) + ' %'); }); });
    }).then(function (v) {
      vid = v.blocked ? null : v;
      step(94, 'Estimando inversión…');
      var texts = [].concat.apply([], pieces.map(function (p) { return p.texts; })).concat(vid ? vid.texts : []);
      var gateFacts = { facts: (S.pub.facts || []).filter(function (f) { return f.usable_in_ads; }).map(function (f) { return { id: f.id, text: f.text, field: f.field, value: f.value, source: f.source, valid_to: '2099-12-31', official_for_demo: true }; }) };
      var g = AAI.engine.gate(gateFacts, { headline: cr.piece_headline, body: cr.publication_copy, cta: cr.cta, cards: cr.slides.map(function (s) { return s.text; }), script: cr.video_script.map(function (s) { return s.on_screen; }) },
        null, {});
      var gRendered = AAI.engine.gate(gateFacts, { headline: '', body: '', cta: '' }, texts.filter(function (t) { return t && !/^\d \/ 3$/.test(t); }), {});
      var blocks = g.reasons.concat(gRendered.reasons.filter(function (x) { return x.indexOf('no contiene') < 0; }));
      var list = load();
      var rec = { version: list.length + 1, created_at: new Date().toISOString(), concept: cr.concept, choice: d.choice, exploring: d.exploring || null,
                  budget: { total_mxn: d.budget.total_mxn, daily_mxn: d.budget.daily_mxn, days: d.budget.days, status: d.budget.status },
                  files: pieces.concat(vid ? [vid] : []).map(function (p) { return { name: p.name, sha256: p.sha256, width: p.width, height: p.height, bytes: p.bytes, mime: p.mime }; }),
                  copy: cr.publication_copy, gate: blocks.length ? 'BLOQUEADO' : 'REVISABLE', status: 'PENDIENTE_APROBACION', approval: null, publish: 'DESHABILITADO', spend: 'DESHABILITADO' };
      return AAI.render3.sha256(new TextEncoder().encode(canonical(rec))).then(function (h) {
        rec.hash = h; list.push(rec); save(list);
        S.current = { rec: rec, decision: d, creative: cr, targeting: tg, gate: blocks, video: vid, videoBlocked: v.blocked || null, seed: seed };
        S.pieces = pieces; S.n = variant + 1;
        show(); step(100, 'Propuesta ' + rec.version + ' lista.');
      });
    }).catch(function (e) { step(0, 'No se pudo generar: ' + e.message + '. No se publicó ni gastó nada.'); if (window.console) console.error(e); })
      .then(function () { ['generate', 'regenerate', 'download'].forEach(function (b) { $(b).disabled = false; });
        $('approve').disabled = !(S.current && !S.current.gate.length); document.documentElement.setAttribute('data-last', S.current ? S.current.rec.hash : 'error'); });
  }

  function view(i) {
    var all = (S.current.video ? [S.current.video] : []).concat(S.pieces);
    var p = all[i], box = $('viewer');
    box.innerHTML = '';
    if (p.kind === 'video') { var v = document.createElement('video'); v.src = p.url; v.controls = true; v.muted = true; v.playsInline = true; v.loop = true; v.autoplay = true; v.setAttribute('aria-label', 'Video vertical de la propuesta'); box.appendChild(v); }
    else { var im = document.createElement('img'); im.className = 'main'; im.src = p.url; im.alt = 'Pieza ' + (i + 1) + ' de la propuesta'; box.appendChild(im); }
    Array.prototype.forEach.call($('thumbs').children, function (b, k) { b.setAttribute('aria-pressed', k === i ? 'true' : 'false'); });
  }

  function show() {
    var c = S.current, d = c.decision, cr = c.creative, tg = c.targeting, b = d.budget;
    $('result').hidden = false; $('why').hidden = false;
    var all = (c.video ? [c.video] : []).concat(S.pieces);
    $('thumbs').innerHTML = '';
    all.forEach(function (p, i) {
      var bt = document.createElement('button'); bt.type = 'button'; bt.setAttribute('aria-label', p.kind === 'video' ? 'Ver video' : 'Ver pieza ' + (i + 1));
      var im = document.createElement('img'); im.alt = ''; im.src = p.kind === 'video' ? S.pieces[S.pieces.length - 1].url : p.url; bt.appendChild(im);
      bt.onclick = function () { view(i); }; $('thumbs').appendChild(bt);
    });
    view(0);
    var credit = (S.pub.media || [])[0];
    $('visual-note').textContent = (S.pieces[0].photo ? (credit ? credit.credit : 'Fotografía aérea oficial del desarrollo') + '.' : 'Ilustración conceptual original: las fotografías oficiales no estuvieron disponibles en este navegador.') +
      (c.video ? ' Video vertical de ' + c.video.seconds + ' s, sin audio.' : ' Video no disponible en este navegador: se entrega carrusel.');
    $('proposal-title').textContent = 'Propuesta ' + c.rec.version + ' · ' + cr.concept + (d.exploring ? ' (alternativa a probar)' : '');
    $('copy').value = cr.publication_copy;
    $('copy-note').textContent = c.gate.length ? 'Bloqueado por revisión de afirmaciones: ' + c.gate.join(' · ') : 'Sin precios, plazos ni distancias: no hay oferta oficial vigente publicada. Afirmaciones revisadas contra la ficha pública.';
    $('status').textContent = 'Pendiente de aprobación · Sin gasto'; $('status-dot').className = 'dot';
    $('budget-total').textContent = mxn(b.total_mxn);
    kv('budget-kv', [['Duración', b.days + ' días'], ['Diario', mxn(b.daily_mxn)], ['Estado', 'Pendiente de aprobación · Sin gasto']]);
    kv('targeting', [['Audiencia', tg.audience], ['Zona', tg.geography], ['Destino', tg.destination], ['Categoría', 'Vivienda: sin filtros por edad ni género']]);
    var drivers = cr.drivers_used.map(function (t) { return TOPIC[t] || t; }), fr = cr.frictions_addressed.map(function (t) { return TOPIC[t] || t; });
    var bestFmt = L[d.choice.format] || d.choice.format, bestVis = L[d.choice.visual] || d.choice.visual;
    $('r-copy').textContent = 'En los compradores simulados aparecen más «' + drivers.slice(0, 2).join('» y «') + '»; el mensaje parte de ahí y responde a ' + (fr[0] ? '«' + fr[0] + '»' : 'las dudas frecuentes') + ', una duda común entre quienes no compraron.';
    $('r-media').textContent = 'En la simulación, ' + bestFmt.toLowerCase() + ' con ' + bestVis.toLowerCase() + ' generó más ventas netas por peso invertido; ' + (S.pieces[0].photo ? 'por eso la pieza usa tomas aéreas reales del terreno, sin personas.' : 'se usa ilustración porque las fotografías oficiales no cargaron.');
    $('r-aud').textContent = 'Un público amplio, sin exclusiones, hacia ' + tg.destination.charAt(0).toLowerCase() + tg.destination.slice(1) + ' vendió más que la segmentación por intereses en la simulación; además, la categoría de vivienda no permite filtrar por edad o género.';
    $('r-budget').textContent = mxn(b.total_mxn) + ' en ' + b.days + ' días es el menor monto con ' + Math.round(b.p_at_least_one_sale * 100) + ' % de probabilidad de al menos una venta en el escenario simulado: sirve para aprender antes de ampliar.';
    var leader = d.versions.filter(function (v) { return v.id === d.citas_leader.id; })[0];
    $('uncertainty').textContent = 'Incertidumbre: señales simuladas con confianza ' + d.confidence + '. La versión con más citas (' + leader.name + ') tuvo ' + leader.ventas_netas + ' ventas netas; por eso se decide por ventas, no por citas.';
    $('decision-line').textContent = 'La aprobación es simulada: no publica, no gasta y se invalida si la propuesta cambia.';
  }

  function approve() {
    var c = S.current; if (!c || c.gate.length) return;
    var list = load(); list.forEach(function (r) { if (r.hash === c.rec.hash) r.approval = { simulated: true, at: new Date().toISOString(), hash: r.hash, effects: 'ninguno' }; }); save(list);
    c.rec.approval = { simulated: true };
    $('status').textContent = 'Aprobación simulada registrada · Sin gasto ni publicación'; $('status-dot').className = 'dot ok';
    $('decision-line').textContent = 'Aprobación simulada de la propuesta ' + c.rec.version + '. Generar otra propuesta la invalida.';
  }

  function download() {
    var c = S.current; if (!c) return;
    var enc = new TextEncoder(), files = [];
    var parts = S.pieces.concat(c.video ? [c.video] : []);
    return Promise.all(parts.map(function (p) { return p.blob.arrayBuffer().then(function (ab) { files.push({ name: 'piezas/' + p.name, data: new Uint8Array(ab) }); }); })).then(function () {
      var d = c.decision, cr = c.creative;
      files.push({ name: 'copy.txt', data: enc.encode(cr.publication_copy + '\n\nTexto en pieza: ' + cr.piece_headline + '\nCTA: ' + cr.cta + '\n') });
      files.push({ name: 'configuracion_propuesta.json', data: enc.encode(JSON.stringify({ estado: 'PENDIENTE_APROBACION · SIN GASTO · PUBLICACIÓN DESHABILITADA', inversion: { total_mxn: d.budget.total_mxn, diario_mxn: d.budget.daily_mxn, dias: d.budget.days },
        audiencia: c.targeting, formato: d.choice.format, narrativa: d.choice.narrative }, null, 1)) });
      files.push({ name: 'razones.txt', data: enc.encode(['Copy: ' + $('r-copy').textContent, 'Multimedia: ' + $('r-media').textContent, 'Audiencia: ' + $('r-aud').textContent, 'Presupuesto: ' + $('r-budget').textContent, $('uncertainty').textContent].join('\n') + '\n') });
      var detail = { aviso: 'Detalle técnico. Datos de aprendizaje SIMULADOS (ficticios). Información del desarrollo: fuente pública.', version_publica: 'v1.1', version_tecnica: 'AAI v0.3', propuesta: c.rec,
        modo: 'reglas + simulación (sin LLM)', decision: { objetivo: d.objective, as_of: d.as_of, madurez_dias: d.maturity_days, confianza: d.confidence, ranking_ventas: d.ranking_by_sales, ranking_citas: d.ranking_by_citas,
          mejor_solo_atribucion_directa: d.direct_only_best, versiones: d.versions, efectos_por_atributo: d.effects, senales_conversacion: d.signals, presupuesto: d.budget, explorando: d.exploring || null },
        creativo: cr, revision_afirmaciones: c.gate.length ? c.gate : 'sin bloqueos', video: c.video ? { mime: c.video.mime, segundos: c.video.seconds, audio: c.video.audio } : { bloqueado: c.videoBlocked },
        ficha_publica: { fuente: S.pub.source_url, consultada: S.pub.retrieved_at, hechos_usados: cr.claims_used, excluidos: cr.excluded_claims } };
      files.push({ name: 'detalle_tecnico.json', data: enc.encode(JSON.stringify(detail, null, 1)) });
      files.push({ name: 'LEEME.txt', data: enc.encode('Concordia Ad Intelligence v1.1 · propuesta ' + c.rec.version + '\nPENDIENTE DE APROBACIÓN · SIN GASTO · PUBLICACIÓN DESHABILITADA.\nAprendizaje comercial SIMULADO; información del desarrollo de fuente pública.\n') });
      return Promise.all(files.map(function (f) { return AAI.render3.sha256(f.data).then(function (h) { return { path: f.name, sha256: h, bytes: f.data.length }; }); }));
    }).then(function (man) {
      files.push({ name: 'manifest.json', data: enc.encode(JSON.stringify({ propuesta: c.rec.version, hash: c.rec.hash, archivos: man }, null, 1)) });
      var a = document.createElement('a'); a.href = URL.createObjectURL(AAI.zip.build(files)); a.download = 'propuesta_los_olivos_' + c.rec.version + '.zip';
      document.body.appendChild(a); a.click(); a.remove();
    });
  }

  $('generate').addEventListener('click', function () { generate(false); });
  $('regenerate').addEventListener('click', function () { generate(true); });
  $('approve').addEventListener('click', approve);
  $('download').addEventListener('click', download);
  ['regenerate', 'download', 'approve'].forEach(function (b) { $(b).disabled = true; });
  window.AAI.app3 = { state: S, generate: generate };
  init();
})();
