import test from 'node:test';
import assert from 'node:assert/strict';
import { aero } from '../../engine/machine/aero.js';

const wing = Object.freeze({ span: 4, rootChord: 0.8, tipChord: 0.4, twistDeg: -2,
  alphaDeg: 5, speed: 20, density: 1.225, stations: 15 });
const pi = Math.PI;
function near(actual, expected, tolerance = 1e-11) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${actual} differs from ${expected} by more than ${tolerance}`);
}

test('elliptic reference: exact finite-wing slope, induced angle and minimum drag', () => {
  // For an elliptic chord only A1 survives. AR = 8, alpha_i = alpha / 5.
  const alpha = 5 * pi / 180;
  const cl = 2 * pi * alpha * 8 / 10;
  const cd = cl ** 2 / (8 * pi);
  for (const stations of [3, 14, 31]) {
    const out = aero({ ...wing, planform: 'elliptic', rootChord: 2 / pi,
      tipChord: 0, twistDeg: 0, stations });
    near(out.area, 2);
    near(out.aspectRatio, 8);
    near(out.cl, cl);
    near(out.cd, cd);
    near(out.lift, 245 * 2 * cl);
    near(out.drag, 245 * 2 * cd);
    for (const mode of out.fourier.slice(1)) near(mode, 0);
    for (const s of out.sections) {
      near(s.inducedDeg, 1);
      near(s.cl, cl);
      near(s.liftPerMetre, 245 * cl * (2/pi) * Math.sqrt(1 - (s.position[2]/2)**2));
    }
  }
});

test('twisted taper: full-span symmetry, local equation and force integrals', t => {
  for (const stations of [15, 16]) {
    const out = aero({ ...wing, stations });
    near(out.area, 2.4);
    assert.equal(out.sections.length, stations);
    assert.ok(out.cd > out.cl**2 / (pi * out.aspectRatio));
    let lift = 0, drag = 0, z = -2;
    for (const [i, s] of out.sections.entries()) {
      const other = out.sections[stations - i - 1];
      assert.ok(s.position[2] > z && s.position[2] < 2);
      z = s.position[2];
      near(z, -other.position[2]);
      near(s.liftPerMetre, other.liftPerMetre);
      near(s.chord, 0.8 - 0.2 * Math.abs(z));
      near(s.alphaDeg, 5 - Math.abs(z));
      near(s.cl, 2*pi * (s.alphaDeg - s.inducedDeg) * pi / 180);
      near(s.liftPerMetre, 245 * s.chord * s.cl);
      lift += s.liftPerMetre * s.weightMetres;
      drag += s.dragPerMetre * s.weightMetres;
    }
    near(lift, out.lift);
    near(drag, out.drag);
    if (stations === 15) t.diagnostic(JSON.stringify({ lift, drag, cl: out.cl, cd: out.cd }));
  }
});

test('taper converges with increasing odd-mode resolution', t => {
  const cases = [15, 31, 63, 127, 255].map(stations => aero({ ...wing, stations }));
  for (const key of ['cl', 'cd']) {
    const deltas = cases.slice(1).map((out, i) => Math.abs(out[key] - cases[i][key]));
    t.diagnostic(key + ' successive absolute changes: ' + deltas.join(', '));
    for (let i = 1; i < deltas.length; i++) assert.ok(deltas[i] < 0.4 * deltas[i - 1]);
    assert.ok(deltas.at(-1) / cases.at(-1)[key] < 0.0005);
  }
});

test('load reversal, twist, dynamic pressure, zero incidence and rest', () => {
  const a = aero(wing), rev = aero({ ...wing, alphaDeg: -5, twistDeg: 2 });
  near(rev.lift, -a.lift);
  near(rev.drag, a.drag);
  assert.ok(aero({ ...wing, twistDeg: 0 }).lift > a.lift);
  const fast = aero({ ...wing, speed: 40, density: wing.density / 2 });
  near(fast.lift, 2 * a.lift);
  near(fast.drag, 2 * a.drag);
  for (const out of [aero({ ...wing, alphaDeg: 0, twistDeg: 0 }), aero({ ...wing, speed: 0 })]) {
    near(out.lift, 0);
    near(out.drag, 0);
  }
  assert.deepEqual(aero(wing), a);
});

test('triangular tip and rectangular defaults are finite at interior stations', () => {
  const triangle = aero({ ...wing, tipChord: 0, stations: 255 });
  assert.ok(triangle.sections.every(s => s.chord > 0 && Object.values(s).flat().every(Number.isFinite)));
  const rectangle = aero({ span: 4, rootChord: 0.8, speed: 20, alphaDeg: 5 });
  near(rectangle.area, 3.2);
  assert.equal(rectangle.sections.length, 15);
});

test('rejects invalid units, unsupported fields, invalid shapes and accessors', () => {
  for (const bad of [false, null, [], {}, ...[ { speed: -1 }, { speed: Infinity },
    { density: 0 }, { span: -1 }, { rootChord: 0 }, { tipChord: -1 }, { stations: 2 },
    { stations: 256 }, { stations: 3.5 }, { alphaDeg: NaN }, { twistDeg: 12 },
    { planform: 'elliptic' }, { planform: 'delta' }, { speed: '10' }, { bank: 0 },
    { tipChord: undefined } ].map(overrides => ({ ...wing, ...overrides }))]) {
    assert.throws(() => aero(bad));
  }
  let reads = 0;
  assert.throws(() => aero({ ...wing, get density() { reads++; return 1; } }), /field/);
  assert.equal(reads, 0);
});
