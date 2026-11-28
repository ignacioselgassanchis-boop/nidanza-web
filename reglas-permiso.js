/* Reglas del permiso por nacimiento y cuidado del menor (art. 48.4 ET), en un solo sitio.
   Lo cargan la calculadora (/calculadora-baja-parental/), la portada y la app (/app/); los tests, desde Node.

   ===== CONFIG: lo que se toca sin programar =====
   · aviso.activo: true/false para mostrar u ocultar el aviso de la norma pendiente de convalidar.
   · aviso.texto: el texto que sale en la calculadora, en la portada y en la app.
   · aviso.regimenes: en qué regímenes sale (por id).
   · regimenes: uno por fila, del más nuevo al más antiguo. Se elige por la fecha del hecho causante
     (nacimiento, o resolución de adopción/acogimiento): la primera fila con desde <= fecha.
     obl = obligatorias tras el parto · flex = flexibles hasta los 12 meses · cuidado = hasta los 8 años.
     tramosCuidado: desde qué día se puede solicitar cada tanda de semanas de cuidado (bi / mono). */
(function (root) {
  'use strict';

  var CONFIG = {
    aviso: {
      activo: true,
      texto: 'Ampliación aprobada por RDL 42/2026, pendiente de convalidación en el Congreso.',
      regimenes: ['rdl42-2026']
    },
    regimenes: [
      { id: 'rdl42-2026', desde: '2026-11-26', norma: 'RDL 42/2026',
        bi:   { obl: 6, flex: 11, cuidado: 3 },
        mono: { obl: 6, flex: 22, cuidado: 6 },
        tramosCuidado: [ { bi: 2, mono: 4, desde: '2026-01-01' },
                         { bi: 1, mono: 2, desde: '2027-03-01' } ] },
      { id: 'rdl9-2025', desde: '2025-07-31', norma: 'RDL 9/2025',
        bi:   { obl: 6, flex: 11, cuidado: 2 },
        mono: { obl: 6, flex: 22, cuidado: 4 },
        tramosCuidado: [ { bi: 2, mono: 4, desde: '2026-01-01' } ] },
      // Nacimientos del 02/08/2024 al 30/07/2025: el RDL 9/2025 les da las semanas de cuidado hasta los 8 años
      // (solicitables desde el 01/01/2026), pero no amplía el primer año, que sigue en 16 (6 + 10).
      { id: 'rdl9-2025-retro', desde: '2024-08-02', norma: 'RDL 9/2025 (semanas de cuidado retroactivas)',
        bi:   { obl: 6, flex: 10, cuidado: 2 },
        mono: { obl: 6, flex: 10, cuidado: 4 },
        tramosCuidado: [ { bi: 2, mono: 4, desde: '2026-01-01' } ] },
      // Antes del 02/08/2024: régimen anterior, 16 semanas sin semanas de cuidado.
      { id: 'anterior', desde: '0000-01-01', norma: 'RDL 6/2019',
        bi:   { obl: 6, flex: 10, cuidado: 0 },
        mono: { obl: 6, flex: 10, cuidado: 0 },
        tramosCuidado: [] }
    ]
  };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // ISO 'AAAA-MM-DD' de una fecha local; las comparaciones van por texto, sin zonas horarias de por medio
  function aISO(f) {
    if (typeof f === 'string') return f.slice(0, 10);
    return f.getFullYear() + '-' + pad(f.getMonth() + 1) + '-' + pad(f.getDate());
  }

  function regimen(fecha) {
    var f = aISO(fecha), R = CONFIG.regimenes;
    for (var i = 0; i < R.length; i++) if (R[i].desde <= f) return R[i];
    return R[R.length - 1];
  }

  /* Cupo de semanas de UN progenitor.
     op.mono: familia monoparental · op.hijos: bebés del parto · op.disc: hijo con discapacidad.
     Las semanas extra (art. 48.6 ET: +1 por hijo desde el segundo, +1 por discapacidad) van a las flexibles. */
  function cupo(fecha, op) {
    op = op || {};
    var r = regimen(fecha), b = op.mono ? r.mono : r.bi, k = op.mono ? 'mono' : 'bi';
    var extra = Math.max(0, (op.hijos || 1) - 1) + (op.disc ? 1 : 0);
    var tramos = r.tramosCuidado.map(function (t, i) { return { semanas: t[k], desde: t.desde, texto: tramoTexto(t[k], i > 0) }; });
    return {
      regimen: r.id, norma: r.norma,
      obl: b.obl, flex: b.flex + extra, base: b.flex, extra: extra, cuidado: b.cuidado,
      primerAnio: b.obl + b.flex + extra,
      total: b.obl + b.flex + extra + b.cuidado,
      tramos: tramos,
      aviso: avisoPara(fecha)
    };
  }

  /* Semanas de cuidado que todavía no se pueden solicitar en 'dia': [{semanas, desde}] de los tramos aún cerrados. */
  function cuidadoCerrado(fecha, op, dia) {
    var d = aISO(dia);
    return cupo(fecha, op).tramos.filter(function (t) { return t.desde > d; });
  }

  /* Máximo de semanas NO obligatorias (flexibles + cuidado) que pueden empezar en 'dia' o antes.
     Con el RDL 42/2026 la 3.ª semana de cuidado no se puede programar antes del 01/03/2027. */
  function maxSemanasHasta(fecha, op, dia) {
    var c = cupo(fecha, op), d = aISO(dia), n = c.flex;
    c.tramos.forEach(function (t) { if (t.desde <= d) n += t.semanas; });
    return n;
  }

  /* Valida las semanas de cuidado programadas: 'inicios' son las fechas de inicio, en el orden en que se gastan.
     Devuelve los errores (vacío = todo bien). La semana n solo puede empezar cuando su tramo ya es solicitable,
     y nunca después de que el hijo cumpla 8 años. */
  function validarCuidado(fecha, op, inicios) {
    var c = cupo(fecha, op), err = [], orden = [];
    c.tramos.forEach(function (t) { for (var i = 0; i < t.semanas; i++) orden.push(t.desde); });
    var nac = aISO(fecha), lim8 = (+nac.slice(0, 4) + 8) + nac.slice(4);
    var ini = (inicios || []).map(aISO).slice().sort();
    ini.forEach(function (d, i) {
      if (i >= orden.length) { err.push({ semana: i + 1, inicio: d, motivo: 'sin-cupo', texto: 'No quedan semanas de cuidado: el cupo es de ' + c.cuidado + '.' }); return; }
      if (d < orden[i]) err.push({ semana: i + 1, inicio: d, desde: orden[i], motivo: 'antes-de-solicitable',
        texto: 'La ' + (i + 1) + '.ª semana de cuidado no se puede programar antes del ' + fechaLarga(orden[i]) + '.' });
      else if (d >= lim8) err.push({ semana: i + 1, inicio: d, motivo: 'fuera-de-plazo', texto: 'Las semanas de cuidado tienen que empezar antes de que el hijo cumpla 8 años.' });
      else if (d < nac) err.push({ semana: i + 1, inicio: d, motivo: 'antes-del-nacimiento', texto: 'Las semanas de cuidado no pueden empezar antes del nacimiento.' });
    });
    return err;
  }

  // 'las 2 semanas de cuidado' / 'la última semana de cuidado' / 'las 2 últimas semanas de cuidado'
  function tramoTexto(n, ultimas) {
    return (ultimas ? (n > 1 ? 'las ' + n + ' últimas semanas' : 'la última semana') : (n > 1 ? 'las ' + n + ' semanas' : 'la semana')) + ' de cuidado';
  }

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function fechaLarga(iso) { var p = aISO(iso).split('-'); return (+p[2]) + ' de ' + MESES[+p[1] - 1] + ' de ' + p[0]; }

  function avisoPara(fecha) {
    var a = CONFIG.aviso;
    return a.activo && a.regimenes.indexOf(regimen(fecha).id) >= 0 ? a.texto : null;
  }
  // Portada: sale mientras el flag esté activo, sin depender de una fecha concreta.
  function avisoGeneral() { return CONFIG.aviso.activo ? CONFIG.aviso.texto : null; }

  // Pinta el aviso en los elementos marcados con data-aviso-rdl (portada y páginas estáticas)
  function pintarAvisos(doc) {
    var t = avisoGeneral();
    [].forEach.call(doc.querySelectorAll('[data-aviso-rdl]'), function (el) {
      el.textContent = t || ''; el.hidden = !t;
    });
  }

  var API = { CONFIG: CONFIG, regimen: regimen, cupo: cupo, cuidadoCerrado: cuidadoCerrado,
    maxSemanasHasta: maxSemanasHasta, validarCuidado: validarCuidado, avisoPara: avisoPara,
    avisoGeneral: avisoGeneral, pintarAvisos: pintarAvisos, fechaLarga: fechaLarga, aISO: aISO };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else {
    root.ReglasPermiso = API;
    if (root.document) {
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', function () { pintarAvisos(root.document); });
      else pintarAvisos(root.document);
    }
  }
})(typeof window !== 'undefined' ? window : this);
