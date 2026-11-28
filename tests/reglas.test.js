// node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../reglas-permiso.js');

const BI = { mono: false }, MONO = { mono: true };
const resumen = c => [c.obl, c.flex, c.cuidado, c.total];

test('01/08/2024 · régimen anterior: 16 (6 + 10), sin semanas de cuidado', () => {
  assert.equal(R.regimen('2024-08-01').id, 'anterior');
  assert.deepEqual(resumen(R.cupo('2024-08-01', BI)), [6, 10, 0, 16]);
  assert.deepEqual(resumen(R.cupo('2024-08-01', MONO)), [6, 10, 0, 16]);
});

test('02/08/2024 · entran las semanas de cuidado del RDL 9/2025 (primer año sin ampliar)', () => {
  assert.equal(R.regimen('2024-08-02').id, 'rdl9-2025-retro');
  assert.deepEqual(resumen(R.cupo('2024-08-02', BI)), [6, 10, 2, 18]);
  assert.deepEqual(resumen(R.cupo('2024-08-02', MONO)), [6, 10, 4, 20]);
});

test('30/07/2025 y 31/07/2025 · el primer año pasa a 17 semanas', () => {
  assert.equal(R.cupo('2025-07-30', BI).total, 18);
  assert.deepEqual(resumen(R.cupo('2025-07-31', BI)), [6, 11, 2, 19]);
  assert.deepEqual(resumen(R.cupo('2025-07-31', MONO)), [6, 22, 4, 32]);
});

test('25/11/2026 · último día del RDL 9/2025: 19 y 32', () => {
  assert.equal(R.regimen('2026-11-25').id, 'rdl9-2025');
  assert.deepEqual(resumen(R.cupo('2026-11-25', BI)), [6, 11, 2, 19]);
  assert.deepEqual(resumen(R.cupo('2026-11-25', MONO)), [6, 22, 4, 32]);
  assert.equal(R.cupo('2026-11-25', BI).aviso, null);
});

test('26/11/2026 · RDL 42/2026: 20 (6 + 11 + 3) y 34 (6 + 22 + 6), con aviso', () => {
  assert.equal(R.regimen('2026-11-26').id, 'rdl42-2026');
  assert.deepEqual(resumen(R.cupo('2026-11-26', BI)), [6, 11, 3, 20]);
  assert.deepEqual(resumen(R.cupo('2026-11-26', MONO)), [6, 22, 6, 34]);
  assert.match(R.cupo('2026-11-26', BI).aviso, /RDL 42\/2026, pendiente de convalidación/);
});

test('acepta objetos Date en hora local', () => {
  assert.equal(R.regimen(new Date(2026, 10, 26)).id, 'rdl42-2026');
  assert.equal(R.regimen(new Date(2026, 10, 25)).id, 'rdl9-2025');
});

test('partos múltiples y discapacidad suman a las flexibles', () => {
  const c = R.cupo('2026-12-01', { mono: false, hijos: 2, disc: true });
  assert.deepEqual(resumen(c), [6, 13, 3, 22]);
});

test('3.ª semana de cuidado antes del 01/03/2027: se bloquea', () => {
  const nac = '2026-12-01';
  const err = R.validarCuidado(nac, BI, ['2027-01-04', '2027-01-11', '2027-02-15']);
  assert.equal(err.length, 1);
  assert.equal(err[0].semana, 3);
  assert.equal(err[0].motivo, 'antes-de-solicitable');
  assert.match(err[0].texto, /1 de marzo de 2027/);
  assert.deepEqual(R.validarCuidado(nac, BI, ['2027-01-04', '2027-01-11', '2027-03-01']), []);
  // monoparental: las semanas 5.ª y 6.ª
  const em = R.validarCuidado(nac, MONO, ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-03-08']);
  assert.deepEqual(em.map(e => e.semana), [5]);
});

test('en el primer año, antes del 01/03/2027 caben 13 semanas no obligatorias (11 + 2); desde esa fecha, 14', () => {
  assert.equal(R.maxSemanasHasta('2026-12-01', BI, '2027-02-28'), 13);
  assert.equal(R.maxSemanasHasta('2026-12-01', BI, '2027-03-01'), 14);
  assert.equal(R.maxSemanasHasta('2026-12-01', MONO, '2027-02-28'), 26);
  assert.equal(R.cuidadoCerrado('2026-12-01', BI, '2027-02-28').length, 1);
  // nacimientos anteriores no tienen 3.ª semana: nada cerrado
  assert.equal(R.cuidadoCerrado('2026-11-25', BI, '2026-12-01').length, 0);
});

test('semanas de cuidado fuera de plazo o sin cupo', () => {
  assert.equal(R.validarCuidado('2026-12-01', BI, ['2034-12-01'])[0].motivo, 'fuera-de-plazo');
  assert.equal(R.validarCuidado('2026-11-25', BI, ['2027-01-04', '2027-01-11', '2027-03-08'])[0].motivo, 'sin-cupo');
});

test('el aviso se apaga con el flag', () => {
  R.CONFIG.aviso.activo = false;
  try {
    assert.equal(R.cupo('2026-11-26', BI).aviso, null);
    assert.equal(R.avisoGeneral(), null);
  } finally { R.CONFIG.aviso.activo = true; }
});
