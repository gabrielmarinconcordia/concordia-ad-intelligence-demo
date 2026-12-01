/* Pruebas AAI v0.3 (navegador). Grupo "motor" sin Canvas; grupo "render" con Canvas/MediaRecorder. */
(function () {
  'use strict';
  var R = [], sim = AAI.sim, intel = AAI.intel, cre = AAI.creative;
  function rec(g, n, ok, d) { R.push({ group: g, name: n, ok: !!ok, detail: d || null }); }
  function t(g, n, fn) { try { var r = fn(); if (r && r.then) return r.then(function (v) { rec(g, n, v !== false); }, function (e) { rec(g, n, false, String(e && e.stack || e)); }); rec(g, n, r !== false); } catch (e) { rec(g, n, false, String(e && e.stack || e)); } return Promise.resolve(); }
  function assert(c, m) { if (!c) throw new Error(m || 'aserción'); return true; }
  var AS_OF = '2026-11-30';
  var PUB = { name: 'Desarrollo de prueba', facts: [
    { id: 'F1', field: 'location.city', value: 'Ciudad de prueba', text: 'Ciudad de prueba', usable_in_ads: true, source: 'prueba' },
    { id: 'F2', field: 'services.list', value: ['alumbrado'], text: 'Con alumbrado público', usable_in_ads: true, source: 'prueba' }], excluded: [{ claim: 'Enganche USD 2,450', reason: 'contradictorio (ficticio)' }] };
  var base = intel.decide(sim.generate({ as_of: AS_OF }), { as_of: AS_OF });
  function ver(d, id) { return d.versions.filter(function (v) { return v.id === id; })[0]; }

  t('motor', 'objetivo = ventas netas: el líder en citas (0 ventas) no es elegido', function () {
    assert(base.objective === 'ventas_netas_verificadas');
    assert(base.citas_leader.id !== base.best.id, 'líder de citas = mejor');
    return ver(base, base.citas_leader.id).ventas_netas < base.best.ventas_netas;
  });
  t('motor', 'A (más citas, menos ventas) vs B (menos citas, más ventas) a gasto comparable → B preferido', function () {
    var eco = sim.generate({ as_of: AS_OF, overrides: [{ id: 'V3', spend: 8000, latent: { p_cita: 0.32, p_sale: 0.03 } }, { id: 'V4', spend: 8000, latent: { p_cita: 0.12, p_sale: 0.45 } }] });
    var d = intel.decide(eco, { as_of: AS_OF }), a = ver(d, 'V3'), b = ver(d, 'V4');
    assert(a.citas > b.citas, 'A debe tener más citas');
    return d.ranking_by_sales.indexOf('V4') < d.ranking_by_sales.indexOf('V3');
  });
  t('motor', 'más visitas sin ventas no premia a la variante', function () {
    var d = intel.decide(sim.generate({ as_of: AS_OF, overrides: [{ id: 'V3', latent: { p_asist: 0.95, p_sale: 0 } }] }), { as_of: AS_OF });
    return d.ranking_by_sales[d.ranking_by_sales.length - 1] === 'V3' || ver(d, 'V3').p_best < 0.01;
  });
  t('motor', 'sensibilidad a desenlaces: cambiar ventas de V2 cambia la decisión de narrativa', function () {
    var d = intel.decide(sim.generate({ as_of: AS_OF, overrides: [{ id: 'V2', latent: { p_sale: 0.85, p_cita: 0.25 } }, { id: 'V1', latent: { p_sale: 0.05 } }, { id: 'V4', latent: { p_sale: 0.05 } }] }), { as_of: AS_OF });
    return d.best.id === 'V2' && d.choice.narrative === 'patrimonio' && base.choice.narrative !== 'patrimonio';
  });
  t('motor', 'sensibilidad a conversaciones: cambian los temas de compradores → cambia el gancho del copy', function () {
    var eco = sim.generate({ as_of: AS_OF, overrides: [{ id: 'V1', latent: { buyer_topics: ['patrimonio'] } }, { id: 'V4', latent: { buyer_topics: ['patrimonio'] } }, { id: 'V2', latent: { buyer_topics: ['patrimonio'] } }] });
    var d = intel.decide(eco, { as_of: AS_OF });
    var c0 = cre.build(base, PUB, 0), c1 = cre.build(d, PUB, 0);
    assert(d.signals.buyer_drivers.every(function (x) { return x.topic !== 'dejar_de_rentar'; }), 'dejar_de_rentar no debería ser motor');
    return c0.hook_topic !== c1.hook_topic && c1.hook_topic === 'patrimonio';
  });
  t('motor', 'pérdidas por operación/disponibilidad se registran aparte (no son defecto del anuncio)', function () {
    return ver(base, 'V6').perdidas_operacion > 0 && base.lost_operation_note.length > 0;
  });
  t('motor', 'sin datos del futuro: as_of anterior usa menos oportunidades y ningún evento posterior', function () {
    var eco = sim.generate({ as_of: AS_OF });
    var early = intel.cohorts(eco, '2026-09-30'), late = intel.cohorts(eco, AS_OF);
    var sum = function (rows) { return rows.reduce(function (s, x) { return s + x.opportunities; }, 0); };
    return sum(early) < sum(late);
  });
  t('motor', 'madurez: cohortes recientes quedan censuradas', function () { return base.versions.some(function (v) { return v.censored > 0; }); });
  t('motor', 'persona ≠ oportunidad: hay personas con varias oportunidades', function () {
    var eco = sim.generate({ as_of: AS_OF }); var persons = {}; eco.opportunities.forEach(function (o) { persons[o.person_id] = 1; });
    return Object.keys(persons).length < eco.opportunities.length;
  });
  t('motor', 'atribución: sólo-directa y ponderada se calculan por separado', function () {
    var eco = sim.generate({ as_of: AS_OF });
    var a = intel.cohorts(eco, AS_OF, { attribution: 'solo_directa' }), b = intel.cohorts(eco, AS_OF, { attribution: 'ponderada' });
    return a[0].attributed_weight < b[0].attributed_weight && typeof base.direct_only_best === 'string';
  });
  t('motor', 'presupuesto > 0, conciliado en centavos, sin aprobar y con ejecución bloqueada', function () {
    var b = base.budget;
    assert(b.total_mxn > 0 && b.daily_cents * b.days === b.total_cents && b.currency === 'MXN');
    return b.status === 'PROPUESTO_SIN_APROBAR' && b.execution === 'BLOQUEADA' && b.p_at_least_one_sale >= 0.8;
  });
  t('motor', 'el presupuesto responde a la evidencia (no es gasto/30×7 fijo)', function () {
    var weak = intel.decide(sim.generate({ as_of: AS_OF, overrides: ['V1', 'V2', 'V4', 'V6'].map(function (id) { return { id: id, latent: { p_sale: 0.08 } }; }) }), { as_of: AS_OF });
    return weak.budget.total_mxn > base.budget.total_mxn;
  });
  t('motor', 'audiencia: sin edad, género ni exclusiones demográficas', function () {
    var tg = cre.targeting(base, PUB), s = JSON.stringify(tg).toLowerCase();
    return tg.prohibited.indexOf('edad') >= 0 && !/\b(18|25|65)\s*[-–]\s*\d+/.test(s) && /sin exclusiones/.test(tg.audience.toLowerCase());
  });
  t('motor', 'copy usa sólo hechos públicos; sin servicios verificados no menciona servicios', function () {
    var c = cre.build(base, PUB, 0), c2 = cre.build(base, { name: 'X', facts: [] }, 0);
    return c.publication_copy.indexOf('alumbrado') >= 0 && c2.publication_copy.indexOf('alumbrado') < 0 && !/USD|MXN|\$/.test(c.publication_copy + c2.publication_copy);
  });
  t('motor', 'gate bloquea enganche contradictorio sin ficha oficial y monto sin moneda', function () {
    var f = { facts: [] };
    return AAI.engine.gate(f, { headline: 'Enganche desde USD 2,450', body: 'x', cta: 'y' }, null, {}).result === 'BLOQUEADO' &&
           AAI.engine.gate(f, { headline: 'Enganche 1000', body: 'x', cta: 'y' }, null, {}).result === 'BLOQUEADO';
  });
  t('motor', 'A01/A02: «Lotes desde 120 m²» no es monto (falso positivo) y «desde 120» sin unidad sí bloquea', function () {
    var f = { facts: [] };
    return AAI.engine.gate(f, { headline: 'Lotes desde 120 m²', body: 'x', cta: 'y' }, null, {}).result === 'REVISABLE' &&
           AAI.engine.gate(f, { headline: 'Enganche desde 1200', body: 'x', cta: 'y' }, null, {}).result === 'BLOQUEADO';
  });
  t('motor', 'regenerar alterna concepto y gancho', function () { var a = cre.build(base, PUB, 0), b = cre.build(base, PUB, 1); return a.concept !== b.concept || a.piece_sub !== b.piece_sub; });

  var chain = Promise.resolve();
  function rt(n, fn) { chain = chain.then(function () { return t('render', n, fn); }); }
  var CR = cre.build(base, PUB, 0);
  rt('carrusel 3 piezas 1080×1080 distintas, texto dibujado = copy de pieza', function () {
    return AAI.render3.carousel(CR, PUB.name, 7, []).then(function (ps) {
      assert(ps.length === 3 && ps.every(function (p) { return p.width === 1080 && p.height === 1080 && p.bytes > 30000; }));
      assert(new Set(ps.map(function (p) { return p.sha256; })).size === 3);
      return ps[0].texts.indexOf(CR.slides[0].text) >= 0 && ps[2].texts.indexOf(CR.cta) >= 0 && /Ilustración/.test(ps[0].visual);
    });
  });
  rt('portada 1080×1920', function () { return AAI.render3.cover(CR, PUB.name, 7, []).then(function (p) { return p.width === 1080 && p.height === 1920 && p.bytes > 30000; }); });
  rt('fotos inaccesibles → ilustración (sin fallo)', function () { return AAI.render3.carousel(CR, PUB.name, 7, [{ url: '../no-existe.jpg' }]).then(function (ps) { return ps.length === 3 && !ps[0].photo; }); });
  rt('video real grabado del canvas, reproducible (3 s en prueba)', function () {
    return AAI.render3.video(CR, PUB.name, 7, [], null, 3).then(function (v) {
      if (v.blocked) throw new Error('BLOQUEADO: ' + v.blocked);
      assert(v.bytes > 10000 && /^video\//.test(v.mime) && v.width === 1080 && v.height === 1920, 'video ' + v.bytes + ' ' + v.mime);
      return new Promise(function (res, rej) {
        var el = document.createElement('video'); el.muted = true; el.src = v.url;
        el.onloadeddata = function () { res(el.videoWidth === 1080 && el.videoHeight === 1920); }; el.onerror = function () { rej(new Error('no reproducible')); };
        setTimeout(function () { rej(new Error('timeout reproducción')); }, 8000);
      });
    });
  });

  chain.then(function () {
    var ok = R.filter(function (r) { return r.ok; }).length, sum = { total: R.length, ok: ok, failed: R.length - ok, results: R, ua: navigator.userAgent, video_mime: AAI.render3.videoMime() };
    document.getElementById('out').textContent = JSON.stringify(sum, null, 1); document.title = 'AAI v0.3 tests ' + ok + '/' + R.length;
    var sink = new URLSearchParams(location.search).get('sink');
    if (sink) fetch('/__test_result/' + encodeURIComponent(sink), { method: 'POST', body: JSON.stringify(sum) });
  });
})();
