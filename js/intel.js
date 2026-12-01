/* AAI v0.3 · Motor de inteligencia orientado a VENTAS NETAS (no citas).
 * Entrada: eventos (simulados hoy; reales cuando se conecten fuentes). Sin datos del futuro: sólo eventos
 * con fecha <= as_of y cohortes maduras (primer contacto <= as_of − madurez). Persona ≠ oportunidad.
 * Modelo: ventas netas ~ Poisson(λ · gasto/1000); λ ~ Gamma(α0, β0) poco informativa → posterior conjugada.
 * Probabilidad de "mejor" por Monte Carlo con semilla fija. Sin causalidad: versiones difieren en varios
 * atributos a la vez; los efectos por atributo son asociaciones agregadas, declaradas como tales. */
(function (root) {
  'use strict';
  var A0 = 1, B0 = 2;   // prior: 0.5 ventas por cada MXN 1,000 (débil, equivalente a MXN 2,000 de evidencia)
  var MATURITY_DAYS = 45;
  var ATTR_LABEL = { narrative: 'Narrativa', visual: 'Visual', people: 'Personas', format: 'Formato', audience: 'Audiencia', channel: 'Canal' };
  var VALUE_LABEL = { proyecto_propio: 'De la renta a un proyecto propio', patrimonio: 'Patrimonio', ubicacion_servicios: 'Ubicación y servicios', precio_accesible: 'Precio accesible',
    foto_aerea: 'Fotografía aérea real', foto_terreno: 'Fotografía real del terreno', grafico: 'Gráfico', foto_personas: 'Fotografía con personas', sin_personas: 'Sin personas', con_personas: 'Con personas',
    video: 'Video', carrusel: 'Carrusel', imagen: 'Imagen', amplia: 'Público amplio', intereses: 'Intereses específicos', whatsapp: 'WhatsApp', ig_msg_wa: 'Instagram + Messenger + WhatsApp', messenger: 'Messenger' };

  function rng(seed) { var s = (seed >>> 0) || 7; return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s + 0.5) / 4294967296; }; }
  function gaussian(r) { var u = r(), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function gammaSample(r, a) {                       // Marsaglia–Tsang (a>0), escala 1
    if (a < 1) return gammaSample(r, a + 1) * Math.pow(r(), 1 / a);
    var d = a - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) { var x = gaussian(r), v = 1 + c * x; if (v <= 0) continue; v = v * v * v; var u = r();
      if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
  }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000); }
  function quantile(sorted, q) { var i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); }

  /* ---------- 1. Cohortes por oportunidad ---------- */
  function cohorts(eco, asOf, policy) {
    policy = policy || { attribution: 'ponderada' };   // ponderada: directa 1, probable 0.5, desconocida 0
    var w = { directa: 1, probable: policy.attribution === 'solo_directa' ? 0 : 0.5, desconocida: 0 };
    var byOpp = {};
    eco.opportunities.forEach(function (o) { if (o.first_contact <= asOf) byOpp[o.opportunity_id] = { o: o, ev: {} }; });
    eco.events.forEach(function (e) { if (e.date <= asOf && byOpp[e.opportunity_id]) (byOpp[e.opportunity_id].ev[e.type] = byOpp[e.opportunity_id].ev[e.type] || []).push(e); });
    var per = {};
    eco.versions.forEach(function (v) { per[v.id] = { version: v, opps: 0, mature: 0, censored: 0, w: 0, citas: 0, visitas: 0, ventas: 0, cancel: 0, net: 0, lost_op: 0, margin: 0, persons: {} }; });
    Object.keys(byOpp).forEach(function (k) {
      var x = byOpp[k], o = x.o, p = per[o.version_id], ev = x.ev, wt = w[o.attribution];
      p.opps++; p.persons[o.person_id] = 1;
      if (daysBetween(o.first_contact, asOf) < MATURITY_DAYS) { p.censored++; return; }
      p.mature++;
      if (!wt) return;
      p.w += wt;
      if (ev.cita) p.citas += wt;
      if (ev.asistencia) p.visitas += wt;
      if (ev.venta) { p.ventas += wt; if (ev.cancelacion) p.cancel += wt; else { p.net += wt; p.margin += wt * (ev.venta[0].margin_mxn || 0); } }
      if (ev.perdida && ev.perdida[0].loss_class === 'operacion_disponibilidad') p.lost_op += wt;
    });
    var spend = {}; eco.spend.forEach(function (s) { spend[s.version_id] = s.spend_mxn; });
    return Object.keys(per).map(function (id) {
      var p = per[id], s = spend[id] || 0;
      // gasto imputable a la cohorte madura: proporcional a oportunidades maduras (supuesto declarado)
      var sMature = p.opps ? s * p.mature / p.opps : 0;
      return { id: id, name: p.version.name, attrs: p.version.attrs, spend: s, spend_mature: Math.round(sMature), opportunities: p.opps, persons: Object.keys(p.persons).length,
               mature: p.mature, censored: p.censored, attributed_weight: Math.round(p.w * 10) / 10, citas: p.citas, visitas: p.visitas, ventas: p.ventas, cancelaciones: p.cancel,
               ventas_netas: p.net, perdidas_operacion: p.lost_op, margen_sintetico: Math.round(p.margin) };
    });
  }

  /* ---------- 2. Posterior de ventas netas por MXN 1,000 ---------- */
  function posterior(rows, seed, draws) {
    var r = rng(seed || 99), N = draws || 4000;
    rows.forEach(function (x) { x.alpha = A0 + x.ventas_netas; x.beta = B0 + x.spend_mature / 1000; x.rate_mean = x.alpha / x.beta; x._d = []; });
    for (var i = 0; i < N; i++) {
      var best = -1, bi = -1;
      rows.forEach(function (x, j) { var d = gammaSample(r, x.alpha) / x.beta; x._d.push(d); if (d > best) { best = d; bi = j; } });
      rows[bi]._wins = (rows[bi]._wins || 0) + 1;
    }
    rows.forEach(function (x) {
      var s = x._d.slice().sort(function (a, b) { return a - b; });
      x.rate_ci90 = [quantile(s, 0.05), quantile(s, 0.95)];
      x.p_best = (x._wins || 0) / N; x.cost_per_sale_mean = x.rate_mean ? 1000 / x.rate_mean : null;
      x.citas_per_1000 = x.spend_mature ? x.citas / x.spend_mature * 1000 : 0;
      delete x._d; delete x._wins;
    });
    return rows;
  }

  /* ---------- 3. Atributos (asociación agregada, no causal) ---------- */
  function attributeEffects(rows) {
    var out = {};
    Object.keys(ATTR_LABEL).forEach(function (dim) {
      var g = {};
      rows.forEach(function (x) { var v = x.attrs[dim]; g[v] = g[v] || { value: v, label: VALUE_LABEL[v] || v, net: 0, spend: 0, citas: 0, versions: [] }; g[v].net += x.ventas_netas; g[v].spend += x.spend_mature; g[v].citas += x.citas; g[v].versions.push(x.id); });
      var arr = Object.keys(g).map(function (k) { var a = g[k]; a.rate = (A0 + a.net) / (B0 + a.spend / 1000); a.citas_rate = a.spend ? a.citas / a.spend * 1000 : 0; return a; })
        .sort(function (a, b) { return b.rate - a.rate; });
      out[dim] = { label: ATTR_LABEL[dim], values: arr, best: arr[0], confounded: true };
    });
    return out;
  }

  /* ---------- 4. Señales de conversación por desenlace ---------- */
  function conversationSignals(eco, asOf) {
    var outcome = {};
    eco.events.forEach(function (e) {
      if (e.date > asOf) return;
      var o = outcome[e.opportunity_id] = outcome[e.opportunity_id] || { topics: {}, stage: 'lead' };
      if (e.type === 'precalificacion' || e.type === 'conversacion_vendedor') (e.topics || []).forEach(function (t) { o.topics[t] = 1; });
      var rank = { lead: 0, cita: 1, no_asistencia: 2, asistencia: 3, perdida: 4, venta: 5 };
      if (rank[e.type] != null && rank[e.type] >= rank[o.stage]) o.stage = e.type;
      if (e.type === 'cancelacion') o.cancelled = true;
    });
    var groups = { compradores: [], visita_sin_compra: [], cita_sin_asistencia: [], lead_sin_cita: [] };
    Object.keys(outcome).forEach(function (k) {
      var o = outcome[k];
      if (o.stage === 'venta' && !o.cancelled) groups.compradores.push(o);
      else if (o.stage === 'perdida' || o.stage === 'asistencia') groups.visita_sin_compra.push(o);
      else if (o.stage === 'no_asistencia' || o.stage === 'cita') groups.cita_sin_asistencia.push(o);
      else if (o.stage === 'lead') groups.lead_sin_cita.push(o);
    });
    var nonBuyers = groups.visita_sin_compra.concat(groups.cita_sin_asistencia);
    var topics = {};
    Object.keys(groups).forEach(function (g) { groups[g].forEach(function (o) { Object.keys(o.topics).forEach(function (t) { topics[t] = 1; }); }); });
    var rows = Object.keys(topics).map(function (t) {
      var b = groups.compradores.filter(function (o) { return o.topics[t]; }).length, nb = nonBuyers.filter(function (o) { return o.topics[t]; }).length;
      var pb = (b + 1) / (groups.compradores.length + 2), pn = (nb + 1) / (nonBuyers.length + 2);   // suavizado de Laplace
      return { topic: t, buyers: b, buyers_n: groups.compradores.length, non_buyers: nb, non_buyers_n: nonBuyers.length, lift: Math.round(pb / pn * 100) / 100 };
    }).sort(function (a, b) { return b.lift - a.lift; });
    return { groups: Object.keys(groups).reduce(function (m, g) { m[g] = groups[g].length; return m; }, {}),
             buyer_drivers: rows.filter(function (x) { return x.lift >= 1.5 && x.buyers >= 2; }),
             frictions: rows.filter(function (x) { return x.lift <= 0.7 && x.non_buyers >= 3; }).reverse(), all: rows,
             note: 'Temas declarados explícitamente en precalificación y conversación con vendedor (ficticias). Asociación, no causa.' };
  }

  /* ---------- 5. Presupuesto por ventas esperadas con retornos decrecientes (hipótesis) ---------- */
  function budget(best, opts) {
    opts = opts || {};
    var days = opts.days || 14, grid = [], min = opts.min || 4000, max = opts.max || 20000, step = 500;
    var sat = opts.saturation || 2.5 * (best.spend || 8000);   // gasto al que el rendimiento marginal cae a la mitad (hipótesis declarada)
    var margin = best.ventas_netas ? best.margen_sintetico / best.ventas_netas : null;
    var r = rng(opts.seed || 5), draws = [];
    for (var i = 0; i < 2000; i++) draws.push(gammaSample(r, best.alpha) / best.beta);
    for (var b = min; b <= max; b += step) {
      var eff = b / (1 + b / sat);                                // gasto efectivo con saturación
      var sales = draws.map(function (lam) { return lam * eff / 1000; });
      var mean = sales.reduce(function (s, x) { return s + x; }, 0) / sales.length;
      var pAtLeast1 = sales.reduce(function (s, x) { return s + (1 - Math.exp(-x)); }, 0) / sales.length;
      var contrib = margin != null ? mean * margin - b : null;
      grid.push({ total: b, expected_sales: mean, p_at_least_one_sale: pAtLeast1, expected_contribution: contrib, cost_per_sale: mean ? b / mean : null });
    }
    // Regla: menor monto que alcanza P(≥1 venta) ≥ 0.8 dentro del límite ilustrativo de prueba;
    // si la contribución sintética esperada es mayor en un monto superior dentro del límite, se reporta como alternativa.
    var chosen = grid.filter(function (g) { return g.p_at_least_one_sale >= 0.8; })[0] || grid[grid.length - 1];
    var bestContrib = grid.slice().sort(function (a, b) { return (b.expected_contribution || -1e9) - (a.expected_contribution || -1e9); })[0];
    var dailyCents = Math.max(1000, Math.round(chosen.total / days / 10) * 1000);   // diario redondeado a MXN 10
    var totalCents = dailyCents * days;                                              // total = diario × días (conciliado)
    return { status: 'PROPUESTO_SIN_APROBAR', execution: 'BLOQUEADA', currency: 'MXN', days: days,
             total_mxn: totalCents / 100, daily_mxn: dailyCents / 100, total_cents: totalCents, daily_cents: dailyCents,
             expected_sales: Math.round(chosen.expected_sales * 10) / 10, p_at_least_one_sale: Math.round(chosen.p_at_least_one_sale * 100) / 100,
             cost_per_sale: chosen.cost_per_sale ? Math.round(chosen.cost_per_sale) : null,
             expected_contribution_synthetic: chosen.expected_contribution != null ? Math.round(chosen.expected_contribution) : null,
             alternative_max_contribution: bestContrib && bestContrib.total !== chosen.total ? { total: bestContrib.total, expected_contribution: Math.round(bestContrib.expected_contribution) } : null,
             grid: grid, assumptions: ['Retornos decrecientes: gasto efectivo = gasto / (1 + gasto/' + Math.round(sat) + ') (hipótesis, no calibrada).',
               'Límites ilustrativos de prueba MXN ' + min + '–' + max + '.', 'Regla: menor inversión con probabilidad ≥ 80 % de al menos una venta en el escenario simulado.',
               'Contribución sintética = margen sintético × ventas netas esperadas − inversión; no incluye otros costos incrementales ni cobros (flujo de caja separado).'],
             note: 'Escenario simulado; no es presupuesto óptimo ni aprobado.' };
  }

  /* ---------- 6. Decisión completa ---------- */
  function decide(eco, opts) {
    opts = opts || {};
    var asOf = opts.as_of || eco.as_of;
    var rows = posterior(cohorts(eco, asOf, opts.policy), opts.seed || 99);
    var bySales = rows.slice().sort(function (a, b) { return b.rate_mean - a.rate_mean; });
    var byCitas = rows.slice().sort(function (a, b) { return b.citas_per_1000 - a.citas_per_1000; });
    var best = bySales[0];
    var effects = attributeEffects(rows);
    var signals = conversationSignals(eco, asOf);
    var directOnly = posterior(cohorts(eco, asOf, { attribution: 'solo_directa' }), opts.seed || 99).sort(function (a, b) { return b.rate_mean - a.rate_mean; });
    var evidenceTotal = rows.reduce(function (s, x) { return s + x.ventas_netas; }, 0);
    var agree = directOnly[0].id === best.id;
    var confidence = best.p_best >= 0.75 && agree ? 'media' : (best.p_best >= 0.35 && agree ? 'baja' : 'insuficiente');
    // La combinación recomendada es la de la versión con más ventas netas esperadas (coherente y observada);
    // donde el agregado por atributo sugiere otro valor, se registra como alternativa a probar (no se mezcla).
    var choice = Object.assign({}, best.attrs);
    var explore = Object.keys(effects).filter(function (d) { return effects[d].best.value !== best.attrs[d]; })
      .map(function (d) { return { dimension: d, value: effects[d].best.value }; });
    var bud = budget(best, opts.budget);
    return { as_of: asOf, objective: 'ventas_netas_verificadas', maturity_days: MATURITY_DAYS, versions: rows, ranking_by_sales: bySales.map(function (x) { return x.id; }),
             ranking_by_citas: byCitas.map(function (x) { return x.id; }), best: best, citas_leader: byCitas[0], effects: effects, signals: signals, choice: choice,
             explore: explore, confidence: confidence, direct_only_best: directOnly[0].id, total_net_sales: evidenceTotal, budget: bud,
             lost_operation_note: rows.filter(function (x) { return x.perdidas_operacion > 0; }).map(function (x) { return { id: x.id, lost: x.perdidas_operacion }; }) };
  }

  root.AAI = root.AAI || {};
  root.AAI.intel = { cohorts: cohorts, posterior: posterior, attributeEffects: attributeEffects, conversationSignals: conversationSignals, budget: budget, decide: decide,
                     VALUE_LABEL: VALUE_LABEL, ATTR_LABEL: ATTR_LABEL, MATURITY_DAYS: MATURITY_DAYS };
})(typeof window !== 'undefined' ? window : this);
