/* AAI v0.2 · Interfaz de una pantalla. Sin publicación ni gasto: no existe código para ello. */
(function () {
  'use strict';
  var E = AAI.engine, R = AAI.render;
  var $ = function (id) { return document.getElementById(id); };
  var state = { bundle: null, current: null, pieces: [], llm: null, variant: {} };
  var STORE = 'aai_v02_proposals';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function load() { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch (e) { return []; } }
  function save(list) { try { localStorage.setItem(STORE, JSON.stringify(list.slice(-50))); } catch (e) { /* almacenamiento no disponible: la demo sigue */ } }
  function canonical(o) { if (Array.isArray(o)) return '[' + o.map(canonical).join(',') + ']'; if (o && typeof o === 'object') return '{' + Object.keys(o).sort().map(function (k) { return JSON.stringify(k) + ':' + canonical(o[k]); }).join(',') + '}'; return JSON.stringify(o); }
  function sha(text) { return R.sha256(new TextEncoder().encode(text)); }
  function tick() { return new Promise(function (r) { setTimeout(r, 16); }); } // cede el hilo para repintar el avance
  function progress(pct, text) { $('bar-fill').style.width = pct + '%'; $('progress-text').textContent = text; }
  function fmtMXN(v) { return 'MXN ' + Number(v).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }

  function fetchJSON(url) { return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }

  function init() {
    fetchJSON('data/public_evidence.json').then(function (pub) {
      return fetchJSON('data/private_evidence.json').then(function (priv) {
        // Sólo en servidor local (start.sh). En GitHub Pages este archivo no existe.
        priv.products = priv.products.concat(pub.products.map(function (p) { return Object.assign({}, p, { name: p.name + ' (sintético)' }); }));
        priv.format_benchmark = priv.format_benchmark || pub.format_benchmark;
        return priv;
      }).catch(function () { return pub; });
    }).then(function (bundle) {
      state.bundle = bundle;
      var sel = $('product');
      bundle.products.forEach(function (p) { var o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o); });
      $('footer-data').textContent = 'Datos: ' + bundle.label + ' · corte ' + bundle.cut;
      return fetchJSON('api/llm/status').then(function (s) { state.llm = s && s.enabled ? s : null; }).catch(function () { state.llm = null; });
    }).then(function () {
      $('footer-mode').textContent = state.llm ? 'Modo: LLM local autorizado (' + state.llm.model + ') con respaldo por reglas' : 'Modo: reglas deterministas (sin LLM)';
      renderHistory();
    }).catch(function (e) { progress(0, 'No se pudo cargar la evidencia: ' + e.message); });
  }

  function readConfig() {
    return { days: parseInt($('cfg-days').value, 10) || 7, angle: $('cfg-angle').value, format: $('cfg-format').value,
             scenarios: { conservador: parseFloat($('cfg-f-cons').value) || 0.75, base: 1.0, ampliado: parseFloat($('cfg-f-amp').value) || 1.5 } };
  }

  function llmSuggest(proposal) {
    if (!state.llm) return Promise.resolve(null);
    var payload = { angle: proposal.angle.chosen.angle, angle_label: proposal.angle.chosen.label, product: proposal.product.name,
                    format: proposal.format.format, facts: (state.bundle.products.filter(function (p) { return p.id === proposal.product.id; })[0].facts || []).map(function (f) { return f.text; }),
                    rules_copy: { headline: proposal.copy.headline, body: proposal.copy.body, cta: proposal.copy.cta, cards: proposal.copy.cards } };
    return fetch('api/llm/copy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); }).catch(function (e) { return { error: String(e) }; });
  }

  function generate(variantDelta, edits) {
    var pid = $('product').value;
    var cfg = readConfig();
    var key = pid;
    state.variant[key] = (state.variant[key] || 0) + (variantDelta || 0);
    var btns = ['generate', 'regenerate', 'download', 'approve', 'reject', 'apply-edit'];
    btns.forEach(function (b) { $(b).disabled = true; });
    var proposal, product = state.bundle.products.filter(function (p) { return p.id === pid; })[0], pieces, gate, llmMeta = null;
    progress(8, '1/7 Leyendo evidencia de ' + product.name + '…');
    return tick().then(function () {
      proposal = E.propose(state.bundle, pid, cfg, { variantIndex: state.variant[key] });
      if (edits) proposal = E.applyCopyEdit(proposal, edits);
      progress(22, '2/7 Comparando ángulos: elegido «' + proposal.angle.chosen.label + '»'); return tick();
    }).then(function () {
      progress(36, '3/7 Formato: ' + proposal.format.format); return tick();
    }).then(function () {
      progress(50, '4/7 Redactando copy' + (state.llm && !edits ? ' (LLM local, con filtro)…' : ' (reglas)…'));
      return edits ? null : llmSuggest(proposal);
    }).then(function (sug) {
      if (sug) {
        llmMeta = { model: sug.model || null, usage: sug.usage || null, cost_usd: sug.cost_usd != null ? sug.cost_usd : null, error: sug.error || null, accepted: false };
        if (sug.copy && !sug.error) {
          var cand = E.applyCopyEdit(proposal, sug.copy);
          var g = E.gate(product, cand.copy, null, cfg);
          if (g.result === 'REVISABLE') { proposal = cand; proposal.copy.source = 'llm:' + (sug.model || 'desconocido'); llmMeta.accepted = true; }
          else llmMeta.rejected_by_gate = g.reasons;
        }
        proposal.engine.llm_attempt = llmMeta;
      }
      progress(66, '5/7 Generando pieza ' + proposal.format.format + ' (PNG)…'); return tick();
    }).then(function () {
      var seed = Date.now() % 100000;
      proposal.render_seed = seed;
      return R.renderPackage(proposal, seed);
    }).then(function (ps) {
      pieces = ps;
      progress(84, '6/7 Verificando afirmaciones en copy y pieza renderizada…');
      var texts = [].concat.apply([], ps.map(function (x) { return x.texts; }));
      gate = E.gate(product, proposal.copy, texts, cfg);
      proposal.gate = gate;
      return tick();
    }).then(function () {
      progress(94, '7/7 Calculando presupuesto y registrando versión…');
      var list = load();
      var prev = list.filter(function (r) { return r.product_id === pid; });
      var record = {
        id: null, version: prev.length + 1, product_id: pid, created_at: new Date().toISOString(),
        engine: proposal.engine, bundle: proposal.bundle, config: proposal.config,
        evidence_refs: proposal.evidence.items.map(function (i) { return i.ref; }), gaps: proposal.evidence.gaps,
        angle: proposal.angle.chosen.angle, format: proposal.format.format, copy: proposal.copy, gate: { result: gate.result, reasons: gate.reasons },
        budget: { status: proposal.budget.primary.status, days: proposal.budget.primary.days, base_total_mxn: proposal.budget.primary.scenarios.base.total_mxn },
        files: pieces.map(function (p) { return { name: p.name, sha256: p.sha256, width: p.width, height: p.height, bytes: p.bytes }; }),
        status: gate.result === 'REVISABLE' ? 'PENDIENTE_APROBACION' : 'BLOQUEADA_FILTRO_CALIDAD', publish: 'DESHABILITADO', decision: null
      };
      return sha(canonical(record)).then(function (h) {
        record.hash = h; record.id = 'prop_' + h.slice(0, 10);
        list.push(record); save(list);
        proposal.record = record; state.current = proposal; state.pieces = pieces;
        progress(100, 'Listo: ' + record.id + ' · versión ' + record.version + ' · ' + (gate.result === 'REVISABLE' ? 'pendiente de aprobación' : 'bloqueada por filtro de calidad'));
        show();
      });
    }).catch(function (e) {
      progress(0, 'Error: ' + e.message + ' (no se publicó ni gastó nada)');
      if (window.console) console.error(e);
    }).then(function () {
      ['generate', 'regenerate', 'download'].forEach(function (b) { $(b).disabled = false; });
      var ok = state.current && state.current.gate.result === 'REVISABLE';
      $('approve').disabled = !ok; $('reject').disabled = !state.current;
      document.documentElement.setAttribute('data-last-result', state.current ? state.current.record.id : 'error');
    });
  }

  function li(arr) { return '<ul>' + arr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
  function whyBlock(j) {
    return '<p><strong>' + esc(j.decision) + '</strong></p><h4>Datos</h4>' + li(j.data) + '<h4>Razones</h4>' + li(j.reasons) +
      '<h4>Contraevidencia y alternativas</h4>' + li(j.counter_evidence) + '<p><strong>Confianza:</strong> ' + esc(j.confidence) + '</p><h4>Datos que mejorarían la decisión</h4>' + li(j.next_data);
  }

  function show() {
    var p = state.current, rec = p.record;
    $('result').hidden = false;
    var box = $('pieces'); box.innerHTML = '';
    state.pieces.forEach(function (pc) {
      var fig = document.createElement('figure');
      var img = document.createElement('img'); img.src = pc.url; img.alt = 'Pieza ' + pc.name; img.width = pc.width; img.height = pc.height;
      var cap = document.createElement('figcaption'); cap.textContent = pc.name + ' · ' + pc.width + '×' + pc.height + ' · ' + Math.round(pc.bytes / 1024) + ' KB';
      fig.appendChild(img); fig.appendChild(cap); box.appendChild(fig);
    });
    box.className = 'pieces ' + (state.pieces.length > 1 ? 'carousel' : 'single');
    $('piece-meta').textContent = R.LABEL + '. Render tipográfico generado en tu navegador, no video ni imagen de IA generativa.';
    $('status-badge').textContent = rec.status === 'PENDIENTE_APROBACION' ? 'Pendiente de aprobación' : 'Bloqueada por filtro de calidad';
    $('gate-badge').textContent = 'Filtro: ' + p.gate.result; $('gate-badge').className = 'badge ' + (p.gate.result === 'REVISABLE' ? 'good' : 'bad');
    $('version-line').textContent = rec.id + ' · v' + rec.version + ' · ' + new Date(rec.created_at).toLocaleString('es-MX') + ' · copy: ' + p.copy.source;
    $('copy-headline').value = p.copy.headline; $('copy-body').value = p.copy.body; $('copy-cta').value = p.copy.cta;
    var cards = $('copy-cards'); cards.innerHTML = '';
    (p.copy.cards || []).forEach(function (c, i) {
      var l = document.createElement('label'); l.className = 'field';
      l.innerHTML = '<span>Tarjeta ' + (i + 1) + '</span>'; var inp = document.createElement('input'); inp.value = c; inp.className = 'card-input'; inp.maxLength = 120;
      l.appendChild(inp); cards.appendChild(l);
    });
    $('apply-edit').disabled = true;
    document.querySelectorAll('#copy-headline,#copy-body,#copy-cta,.card-input').forEach(function (el) { el.oninput = function () { $('apply-edit').disabled = false; $('decision-line').textContent = 'Copy modificado: aplica cambios para generar una nueva versión (invalida cualquier aprobación previa).'; }; });
    $('gate-reasons').textContent = p.gate.reasons.length ? 'Bloqueos: ' + p.gate.reasons.join(' · ') : p.gate.policy;
    var b = p.budget.primary;
    var rows = Object.keys(b.scenarios).map(function (k) {
      var s = b.scenarios[k];
      return '<tr><td>' + esc(k) + ' ×' + s.factor + '</td><td>' + fmtMXN(s.daily_mxn) + '</td><td><strong>' + fmtMXN(s.total_mxn) + '</strong></td><td>' +
        (s.visits_expected != null ? s.visits_expected + ' <span class="muted">(' + s.visits_range[0] + '–' + s.visits_range[1] + ')</span>' : '—') + '</td></tr>';
    }).join('');
    $('budget').innerHTML = '<p class="status-chip">' + esc(b.status) + ' · ejecución ' + esc(b.execution) + (b.provisional ? ' · PROVISIONAL' : '') + '</p>' +
      '<table><thead><tr><th>Escenario</th><th>Diario</th><th>Total ' + b.days + ' d</th><th>Visitas esperadas*</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="small"><strong>Fórmula:</strong> ' + esc(b.formula) + '</p>' +
      '<p class="small muted">Base: ' + esc(b.basis_label) + ' · ' + esc(b.source.label) + ' · ' + esc(b.source.source) + ' · corte ' + esc(b.source.cut) + ' · ' + esc(b.source.epistemic) + '</p>' +
      '<p class="small muted">* Escenario descriptivo con intervalo; no garantiza visitas ni ventas. Sin margen no se estima rentabilidad.</p>' +
      p.budget.alternatives.map(function (a) { return '<p class="small muted">Corte alterno no combinado (' + esc(a.source.source) + '): base ' + fmtMXN(a.scenarios.base.total_mxn) + ' en ' + a.days + ' días.</p>'; }).join('');
    var J = p.justification;
    $('why-copy').innerHTML = whyBlock(J.copy); $('why-media').innerHTML = whyBlock(J.multimedia); $('why-budget').innerHTML = whyBlock(J.presupuesto);
    $('evidence').innerHTML = '<p class="small">' + esc(p.bundle.label) + '</p><h4>Evidencia usada</h4>' + li(p.evidence.items.map(function (i) { return '[' + i.epistemic + '] ' + i.label + ' — ' + i.source; })) +
      '<h4>Brechas</h4>' + li(p.evidence.gaps) + '<h4>Ángulos comparados</h4>' + li(p.angle.rows.map(function (r) { return r.label + ': ' + r.score + ' · incertidumbre ' + r.uncertainty + ' · ' + r.support_note; })) +
      '<p class="small muted">' + esc(p.angle.formula) + '</p>' +
      (p.engine.llm_attempt ? '<p class="small">LLM: ' + esc(JSON.stringify(p.engine.llm_attempt)) + '</p>' : '<p class="small">Generación de copy por reglas (sin LLM).</p>');
    $('decision-line').textContent = 'Aprobación local simulada: no publica ni gasta. Cualquier cambio crea una nueva versión.';
    renderHistory();
  }

  function renderHistory() {
    var list = load().slice().reverse().slice(0, 12);
    $('history').innerHTML = list.length ? '<table><thead><tr><th>ID</th><th>Producto</th><th>v</th><th>Ángulo</th><th>Formato</th><th>Estado</th><th>Hash</th></tr></thead><tbody>' +
      list.map(function (r) { return '<tr><td>' + esc(r.id) + '</td><td>' + esc(r.product_id) + '</td><td>' + r.version + '</td><td>' + esc(r.angle) + '</td><td>' + esc(r.format) + '</td><td>' + esc(r.decision ? r.decision.decision + ' (local)' : r.status) + '</td><td><code>' + esc(r.hash.slice(0, 12)) + '</code></td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted small">Sin propuestas aún.</p>';
  }

  function decide(decision) {
    var rec = state.current && state.current.record; if (!rec) return;
    if (decision === 'APROBADA' && state.current.gate.result !== 'REVISABLE') return;
    var list = load();
    list.forEach(function (r) { if (r.id === rec.id && r.hash === rec.hash) r.decision = { decision: decision, at: new Date().toISOString(), version: rec.version, hash: rec.hash, effects: 'ninguno (simulada)' }; });
    save(list); rec.decision = { decision: decision };
    $('status-badge').textContent = decision === 'APROBADA' ? 'Aprobada localmente (simulada)' : 'Rechazada localmente';
    $('decision-line').textContent = decision + ' para ' + rec.id + ' v' + rec.version + ' (hash ' + rec.hash.slice(0, 12) + '). Sin publicación ni gasto; una nueva versión invalida esta decisión.';
    renderHistory();
  }

  function download() {
    var p = state.current; if (!p) return;
    var enc = new TextEncoder(), files = [];
    var add = function (name, u8) { files.push({ name: name, data: u8 }); };
    return Promise.all(state.pieces.map(function (pc) { return pc.blob.arrayBuffer().then(function (ab) { add('piezas/' + pc.name, new Uint8Array(ab)); }); })).then(function () {
      var c = p.copy;
      add('copy.txt', enc.encode('Titular: ' + c.headline + '\nTexto: ' + c.body + '\nCTA: ' + c.cta + (c.cards ? '\n' + c.cards.map(function (x, i) { return 'Tarjeta ' + (i + 1) + ': ' + x; }).join('\n') : '') + '\n'));
      var J = p.justification, md = '# Justificación · ' + p.record.id + ' v' + p.record.version + '\n\nEstado: ' + p.record.status + ' · Publicación: DESHABILITADA · Gasto: DESHABILITADO\nMotor: ' + p.engine.mode + ' (' + p.engine.version + ')\nDatos: ' + p.bundle.label + '\n\n';
      [['Copy', J.copy], ['Multimedia', J.multimedia], ['Presupuesto', J.presupuesto]].forEach(function (s) {
        md += '## ' + s[0] + '\n\n**' + s[1].decision + '**\n\n### Datos\n' + s[1].data.map(function (x) { return '- ' + x; }).join('\n') + '\n\n### Razones\n' + s[1].reasons.map(function (x) { return '- ' + x; }).join('\n') +
          '\n\n### Contraevidencia\n' + s[1].counter_evidence.map(function (x) { return '- ' + x; }).join('\n') + '\n\nConfianza: ' + s[1].confidence + '\n\n### Próximos datos\n' + s[1].next_data.map(function (x) { return '- ' + x; }).join('\n') + '\n\n';
      });
      md += '## Brechas\n' + p.evidence.gaps.map(function (x) { return '- ' + x; }).join('\n') + '\n';
      add('justificacion.md', enc.encode(md));
      add('presupuesto.json', enc.encode(JSON.stringify(p.budget, null, 1)));
      var prop = JSON.parse(JSON.stringify(p)); delete prop.record.decision;
      add('propuesta.json', enc.encode(JSON.stringify(prop, null, 1)));
      add('LEEME.txt', enc.encode('Paquete de propuesta publicitaria generado por Concordia · Autonomous Ad Intelligence v1.0 (AAI técnico v0.2).\nPROPUESTA PENDIENTE DE APROBACIÓN. No es un anuncio aprobado ni publicado. Publicación y gasto deshabilitados.\n' + R.LABEL + '.\nDatos: ' + p.bundle.label + '\n'));
      return Promise.all(files.map(function (f) { return R.sha256(f.data).then(function (h) { return { path: f.name, sha256: h, bytes: f.data.length }; }); }));
    }).then(function (man) {
      files.push({ name: 'manifest.json', data: enc.encode(JSON.stringify({ proposal_id: p.record.id, version: p.record.version, proposal_hash: p.record.hash, created_at: p.record.created_at, files: man }, null, 1)) });
      var blob = AAI.zip.build(files);
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = p.record.id + '_v' + p.record.version + '.zip';
      document.body.appendChild(a); a.click(); a.remove();
    });
  }

  $('generate').addEventListener('click', function () { generate(0); });
  $('regenerate').addEventListener('click', function () { generate(1); });
  $('apply-edit').addEventListener('click', function () {
    var cards = Array.prototype.map.call(document.querySelectorAll('.card-input'), function (x) { return x.value; });
    generate(0, { headline: $('copy-headline').value, body: $('copy-body').value, cta: $('copy-cta').value, cards: cards.length ? cards : null });
  });
  $('approve').addEventListener('click', function () { decide('APROBADA'); });
  $('reject').addEventListener('click', function () { decide('RECHAZADA'); });
  $('download').addEventListener('click', download);
  ['regenerate', 'download', 'approve', 'reject'].forEach(function (b) { $(b).disabled = true; });
  window.AAI.app = { generate: generate, download: download, state: state };
  init();
})();
