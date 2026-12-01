/* AAI v0.3 · Ecosistema comercial SINTÉTICO (sin PII, determinista por semilla).
 * Produce EVENTOS por oportunidad: anuncio/versión → contacto atribuible → precalificación → cita →
 * asistencia → conversación con vendedor → propuesta económica/lote → decisión → cancelación/cobro/margen.
 * La "verdad latente" de cada versión vive sólo aquí; el motor de inteligencia (intel.js) únicamente lee
 * eventos y debe redescubrir qué atrae compradores. Todo es ficticio y está etiquetado como simulado. */
(function (root) {
  'use strict';

  function rng(seed) { var s = (seed >>> 0) || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length) % arr.length]; }
  function addDays(iso, d) { var t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); }

  // Versiones de anuncio (atributos observables) + verdad latente (oculta al motor).
  var VERSIONS = [
    { id: 'V1', name: 'Proyecto propio · video aéreo', attrs: { narrative: 'proyecto_propio', visual: 'foto_aerea', people: 'sin_personas', format: 'video', audience: 'amplia', channel: 'whatsapp' },
      spend: 9800, start: -120, latent: { contact_cost: 85, p_cita: 0.17, p_asist: 0.55, p_sale: 0.34, buyer_topics: ['dejar_de_rentar', 'construir_a_su_ritmo', 'patrimonio'], friction: ['ubicacion', 'forma_pago'] } },
    { id: 'V2', name: 'Patrimonio · carrusel de terreno', attrs: { narrative: 'patrimonio', visual: 'foto_terreno', people: 'sin_personas', format: 'carrusel', audience: 'amplia', channel: 'ig_msg_wa' },
      spend: 7400, start: -110, latent: { contact_cost: 95, p_cita: 0.14, p_asist: 0.5, p_sale: 0.22, buyer_topics: ['patrimonio', 'construir_a_su_ritmo'], friction: ['servicios', 'topografia'] } },
    { id: 'V3', name: 'Ubicación y servicios · gráfico', attrs: { narrative: 'ubicacion_servicios', visual: 'grafico', people: 'sin_personas', format: 'imagen', audience: 'intereses', channel: 'whatsapp' },
      spend: 8200, start: -115, latent: { contact_cost: 55, p_cita: 0.3, p_asist: 0.45, p_sale: 0.0, buyer_topics: [], friction: ['solo_informando', 'ubicacion', 'tamano_lote'] } },
    { id: 'V4', name: 'Proyecto propio · carrusel de terreno', attrs: { narrative: 'proyecto_propio', visual: 'foto_terreno', people: 'sin_personas', format: 'carrusel', audience: 'amplia', channel: 'whatsapp' },
      spend: 8100, start: -112, latent: { contact_cost: 110, p_cita: 0.13, p_asist: 0.6, p_sale: 0.4, buyer_topics: ['dejar_de_rentar', 'construir_a_su_ritmo'], friction: ['forma_pago'] } },
    { id: 'V5', name: 'Precio accesible · imagen con personas', attrs: { narrative: 'precio_accesible', visual: 'foto_personas', people: 'con_personas', format: 'imagen', audience: 'intereses', channel: 'messenger' },
      spend: 6300, start: -100, latent: { contact_cost: 60, p_cita: 0.16, p_asist: 0.4, p_sale: 0.08, buyer_topics: ['forma_pago'], friction: ['precio_distinto_al_anuncio', 'forma_pago'] } },
    { id: 'V6', name: 'Patrimonio · video con personas', attrs: { narrative: 'patrimonio', visual: 'foto_personas', people: 'con_personas', format: 'video', audience: 'amplia', channel: 'whatsapp' },
      spend: 7000, start: -105, latent: { contact_cost: 90, p_cita: 0.16, p_asist: 0.55, p_sale: 0.25, p_lost_operation: 0.55, buyer_topics: ['patrimonio'], friction: ['lote_no_disponible', 'hora_vendedor_distinta'] } }
  ];

  var TOPIC_TEXT = {
    dejar_de_rentar: 'Quiero dejar de pagar renta y tener algo propio.',
    construir_a_su_ritmo: 'Me interesa construir poco a poco, a mi ritmo.',
    patrimonio: 'Busco algo para la familia a largo plazo.',
    ubicacion: '¿Dónde queda exactamente? Me preocupa la distancia.',
    servicios: '¿Qué servicios tiene ya el terreno?',
    forma_pago: '¿Cómo son las formas de pago?',
    topografia: '¿El terreno es plano o tiene pendiente?',
    tamano_lote: 'Busco un lote más grande del que vi.',
    solo_informando: 'Solo estoy viendo opciones por ahora.',
    precio_distinto_al_anuncio: 'El precio no es el que entendí en el anuncio.',
    lote_no_disponible: 'El lote que quería ya no estaba disponible.',
    hora_vendedor_distinta: 'Me dieron otra hora y otro asesor.'
  };

  function generate(opts) {
    opts = opts || {};
    var seed = opts.seed || 20261130;
    var asOf = opts.as_of || '2026-11-30';
    var r = rng(seed);
    var scale = opts.scale || 4;   // historial sintético ampliado (150 días, varias campañas)
    var versions = JSON.parse(JSON.stringify(VERSIONS));
    versions.forEach(function (v) { v.spend = v.spend * scale; v.start = v.start - 80; });
    (opts.overrides || []).forEach(function (o) {   // para pruebas de sensibilidad
      var v = versions.filter(function (x) { return x.id === o.id; })[0];
      if (v) { Object.assign(v.latent, o.latent || {}); if (o.spend != null) v.spend = o.spend; if (o.attrs) Object.assign(v.attrs, o.attrs); }
    });
    var events = [], opps = [], personSeq = 0, oppSeq = 0;
    versions.forEach(function (v) {
      var L = v.latent;
      var n = Math.round(v.spend / L.contact_cost);
      for (var i = 0; i < n; i++) {
        var day = v.start + Math.floor(r() * 150);
        var date = addDays(asOf, day);
        // ~12 % de personas regresan con una segunda oportunidad (otro anuncio/producto): person_id ≠ opportunity_id
        var person = (personSeq > 5 && r() < 0.12) ? 'P-' + String(1 + Math.floor(r() * personSeq)).padStart(4, '0') : 'P-' + String(++personSeq).padStart(4, '0');
        var opp = 'O-' + String(++oppSeq).padStart(5, '0');
        var attrRoll = r();
        var attribution = attrRoll < 0.55 ? 'directa' : (attrRoll < 0.85 ? 'probable' : 'desconocida');
        var o = { opportunity_id: opp, person_id: person, version_id: v.id, first_contact: date, attribution: attribution, synthetic: true };
        opps.push(o);
        var ev = function (type, d, extra) { events.push(Object.assign({ event_id: opp + '-' + type, opportunity_id: opp, person_id: person, version_id: v.id, type: type, date: addDays(date, d), source: 'simulado', synthetic: true, consent: 'simulado' }, extra || {})); };
        ev('contacto', 0, { campaign_id: 'SIM-CAMP-LO', adset_id: 'SIM-SET-' + v.attrs.audience, ad_id: 'SIM-AD-' + v.id, creative_version: v.id + '.1', attribution: attribution });
        // precalificación: temas explícitos declarados (nunca atributos protegidos)
        var topics = [];
        var willCita = r() < L.p_cita, willAsist = willCita && r() < L.p_asist;
        var buys = willAsist && r() < L.p_sale;
        var lostOp = willAsist && !buys && L.p_lost_operation && r() < L.p_lost_operation;
        if (buys) topics = topics.concat(L.buyer_topics.filter(function () { return r() < 0.75; }));
        L.friction.forEach(function (t) { if (r() < (buys ? 0.15 : 0.45)) topics.push(t); });
        if (r() < 0.25) topics.push(pick(r, ['ubicacion', 'servicios', 'forma_pago', 'topografia']));
        topics = topics.filter(function (t, k) { return topics.indexOf(t) === k; });
        ev('precalificacion', 0, { topics: topics, text: topics.map(function (t) { return TOPIC_TEXT[t]; }).join(' '), transcript: 'ficticia' });
        if (!willCita) continue;
        ev('cita', 2);
        if (!willAsist) { ev('no_asistencia', 4, { reason_declared: r() < 0.5 ? pick(r, ['viaje', 'horario', 'hora_vendedor_distinta']) : null }); continue; }
        ev('asistencia', 4);
        ev('conversacion_vendedor', 4, { topics: topics.slice(0, 3), text: 'Conversación ficticia resumida: ' + topics.map(function (t) { return TOPIC_TEXT[t]; }).join(' ') });
        ev('propuesta_economica', 5, { offer_ref: 'SIM-OFERTA-1', lot_ref: 'SIM-LOTE-' + (1 + Math.floor(r() * 80)), currency: 'MXN' });
        if (buys) {
          ev('venta', 8, { amount_mxn: 0, margin_mxn: 26000 + Math.round(r() * 8000) });
          if (r() < 0.12) ev('cancelacion', 30, { reason_declared: 'cambio_de_planes' });
          else ev('cobro', 10, { amount_mxn: 15000 });
        } else {
          ev('perdida', 9, { reason_declared: lostOp ? pick(r, ['lote_no_disponible', 'hora_vendedor_distinta']) : (topics.indexOf('ubicacion') >= 0 ? 'ubicacion' : pick(r, ['aun_no_decide', 'forma_pago', 'tamano_lote'])),
                              loss_class: lostOp ? 'operacion_disponibilidad' : 'compatibilidad_o_decision' });
        }
      }
    });
    var spend = versions.map(function (v) { return { version_id: v.id, spend_mxn: v.spend, currency: 'MXN', synthetic: true }; });
    return { label: 'Ecosistema comercial SIMULADO (ficticio, sin personas reales)', seed: seed, as_of: asOf,
             versions: versions.map(function (v) { return { id: v.id, name: v.name, attrs: v.attrs }; }),  // sin verdad latente
             spend: spend, opportunities: opps, events: events.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }) };
  }

  root.AAI = root.AAI || {};
  root.AAI.sim = { generate: generate, TOPIC_TEXT: TOPIC_TEXT, _VERSIONS_FOR_TESTS: VERSIONS };
})(typeof window !== 'undefined' ? window : this);
