const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../core.js');
const fixture = require('../fixtures/synthetic-state.json');

test('conversión de ritmo y velocidad', () => {
  assert.equal(C.paceFromKmh(10), 360);
  assert.equal(C.kmhFromPace(360), 10);
  assert.equal(C.fmtPace(359.6), '6:00');
  assert.equal(C.parsePace('7:30'), 450);
  assert.equal(C.parsePace('ritmo'), null);
});

test('fechas locales: sumar días, lunes y diferencia', () => {
  assert.equal(C.addDays('2026-01-05', 2), '2026-01-07');
  assert.equal(C.mondayOf('2026-01-07'), '2026-01-05');
  assert.equal(C.diffDays('2026-01-05', '2026-01-12'), 7);
  assert.equal(C.weekday('2026-01-05'), 1);
});

test('formato de duración y distancia', () => {
  assert.equal(C.fmtDur(3661), '1:01:01');
  assert.equal(C.fmtDur(125), '2:05');
  assert.equal(C.fmtKm(5.236), '5,24');
});

test('bloques y repeticiones calculan duración y distancia', () => {
  const run = C.mkBlock('carrera', 10, 300);
  const walk = C.mkBlock('caminar', 2, C.WALK_PACE);
  const items = [C.mkRepeat(2, [run, walk])];
  assert.equal(C.flatten(items).length, 4);
  assert.equal(C.totalMin(items), 24);
  assert.ok(Math.abs(C.distKm(items) - (2 * (10 * 12 / 60 + 2 * 5 / 60))) < 1e-9);
});

test('mkBlock convierte ritmo min/km a km/h', () => {
  const block = C.mkBlock('carrera', 5, 360);
  assert.equal(block.kind, 'carrera');
  assert.equal(block.min, 5);
  assert.equal(block.kmh, 10);
});

test('makeWorkout produce una sesión planificada con bloques válidos', () => {
  const workout = C.makeWorkout('rodajeSuave', '2026-01-06', 20, 1, 420, false);
  assert.equal(workout.date, '2026-01-06');
  assert.equal(workout.kind, 'rodajeSuave');
  assert.equal(workout.status, 'planned');
  assert.ok(workout.items.length >= 2);
  assert.ok(C.totalMin(workout.items) > 0);
});

test('generateMaintenance crea sesiones dentro del horizonte solicitado', () => {
  const profile = C.defaultProfile();
  profile.preferred = [1, 3, 5];
  profile.joker = [0, 2, 4, 6];
  profile.noRun = [];
  profile.weeklySessions = 3;
  const plan = C.generateMaintenance(profile, new Set(), { date: '2026-01-05', hour: 8 }, { easyPace: 420, baseMin: 15 }, 2);
  assert.ok(plan.workouts.length > 0);
  assert.ok(plan.workouts.every(w => w.date >= '2026-01-05' && w.date <= '2026-01-18'));
  assert.ok(plan.workouts.every(w => w.status === 'planned'));
});

test('weightStats calcula último valor, extremos y variaciones con fixture sintético', () => {
  const stats = C.weightStats(fixture.weights, '2030-03-01');
  assert.equal(stats.current, 69);
  assert.equal(stats.min, 69);
  assert.equal(stats.max, 70);
  assert.equal(stats.change30, -0.5);
  assert.equal(stats.change90, null);
});

test('weightStats devuelve null cuando no hay registros', () => {
  assert.equal(C.weightStats([], '2030-03-01'), null);
});

test('fixture de ejemplo contiene solo datos sintéticos', () => {
  assert.match(fixture.goal.id, /^synthetic-/);
  assert.ok(fixture.runs.every(run => run.id.startsWith('synthetic-')));
  assert.equal(fixture.profile.weightKg, 70);
});
