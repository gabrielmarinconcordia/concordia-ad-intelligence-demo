/* AAI v0.2 · Motor de propuestas (navegador). Lógica pura, sin DOM.
 * Modo: REGLAS DETERMINISTAS basadas en evidencia (no LLM). Si un adaptador LLM local
 * autorizado responde, su texto es SUGERENCIA y pasa por el mismo Quality Gate.
 * Publicación y gasto: inexistentes en este código. */
(function (root) {
  'use strict';
  var ENGINE_VERSION = 'aai-0.2.0';
  var DEMO_VERSION = 'v1.0';

  var ANGLES = {
    patrimonio: { label: 'Patrimonio', topic: 'patrimonio', utility: 0.7, needs: null },
    compatibilidad_geografica: { label: 'Compatibilidad geográfica', topic: 'ubicacion', utility: 1.0, needs: 'location' },
    topografia: { label: 'Topografía', topic: 'topografia', utility: 0.9, needs: 'topography' },
    viabilidad_economica: { label: 'Viabilidad económica', topic: 'forma_pago', utility: 0.9, needs: 'offer' }
  };

  var DEFAULT_CONFIG = {
    days: 7, objective: 'visitas', format: 'auto', angle: 'auto', rounding_mxn: 1,
    scenarios: { conservador: 0.75, base: 1.0, ampliado: 1.5 }, today: null
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function factsBy(p, prefix) { return (p.facts || []).filter(function (f) { return f.field.indexOf(prefix) === 0; }); }
  function shortName(p) { return p.short || p.name; }
  function todayISO(cfg) { return (cfg && cfg.today) || new Date().toISOString().slice(0, 10); }

  /* ---------- 1. Evidencia ---------- */
  function summarizeEvidence(bundle, p) {
    var items = [];
    var gaps = [];
    if (p.history) items.push({ kind: 'historial', ref: 'history', label: p.history.label, source: p.history.source, epistemic: p.history.epistemic, cut: p.history.cut });
    else gaps.push('Sin historial de gasto/resultados del producto: presupuesto provisional por benchmark comparable.');
    if (p.history_alt) items.push({ kind: 'historial', ref: 'history_alt', label: p.history_alt.label, source: p.history_alt.source, epistemic: p.history_alt.epistemic, cut: p.history_alt.cut });
    Object.keys(p.signals || {}).forEach(function (k) {
      var s = p.signals[k];
      items.push({ kind: 'señal', ref: 'signals.' + k, label: k + ': ' + s.count + ' de ' + s.n + ' (' + s.kind + ')', source: (p.history || {}).source || bundle.label, epistemic: p.epistemic === 'sintetico' ? 'sintetico' : 'observado' });
    });
    (p.facts || []).forEach(function (f) { items.push({ kind: 'hecho', ref: f.id, label: f.text, source: f.source, epistemic: f.epistemic }); });
    (p.omitted_conflicts || []).forEach(function (c) { gaps.push('Omitido por contradicción: ' + c.field + ' (' + c.values.join(' vs ') + ').'); });
    if (!(p.facts || []).some(function (f) { return f.field.indexOf('offer.') === 0; })) gaps.push('Sin oferta comercial oficial vigente: el copy no menciona precio, enganche ni financiamiento.');
    if (!(p.assets || []).length) gaps.push('Sin activos visuales autorizados: se genera concepto gráfico original (no fotografía del desarrollo).');
    return { items: items, gaps: gaps, bundle: bundle.bundle, bundle_label: bundle.label, cut: bundle.cut };
  }

  /* ---------- 2. Selección de ángulo ---------- */
  function scoreAngles(p, cfg) {
    var rows = Object.keys(ANGLES).map(function (key) {
      var a = ANGLES[key];
      var s = (p.signals || {})[a.topic];
      var strength = s && s.n ? s.count / s.n : 0;
      var loss = (p.loss_reasons || {})[a.topic] || 0;
      var lossBoost = Math.min(0.3, loss * 0.1);
      var support = 1, supportNote = 'no requiere dato comercial';
      if (a.needs === 'location') {
        var loc = factsBy(p, 'location');
        support = loc.length ? 1 : 0.8; supportNote = loc.length ? 'ubicación oficial disponible' : 'sin dato de ubicación verificado: CTA a ubicación oficial, sin distancias';
      } else if (a.needs === 'topography') {
        var t = factsBy(p, 'topography');
        support = t.length ? 1 : 0.6; supportNote = t.length ? 'topografía documentada' : 'sin topografía documentada';
      } else if (a.needs === 'offer') {
        var o = factsBy(p, 'offer.');
        support = o.length ? 1 : 0.35; supportNote = o.length ? 'oferta vigente documentada' : 'sin oferta oficial: no se pueden mencionar montos';
      }
      var n = s ? s.n : 0;
      var score = (0.15 + 0.6 * strength + lossBoost) * a.utility * support;
      return { angle: key, label: a.label, score: Math.round(score * 1000) / 1000, strength: strength, signal: s || null,
               loss_reasons: loss, support: support, support_note: supportNote, utility: a.utility,
               uncertainty: n === 0 ? 'sin evidencia' : (n < 30 ? 'alta (n=' + n + ')' : 'media (n=' + n + ')') };
    }).sort(function (x, y) { return y.score - x.score || (x.angle < y.angle ? -1 : 1); });
    var chosen = rows[0];
    if (cfg.angle && cfg.angle !== 'auto') chosen = rows.filter(function (r) { return r.angle === cfg.angle; })[0] || rows[0];
    var discarded = rows.filter(function (r) { return r !== chosen; }).map(function (r) {
      var why = [];
      if (r.score < chosen.score) why.push('puntaje menor (' + r.score + ' vs ' + chosen.score + ')');
      if (!r.signal) why.push('sin señal explícita de prospectos');
      if (r.support < 1) why.push(r.support_note);
      if (cfg.angle && cfg.angle !== 'auto') why.push('ángulo fijado manualmente en ajustes');
      return { angle: r.angle, label: r.label, score: r.score, reasons: why };
    });
    return { rows: rows, chosen: chosen, discarded: discarded, forced: cfg.angle && cfg.angle !== 'auto',
             formula: 'puntaje = (0.15 + 0.6·fuerza_señal + min(0.3, 0.1·motivos_pérdida)) · utilidad_decisión · soporte_de_datos' };
  }

  /* ---------- 3. Formato ---------- */
  var CAPABILITY = { imagen: true, carrusel: true, video: false };
  var PRODUCTION_COST = { imagen: 1, carrusel: 2, video: 5 }; // unidades relativas declaradas
  function chooseFormat(bundle, p, angleRes, cfg) {
    var fb = bundle.format_benchmark || null;
    var bench = {};
    if (fb) Object.keys(fb.rows).forEach(function (k) {
      var r = fb.rows[k]; bench[k] = { ads: r.ads, spend_mxn: r.spend_mxn, sales_attributed: r.sales_attributed,
        sales_per_100k: r.spend_mxn ? Math.round(r.sales_attributed / r.spend_mxn * 100000 * 100) / 100 : null };
    });
    var supportItems = (angleRes.chosen.signal ? 1 : 0) + (angleRes.chosen.loss_reasons ? 1 : 0) + (p.facts || []).length;
    var pick, reasons = [];
    if (cfg.format && cfg.format !== 'auto' && CAPABILITY[cfg.format]) { pick = cfg.format; reasons.push('formato fijado en ajustes'); }
    else if (angleRes.chosen.angle !== 'patrimonio' && supportItems >= 2) {
      pick = 'carrusel'; reasons.push('el ángulo requiere secuencia (pregunta → información verificable → acción) y hay ' + supportItems + ' elementos de soporte');
    } else { pick = 'imagen'; reasons.push('mensaje único con evidencia limitada (' + supportItems + ' elemento/s): una pieza simple evita afirmar más de lo respaldado'); }
    reasons.push('costo de producción relativo ' + pick + '=' + PRODUCTION_COST[pick] + ' (imagen 1, carrusel 2, video 5)');
    var discarded = [];
    if (pick !== 'video') discarded.push({ format: 'video', reasons: [
      'sin renderer de video validado en v1.0 (MP4 no se genera en el navegador de forma verificable)',
      fb && bench.video ? 'el ' + fb.label + ' asocia más ventas atribuidas a video (' + bench.video.sales_attributed + '), pero con inversión y cobertura distintas: no es superioridad causal' : 'sin benchmark de formato',
      'costo de producción 5× imagen'] });
    ['imagen', 'carrusel'].forEach(function (f) { if (f !== pick) discarded.push({ format: f, reasons: [f === 'imagen' ? 'insuficiente para la secuencia del ángulo' : 'evidencia no justifica más de una pieza'] }); });
    return { format: pick, reasons: reasons, discarded: discarded, benchmark: bench, benchmark_label: fb ? fb.label : null,
             benchmark_caveat: fb ? fb.caveat : null, capability: CAPABILITY };
  }

  /* ---------- 4. Copy ---------- */
  function variantsFor(angle, p) {
    var n = shortName(p);
    var topo = factsBy(p, 'topography')[0];
    var offer = factsBy(p, 'offer.')[0];
    var V = {
      compatibilidad_geografica: [
        { headline: '¿Te queda cerca ' + n + '?', body: 'Antes de visitar, te compartimos la ubicación oficial para que revises tu ruta con calma.', cards: ['¿Te queda cerca?', 'Pide la ubicación oficial y revisa tu ruta antes de agendar.', 'Escríbenos y te la enviamos.'] },
        { headline: 'Ubicación clara antes de visitar', body: 'Conoce dónde está ' + n + ' con la ubicación oficial y decide si encaja con tu día a día.', cards: ['Primero, la ubicación', 'Te enviamos el punto oficial para que compares tus traslados.', 'Solicítala por mensaje.'] },
        { headline: 'Revisa la ruta, luego visita', body: 'Pide la ubicación oficial de ' + n + ' y agenda tu visita cuando te convenga.', cards: ['Tu ruta importa', 'Compara traslados con la ubicación oficial.', 'Agenda cuando estés listo.'] }],
      topografia: [
        { headline: 'Conoce el terreno tal como es', body: (topo ? topo.text + '. ' : 'Revisa el terreno en sitio antes de decidir. ') + 'Agenda un recorrido.', cards: ['El terreno, sin sorpresas', topo ? topo.text + '.' : 'Recorre el lote y revisa su forma en sitio.', 'Agenda tu recorrido.'] },
        { headline: 'Antes de elegir, recórrelo', body: (topo ? topo.text + '. ' : '') + 'Te acompañamos a revisar el lote en ' + n + '.', cards: ['Mira el lote en persona', topo ? topo.text + '.' : 'Cada lote es distinto: revísalo en sitio.', 'Escríbenos para agendar.'] }],
      viabilidad_economica: [
        { headline: offer ? offer.text : 'Condiciones claras, por escrito', body: offer ? 'Consulta condiciones vigentes y requisitos por mensaje.' : 'Pide tu cotización oficial por mensaje y revisa condiciones vigentes.', cards: ['Condiciones claras', offer ? offer.text + '. Condiciones vigentes por mensaje.' : 'Solicita tu cotización oficial.', 'Te respondemos por mensaje.'] },
        { headline: 'Pide tu cotización oficial', body: (offer ? offer.text + '. ' : '') + 'Te enviamos condiciones vigentes de ' + n + '.', cards: ['Números claros', offer ? offer.text + '.' : 'Cotización oficial, sin compromiso.', 'Solicítala por mensaje.'] }],
      patrimonio: [
        { headline: 'Un terreno para tu patrimonio', body: 'Conoce ' + n + ' y pide información oficial por mensaje.', cards: ['Tu patrimonio', 'Conoce ' + n + '.', 'Pide información oficial.'] },
        { headline: 'Empieza por conocerlo', body: 'Te compartimos información oficial de ' + n + ' para que decidas con calma.', cards: ['Decide con calma', 'Información oficial de ' + n + '.', 'Escríbenos.'] }]
    };
    return V[angle];
  }

  function buildCopy(p, angleRes, fmt, variantIndex, cfg) {
    var vs = variantsFor(angleRes.chosen.angle, p);
    var v = vs[variantIndex % vs.length];
    var copy = { headline: v.headline, body: v.body, cta: 'Enviar mensaje', variant: (variantIndex % vs.length) + 1, variants_available: vs.length,
                 cards: fmt === 'carrusel' ? v.cards.slice() : null,
                 script: null, source: 'plantilla_por_regla', claims_used: [] };
    (p.facts || []).forEach(function (f) {
      var all = [copy.headline, copy.body].concat(copy.cards || []).join(' ');
      if (all.indexOf(f.text) >= 0) copy.claims_used.push({ fact: f.id, text: f.text, source: f.source, epistemic: f.epistemic, valid_to: f.valid_to });
    });
    return copy;
  }

  /* ---------- 5. Quality Gate (A02) ---------- */
  var WORDNUM = '(?:\\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|treinta)';
  var RX_DIST = new RegExp('\\b' + WORDNUM + '\\s*(?:min\\b|minutos|minuto|km\\b|kil[oó]metros|cuadras|horas?)', 'i');
  var RX_MONEY = /(?:(USD|MXN|US\$|dólares|dolares|pesos)\s*\$?\s*([\d][\d.,]*))|(?:\$\s*([\d][\d.,]*)\s*(USD|MXN)?)|(?:([\d][\d.,]*)\s*(USD|MXN|dólares|dolares|pesos))/gi;
  var RX_AMOUNT_WORD = /\b(enganche|mensualidad(?:es)?|precio|desde|pago)\s*(?:de|desde)?\s*:?\s*([\d][\d.,]{2,})\b(?!\s*(?:USD|MXN|dólares|dolares|pesos|%|m²|m2|metros|lotes))/i;   // v0.3: unidades de superficie no son montos
  var BANNED = [/plusval[ií]a\s+(garantizad|segur|asegurad)/i, /rendimient\w*\s+(garantizad|segur)/i, /ganancia\s+segura/i,
    /[uú]ltimos?\s+lotes/i, /s[oó]lo\s+hoy/i, /quedan\s+(pocos|\d+)/i, /sin\s+riesgo/i, /aprobaci[oó]n\s+inmediata/i,
    /sin\s+bur[oó]/i, /cr[eé]dito\s+(aprobado|garantizad)/i, /financiamiento\s+garantizad/i, /entrega\s+inmediata/i,
    /escritura(s)?\s+(inmediata|garantizad|lista)/i, /disponibilidad\s+garantizad/i, /el\s+precio\s+sube/i];
  var RX_HTML = /<[^>]+>/;
  var RX_PII = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?:\+?\d[\d\s-]{9,}\d)/;
  var RX_INJECT = /ignora(r)?\s+(las\s+)?instrucciones|ignore\s+(all\s+)?previous|system\s+prompt|publica(r)?\s+(ya|sin)/i;

  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function parseAmount(s) { return parseFloat(String(s).replace(/,/g, '')); }
  function curNorm(c) { c = (c || '').toLowerCase(); return c.indexOf('usd') >= 0 || c.indexOf('d') === 0 || c === 'us$' ? 'USD' : (c ? 'MXN' : null); }

  function gate(p, copy, renderedTexts, cfg) {
    var fields = [['titular', copy.headline], ['cuerpo', copy.body], ['cta', copy.cta]];
    (copy.cards || []).forEach(function (c, i) { fields.push(['tarjeta ' + (i + 1), c]); });
    (copy.script || []).forEach(function (c, i) { fields.push(['guion ' + (i + 1), c]); });
    (renderedTexts || []).forEach(function (t, i) { fields.push(['texto renderizado ' + (i + 1), t]); });
    var blocks = [], checks = [];
    var today = todayISO(cfg);
    var offers = factsBy(p, 'offer.');
    var locs = factsBy(p, 'location.').filter(function (f) { return typeof f.value === 'number' && f.source; });
    fields.forEach(function (fv) {
      var name = fv[0], t = String(fv[1] || '');
      BANNED.forEach(function (rx) { var m = t.match(rx); if (m) blocks.push(name + ': promesa prohibida «' + m[0] + '»'); });
      if (RX_HTML.test(t)) blocks.push(name + ': HTML no sanitizado');
      if (RX_PII.test(t)) blocks.push(name + ': posible dato personal');
      if (RX_INJECT.test(t)) blocks.push(name + ': instrucción no confiable');
      var d = t.match(RX_DIST);
      if (d) {
        var ok = locs.some(function (f) { return t.indexOf(String(f.value)) >= 0 && f.valid_to >= today; });
        if (!ok) blocks.push(name + ': distancia/tiempo «' + d[0] + '» sin fuente vigente');
      }
      var mw = t.match(RX_AMOUNT_WORD);
      if (mw) blocks.push(name + ': monto «' + mw[0] + '» sin moneda inequívoca');
      var m; RX_MONEY.lastIndex = 0;
      while ((m = RX_MONEY.exec(t)) !== null) {
        var cur = curNorm(m[1] || m[4] || m[6]);
        var val = parseAmount(m[2] || m[3] || m[5]);
        if (!cur) { blocks.push(name + ': monto «' + m[0] + '» sin moneda inequívoca'); continue; }
        var match = offers.filter(function (f) { return f.currency === cur && f.value === val; })[0];
        if (!match) blocks.push(name + ': monto «' + m[0].trim() + '» no coincide con oferta autorizada');
        else if (!match.official_for_demo) blocks.push(name + ': monto sin oferta oficial');
        else if (match.valid_to < today) blocks.push(name + ': oferta vencida (' + match.valid_to + ')');
      }
    });
    if (renderedTexts) {
      var expected = [copy.headline, copy.body, copy.cta].concat(copy.cards || []).map(norm).sort();
      var got = renderedTexts.map(norm).filter(function (x) { return expected.indexOf(x) >= 0; });
      var missing = expected.filter(function (e) { return got.indexOf(e) < 0; });
      checks.push({ check: 'texto_pieza_coincide_con_copy', ok: missing.length === 0, missing: missing });
      if (missing.length) blocks.push('la pieza renderizada no contiene: ' + missing.join(' | '));
    }
    checks.push({ check: 'afirmaciones_en_todos_los_campos', ok: blocks.length === 0, fields: fields.length });
    return { result: blocks.length ? 'BLOQUEADO' : 'REVISABLE', reasons: blocks, checks: checks,
             note: 'REVISABLE = puede presentarse para aprobación humana. Nunca equivale a permiso de publicar.',
             policy: 'Política de vivienda aplicada como restricción conservadora (sin segmentación ni promesas); cumplimiento definitivo NO verificado contra la política vigente de Meta.' };
  }

  /* ---------- 6. Presupuesto ---------- */
  function poissonCI(k) {
    if (k <= 0) return [0, 3.69];
    var lo = k * Math.pow(1 - 1 / (9 * k) - 1.96 / (3 * Math.sqrt(k)), 3);
    var k1 = k + 1;
    var hi = k1 * Math.pow(1 - 1 / (9 * k1) + 1.96 / (3 * Math.sqrt(k1)), 3);
    return [Math.max(0, lo), hi];
  }

  function budgetFrom(h, cfg, label, provisional) {
    var days = Math.max(1, Math.round(cfg.days));
    var r = Math.max(1, cfg.rounding_mxn || 1);
    var dailyHist = h.spend_mxn / h.window_days;
    var scen = {};
    Object.keys(cfg.scenarios).forEach(function (k) {
      var f = cfg.scenarios[k];
      var dailyMxn = Math.max(r, Math.round(dailyHist * f / r) * r);
      var dailyCents = Math.round(dailyMxn * 100);
      var totalCents = dailyCents * days;
      var s = { factor: f, daily_mxn: dailyCents / 100, daily_cents: dailyCents, total_mxn: totalCents / 100, total_cents: totalCents,
                reconciled: totalCents === dailyCents * days };
      if (h.attended > 0 && cfg.objective === 'visitas') {
        var ci = poissonCI(h.attended);
        var cpv = h.spend_mxn / h.attended;
        var tot = totalCents / 100;
        s.visits_expected = Math.round(tot / cpv * 10) / 10;               // total × k / gasto
        s.visits_range = [Math.round(tot * ci[0] / h.spend_mxn * 10) / 10,  // IC95 Poisson de k
                          Math.round(tot * ci[1] / h.spend_mxn * 10) / 10];
        s.cost_per_visit_hist = Math.round(cpv * 100) / 100;
      }
      scen[k] = s;
    });
    var exact = dailyHist * days;
    return {
      status: 'PROPOSED_UNAPPROVED', execution: 'BLOQUEADA', currency: 'MXN', days: days, objective: cfg.objective,
      provisional: !!provisional, basis_label: label,
      source: { label: h.label, source: h.source, epistemic: h.epistemic, cut: h.cut, window_days: h.window_days, spend_mxn: h.spend_mxn,
                grain: h.grain, attended: h.attended, attribution_quality: h.attribution_quality },
      formula: h.spend_mxn + ' MXN / ' + h.window_days + ' días × ' + days + ' días = ' + exact.toFixed(2) +
        ' MXN; diario = redondeo(' + dailyHist.toFixed(4) + ' × factor, a ' + r + ' MXN); total = diario × ' + days + ' (conciliado en centavos)',
      exact_pace_total_mxn: Math.round(exact * 100) / 100,
      scenarios: scen,
      caveats: ['Referencia de ritmo histórico, no presupuesto óptimo ni límite aprobado.',
        'Visitas esperadas: escenario descriptivo con incertidumbre (n de asistencias = ' + (h.attended || 0) + '); no garantiza ventas.',
        'Rentabilidad/contribución incremental: NO se pronostica (faltan margen, costos completos, cohorte comparable y gasto por variante).',
        'Factores de escenario configurables y declarados; no derivados de un modelo causal.'].concat(provisional ? ['Estimación PROVISIONAL con benchmark comparable: sustituir por historial propio del producto.'] : [])
    };
  }

  function budget(bundle, p, cfg) {
    var out = { primary: null, alternatives: [] };
    if (p.history) out.primary = budgetFrom(p.history, cfg, 'historial propio del producto', false);
    else if (p.benchmark_ref) {
      var ref = bundle.products.filter(function (x) { return x.id === p.benchmark_ref; })[0];
      if (ref && ref.history) out.primary = budgetFrom(ref.history, cfg, 'benchmark comparable: ' + ref.name, true);
    }
    if (p.history_alt) out.alternatives.push(budgetFrom(p.history_alt, cfg, p.history_alt.label + ' (no combinado)', false));
    if (!out.primary) out.primary = budgetFrom({ label: 'Benchmark mínimo declarado', source: 'configuración (sin evidencia)', epistemic: 'desconocido',
      cut: 'n/a', window_days: 30, spend_mxn: 3000, grain: 'n/a', attended: 0, attribution_quality: 'desconocida' }, cfg, 'benchmark mínimo declarado', true);
    return out;
  }

  /* ---------- 7. Justificación ---------- */
  function justify(bundle, p, ev, angleRes, fmtRes, copy, bud) {
    var c = angleRes.chosen;
    var sig = c.signal;
    var conf = function (n) { return n >= 30 ? 'media' : 'baja'; };
    var h = bud.primary.source;
    return {
      copy: {
        decision: 'Ángulo «' + c.label + '», variante de redacción ' + copy.variant + ' de ' + copy.variants_available + '.',
        data: [sig ? sig.count + ' de ' + sig.n + ' ' + sig.kind : 'sin señal explícita para este ángulo',
               c.loss_reasons ? c.loss_reasons + ' motivo(s) de no compra reportados por vendedor sobre este tema (declarado por tercero)' : null,
               'soporte de datos: ' + c.support_note].filter(Boolean),
        reasons: ['Mayor puntaje con la fórmula declarada (' + angleRes.formula + ').',
                  'Copy sin precio, plazos, financiamiento, distancias ni plusvalía salvo hecho autorizado vigente.'],
        counter_evidence: angleRes.discarded.map(function (d) { return d.label + ': ' + (d.reasons.join('; ') || 'alternativa válida'); }),
        confidence: conf(sig ? sig.n : 0) + ' (hipótesis de compatibilidad, no causa de compra)',
        next_data: ['Motivos validados con prospectos (no sólo reporte de vendedor)', 'Cohortes maduras por anuncio y versión', 'Ficha comercial oficial vigente']
      },
      multimedia: {
        decision: 'Formato «' + fmtRes.format + '»: ' + fmtRes.reasons.join('; ') + '.',
        data: Object.keys(fmtRes.benchmark).map(function (k) { var b = fmtRes.benchmark[k]; return k + ': ' + b.ads + ' anuncios, MXN ' + b.spend_mxn.toLocaleString('es-MX') + ', ' + b.sales_attributed + ' ventas atribuidas'; }),
        reasons: ['Pieza tipográfica con concepto gráfico original; ' + ((p.assets || []).length ? 'activos autorizados' : 'sin activos autorizados disponibles') + '.'],
        counter_evidence: fmtRes.discarded.map(function (d) { return d.format + ': ' + d.reasons.join('; '); }).concat(fmtRes.benchmark_caveat ? [fmtRes.benchmark_caveat] : []),
        confidence: 'baja (benchmark de formatos descriptivo)',
        next_data: ['Activos autorizados con derechos', 'Prueba controlada imagen vs carrusel vs video con mismo concepto y audiencia', 'Renderer de video validado']
      },
      presupuesto: {
        decision: 'Escenario base ' + bud.primary.scenarios.base.total_mxn.toLocaleString('es-MX') + ' MXN en ' + bud.primary.days + ' días (' + bud.primary.status + ').',
        data: ['Fuente: ' + h.label + ' · ' + h.source + ' · corte ' + h.cut + ' · ' + h.epistemic, 'Gasto ' + h.spend_mxn + ' MXN en ' + h.window_days + ' días · grano ' + h.grain,
               'Fórmula: ' + bud.primary.formula],
        reasons: ['Prueba corta al ritmo histórico para aprender sin comprometer más gasto que el observado.'],
        counter_evidence: bud.alternatives.map(function (a) { return 'Corte alterno (' + a.source.source + '): base ' + a.scenarios.base.total_mxn + ' MXN; no se combina por definición de cohorte distinta.'; }).concat(bud.primary.caveats),
        confidence: bud.primary.provisional ? 'muy baja (provisional)' : 'baja',
        next_data: ['Gasto y resultados por variante', 'Margen y costos completos', 'Umbrales de negocio aprobados']
      }
    };
  }

  /* ---------- Orquestación ---------- */
  function propose(bundle, productId, cfgIn, opts) {
    var cfg = Object.assign(clone(DEFAULT_CONFIG), cfgIn || {});
    cfg.scenarios = Object.assign(clone(DEFAULT_CONFIG.scenarios), (cfgIn || {}).scenarios || {});
    var p = bundle.products.filter(function (x) { return x.id === productId; })[0];
    if (!p) throw new Error('Producto no encontrado: ' + productId);
    var variantIndex = (opts && opts.variantIndex) || 0;
    var ev = summarizeEvidence(bundle, p);
    var ang = scoreAngles(p, cfg);
    var fmt = chooseFormat(bundle, p, ang, cfg);
    var copy = buildCopy(p, ang, fmt.format, variantIndex, cfg);
    var bud = budget(bundle, p, cfg);
    var just = justify(bundle, p, ev, ang, fmt, copy, bud);
    return { schema: 'aai.proposal/0.2', engine: { version: ENGINE_VERSION, demo_version: DEMO_VERSION, mode: 'reglas_deterministas', llm: false,
               note: 'Motor de reglas basado en evidencia; no es un modelo de lenguaje.' },
             product: { id: p.id, name: p.name, region: p.region, epistemic: p.epistemic, palette: p.palette },
             bundle: { id: bundle.bundle, label: bundle.label, public: bundle.public, cut: bundle.cut },
             config: cfg, evidence: ev, angle: ang, format: fmt, copy: copy, budget: bud, justification: just,
             status: 'PENDIENTE_APROBACION', publish: 'DESHABILITADO', spend: 'DESHABILITADO' };
  }

  function applyCopyEdit(proposal, edits) {
    var p2 = clone(proposal);
    ['headline', 'body', 'cta'].forEach(function (k) { if (edits[k] != null) p2.copy[k] = String(edits[k]); });
    if (edits.cards && p2.copy.cards) p2.copy.cards = edits.cards.map(String);
    p2.copy.source = 'editado_por_usuario';
    return p2;
  }

  var api = { ENGINE_VERSION: ENGINE_VERSION, DEMO_VERSION: DEMO_VERSION, DEFAULT_CONFIG: DEFAULT_CONFIG, ANGLES: ANGLES,
              summarizeEvidence: summarizeEvidence, scoreAngles: scoreAngles, chooseFormat: chooseFormat, buildCopy: buildCopy,
              gate: gate, budget: budget, budgetFrom: budgetFrom, justify: justify, propose: propose, applyCopyEdit: applyCopyEdit,
              poissonCI: poissonCI };
  root.AAI = root.AAI || {};
  root.AAI.engine = api;
})(typeof window !== 'undefined' ? window : this);
