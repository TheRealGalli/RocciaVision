import test from 'node:test';
import assert from 'node:assert/strict';
import { magnet } from '../../engine/machine/magnet.js';

const mu0 = 4e-7 * Math.PI;
const grid = (material, shape = [8, 4, 4], field = 100) => {
  const [nx, ny, nz] = shape;
  const muR = Array.from({ length: nx * ny * nz }, (_, i) =>
    material(i % nx, Math.floor(i / nx) % ny, Math.floor(i / (nx * ny))));
  return { shape, dx: .01, field, muR };
};
function near(a, b, tol = 1e-8) {
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-18), `${a} ≠ ${b}`);
}
function check(result, cfg) {
  assert.ok(result.converged && result.residual <= 1e-9);
  assert.equal(result.B.length, cfg.muR.length);
  assert.equal(result.H.length, cfg.muR.length);
  assert.ok(result.fluxResidual >= 0);
  near(result.fluxIn, result.fluxOut, 1e-7);
  for (let i = 0; i < cfg.muR.length; i++) {
    for (let d = 0; d < 3; d++) near(result.B[i][d], mu0 * cfg.muR[i] * result.H[i][d], 1e-12);
  }
}

test('mezzo uniforme e cella singola, campo imposto e flusso in Wb', () => {
  for (const shape of [[8,4,4], [1,1,1], [1,2,3], [7,1,1]]) {
    const cfg = grid(() => 5, shape, -90);
    const result = magnet(cfg);
    check(result, cfg);
    assert.equal(result.iterations, 0);
    for (const h of result.H) assert.deepEqual(h, [-90,0,0]);
    near(result.fluxIn, -90 * mu0 * 5 * shape[1] * shape[2] * cfg.dx ** 2);
  }
});

test('serie lungo X: B normale continuo, H inversamente proporzionale a muR', () => {
  const cfg = grid(x => x < 3 ? 1 : 50);
  const result = magnet(cfg);
  check(result, cfg);
  assert.ok(result.iterations > 0);
  const effective = 8 / (3 + 5 / 50);
  for (let i = 0; i < cfg.muR.length; i++) {
    near(result.B[i][0], mu0 * effective * cfg.field);
    near(result.H[i][0], effective * cfg.field / cfg.muR[i]);
    assert.ok(Math.hypot(...result.H[i].slice(1)) < 1e-9);
  }
  near(result.fluxOut, mu0 * effective * cfg.field * 16 * cfg.dx ** 2);
});

test('parallelo lungo Y e Z: H tangenziale continuo e permeabilità media aritmetica', () => {
  for (const material of [(x,y) => y < 2 ? 3 : 21, (x,y,z) => z < 2 ? 3 : 21]) {
    const cfg = grid(material);
    const result = magnet(cfg);
    check(result, cfg);
    for (let i = 0; i < cfg.muR.length; i++) {
      assert.deepEqual(result.H[i], [100, 0, 0]);
      near(result.B[i][0], mu0 * cfg.muR[i] * 100);
    }
    near(result.fluxIn, mu0 * 12 * 100 * 16 * cfg.dx ** 2);
  }
});

test('inclusione 3D: componenti trasverse, simmetria Y/Z, inversione e area', () => {
  const cfg = grid((x, y, z) => x < 3 && y < 2 && z < 2 ? 30 : 1);
  const result = magnet(cfg);
  check(result, cfg);
  const reverse = magnet({ ...cfg, field: -100, dx: .02 });
  check(reverse, cfg);
  near(reverse.fluxOut, -4 * result.fluxOut);
  const index = (x, y, z) => x + 8 * (y + 4 * z);
  const a = result.H[index(2, 1, 0)], b = result.H[index(2, 0, 1)];
  assert.ok(Math.abs(a[1]) > 1 && Math.abs(b[2]) > 1);
  near(a[1], b[2]);
  near(a[0], b[0]);
  near(a[2], b[1]);
  for (let i = 0; i < cfg.muR.length; i++)
    for (let d = 0; d < 3; d++) near(reverse.H[i][d], -result.H[i][d]);
  assert.deepEqual(magnet(cfg), result);
});

test('campo nullo anche tra materiali diversi', () => {
  const cfg = grid(x => x + 1, [4,2,1], 0);
  const result = magnet(cfg);
  check(result, cfg);
  assert.equal(result.iterations, 0);
  assert.equal(result.fluxResidual, 0);
  for (const v of [...result.H, ...result.B]) assert.deepEqual(v, [0,0,0]);
});

test('budget e input JSON rigorosi, senza accessori o dati non finiti', () => {
  const cfg = grid(() => 1, [1,1,1]);
  for (const patch of [{ shape: [0,1,1] }, { shape: [1,2.1,1] }, { shape: [1,1] },
    { shape: [65,1,1] }, { shape: [33,32,32] }, { dx: -1 }, { dx: 0 }, { dx: Infinity },
    { field: NaN }, { field: '100' }, { muR: [0] }, { muR: [-1] }, { muR: [Infinity] },
    { muR: [] }, { muR: [,] }, { muR: [1,2] }, { extra: 1 }, { field: Number.MIN_VALUE },
    { shape: [2,1,1], muR: [1,1e13] }]) assert.throws(() => magnet({ ...cfg, ...patch }));
  assert.throws(() => magnet({ ...cfg, shape: [64,64,64] }), /32768/);
  const bad = Object.defineProperty([1], 0, { get() { throw Error('getter eseguito'); } });
  assert.throws(() => magnet({ ...cfg, muR: bad }), TypeError);
  const valid = grid(() => 1, [64, 1, 1]);
  assert.equal(magnet(valid).B.length, 64);
});

test('il residuo ricalcolato segnala una soluzione limitata dalla precisione', () => {
  // At this contrast the potential in the last cell is too close to the
  // boundary value to reproduce the exact drop within 1e-9 in double precision.
  const result = magnet(grid(x => x ? 1e12 : 1, [2,1,1]));
  assert.equal(result.converged, false);
  assert.ok(result.iterations > 0 && result.iterations <= 1024);
  assert.ok(result.residual > 1e-9 && Number.isFinite(result.residual));
  assert.ok(result.fluxResidual > 0);
});
