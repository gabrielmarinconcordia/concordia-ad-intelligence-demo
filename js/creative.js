/* AAI v0.3 · Dirección creativa derivada de la inteligencia (no plantilla fija).
 * Entrada: decisión del motor (intel.decide) + ficha pública verificada del desarrollo.
 * Sólo usa hechos con fuente pública; sin precio/enganche/plazos/distancias si no hay ficha oficial vigente.
 * El copy de publicación (largo, desarrollado) es distinto del texto corto dentro de la pieza. */
(function (root) {
  'use strict';

  var HOOKS = {
    dejar_de_rentar: ['Si hoy pagas renta, imagina que ese esfuerzo empieza a construir algo tuyo.', '¿Y si el siguiente pago fuera para algo tuyo?'],
    construir_a_su_ritmo: ['Empieza por el terreno y planea tu proyecto paso a paso.', 'Primero el terreno; tu proyecto, paso a paso.'],
    patrimonio: ['Un terreno propio es el punto de partida de un proyecto para los tuyos.', 'Algo propio, para hoy y para después.']
  };
  var FRICTION_LINES = {
    ubicacion: 'Te compartimos la ubicación oficial y el plano para que decidas con calma.',
    tamano_lote: 'Consulta medidas y disponibilidad vigente de los lotes.',
    precio_distinto_al_anuncio: 'Condiciones y precios vigentes, por escrito y sin sorpresas.',
    lote_no_disponible: 'Te confirmamos disponibilidad al momento de tu consulta.',
    hora_vendedor_distinta: 'Confirmamos tu visita con hora y asesor asignados.',
    solo_informando: 'Resuelve tus dudas por mensaje, sin compromiso.',
    forma_pago: 'Pregunta por las condiciones de pago vigentes.',
    servicios: 'Conoce el estado actual de los servicios del desarrollo.',
    topografia: 'Recorre el terreno y conoce sus características en sitio.'
  };
  var CONCEPTS = {
    proyecto_propio: { title: 'Que tu próximo proyecto sea tuyo.', alt: ['Tu próximo proyecto empieza aquí.', 'De la renta a lo propio.'] },
    patrimonio: { title: 'Un lugar propio para lo que viene.', alt: ['Patrimonio que empieza con un terreno.'] },
    ubicacion_servicios: { title: 'Conoce el terreno antes de decidir.', alt: ['Información clara antes de visitar.'] },
    precio_accesible: { title: 'Condiciones claras para empezar.', alt: ['Pregunta por las condiciones vigentes.'] }
  };

  function facts(pub, field) { return (pub.facts || []).filter(function (f) { return f.field === field && f.usable_in_ads; }); }

  function build(decision, pub, variantIndex) {
    variantIndex = variantIndex || 0;
    var c = decision.choice, sig = decision.signals;
    var concept = CONCEPTS[c.narrative] || CONCEPTS.proyecto_propio;
    var titles = [concept.title].concat(concept.alt);
    var title = titles[variantIndex % titles.length];
    var drivers = sig.buyer_drivers.map(function (x) { return x.topic; }).filter(function (t) { return HOOKS[t]; });
    var frictions = sig.frictions.map(function (x) { return x.topic; }).filter(function (t) { return FRICTION_LINES[t]; });
    var hookTopic = drivers[variantIndex % Math.max(1, drivers.length)] || 'patrimonio';
    var hook = HOOKS[hookTopic][variantIndex % 2];
    var name = pub.name, place = facts(pub, 'location.city')[0];
    var serv = facts(pub, 'services.list')[0];
    var delivery = facts(pub, 'delivery.note')[0];
    var lot = facts(pub, 'lots.size_from')[0];
    var lines = [hook];
    lines.push((name + (place ? ', en ' + place.value : '')).replace(/\.$/, '') + '.');
    if (lot && serv) lines.push(lot.text + ', ' + serv.text.charAt(0).toLowerCase() + serv.text.slice(1) + '.');
    else { if (lot) lines.push(lot.text + '.'); if (serv) lines.push(serv.text + '.'); }
    if (delivery) lines.push(delivery.text + '.');
    var fr = frictions.slice(0, 2).map(function (t) { return FRICTION_LINES[t]; });
    lines = lines.concat(fr);
    var emojiTest = variantIndex % 2 === 1;   // hipótesis a probar: emojis pertinentes (no causal)
    var cta = 'Envíanos un mensaje para conocer terrenos y condiciones vigentes.';
    var publication = lines.join(' ') + (emojiTest ? ' 📍 ' : ' ') + cta;
    var used = [place, lot, serv, delivery].filter(Boolean).map(function (f) { return { id: f.id, text: f.text, source: f.source, observed_at: f.observed_at }; });
    var slides = [
      { role: 'aspiración', text: title, sub: hook },
      { role: 'evidencia', text: lot ? lot.text : name, sub: [place ? name + ' · ' + place.value : name, serv ? serv.text : null].filter(Boolean).join(' · ') },
      { role: 'acción', text: 'Conoce terrenos y condiciones vigentes', sub: fr[0] || 'Resuelve tus dudas por mensaje.' }
    ];
    var script = [
      { t: '0–3 s', scene: 'Gancho', on_screen: variantIndex % 2 ? '¿Y si el siguiente pago fuera para algo tuyo?' : '¿Sigues pagando renta?', visual: 'Toma amplia del terreno' },
      { t: '3–8 s', scene: 'Producto', on_screen: name + (place ? ' · ' + place.value : ''), visual: 'Terreno y entorno' },
      { t: '8–13 s', scene: 'Evidencia', on_screen: [lot ? lot.text : null, serv ? serv.text : null].filter(Boolean).join(' · ') || 'Información oficial del desarrollo', visual: 'Vista cenital del terreno' },
      { t: '13–18 s', scene: 'Cierre', on_screen: title, visual: 'Cierre con llamado a la acción' },
      { t: '18–20 s', scene: 'CTA', on_screen: 'Envía un mensaje · condiciones vigentes', visual: 'Tarjeta final' }
    ];
    return { concept: title, hook_topic: hookTopic, piece_headline: title, piece_sub: hook, publication_copy: publication, cta: 'Enviar mensaje', cta_long: cta,
             slides: slides, video_script: script, emoji_test: emojiTest, claims_used: used,
             frictions_addressed: frictions.slice(0, 2), drivers_used: drivers.slice(0, 3),
             excluded_claims: (pub.excluded || []).map(function (x) { return x.claim + ' — ' + x.reason; }) };
  }

  function targeting(decision, pub) {
    var place = (pub.facts || []).filter(function (f) { return f.field === 'location.city' && f.usable_in_ads; })[0];
    return {
      audience: decision.choice.audience === 'amplia' ? 'Público amplio, sin exclusiones demográficas' : 'Público amplio recomendado (intereses sólo como prueba, no como filtro)',
      geography: (place ? place.value + ' y su zona metropolitana' : 'Zona comercial del desarrollo') + '; otras zonas sólo tras validar política y jurisdicción',
      special_category: 'Vivienda (categoría especial: sin segmentación por edad, género ni código postal)',
      placements: 'Ubicaciones automáticas (a validar)',
      destination: ({ whatsapp: 'Conversación por WhatsApp', ig_msg_wa: 'Instagram, Messenger y WhatsApp', messenger: 'Messenger' })[decision.choice.channel] || 'Conversación por mensaje',
      prohibited: ['edad', 'género', 'atributos protegidos o proxies', 'exclusiones demográficas', 'intereses como filtro automático'],
      status: 'Recomendación simulada; no es una configuración publicable'
    };
  }

  root.AAI = root.AAI || {};
  root.AAI.creative = { build: build, targeting: targeting, CONCEPTS: CONCEPTS, FRICTION_LINES: FRICTION_LINES };
})(typeof window !== 'undefined' ? window : this);
