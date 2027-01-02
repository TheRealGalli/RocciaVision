// Right-handed XYZ, +Y up. Positions and distances in metres, time in seconds.
const axes = [0, 1, 2];

function xyz(v, label) {
  if (!Array.isArray(v) || v.length !== 3 || !axes.every(i => Number.isFinite(v[i])))
    throw new TypeError(label + ' must be three finite coordinates (m)');
  return v.slice();
}

// Shape-preserving Hermite slopes, weighted by the two actual time intervals.
// A hold or a reversal has zero slope. End tangents match the constant tails.
function velocity(keys, i, name, axis) {
  if (!i || i === keys.length - 1) return 0;
  const a = keys[i - 1], b = keys[i], c = keys[i + 1];
  const h = b.time - a.time, k = c.time - b.time;
  const left = (b[name][axis] - a[name][axis]) / h;
  const right = (c[name][axis] - b[name][axis]) / k;
  if (!Number.isFinite(left) || !Number.isFinite(right))
    throw new RangeError('Focus velocity exceeds finite m/s at key ' + i);
  if (!left || !right || Math.sign(left) !== Math.sign(right)) return 0;
  const w = (1 + k / (h + k)) / 3;
  return Math.abs(left) < Math.abs(right)
    ? left / (w + (1 - w) * (left / right))
    : right / (1 - w + w * (right / left));
}

function controls(keys, i, name) {
  const a = keys[i], b = keys[i + 1], third = (b.time - a.time) / 3;
  const p = axes.map(j => a[name][j] + third * velocity(keys, i, name, j));
  const q = axes.map(j => b[name][j] - third * velocity(keys, i + 1, name, j));
  return [a[name], p, q, b[name]];
}

// A cubic stays within its control hull. Bisect only ambiguous intervals.
// Fail closed if the view direction cannot be resolved within 40 bisections.
function separated([a, b, c, d], depth = 40) {
  if (axes.some(i => Math.min(a[i], b[i], c[i], d[i]) > 0 ||
                     Math.max(a[i], b[i], c[i], d[i]) < 0)) return true;
  if (!depth || !a.some(Boolean) || !d.some(Boolean)) return false;
  const mid = (p, q) => axes.map(i => p[i] / 2 + q[i] / 2);
  const ab = mid(a, b), bc = mid(b, c), cd = mid(c, d);
  const l = mid(ab, bc), r = mid(bc, cd), centre = mid(l, r);
  return separated([a, ab, l, centre], depth - 1) && separated([centre, r, cd, d], depth - 1);
}

function cubic([a, b, c, d], u) {
  const v = 1 - u;
  return axes.map(i => a[i] === d[i] ? a[i] : v ** 3 * a[i] + 3 * v * u * (v * b[i] + u * c[i]) + u ** 3 * d[i]);
}

function pose(eye, target) {
  const distance = Math.hypot(...axes.map(i => eye[i] - target[i]));
  if (!Number.isFinite(distance) || distance === 0)
    throw new RangeError('Eye and target must have a finite positive separation (m)');
  return { eye, target, distance };
}

/** Compile 1–256 strictly ordered {time, eye, target} keys into a C1 camera path. */
export function compileFocus(keys) {
  if (!Array.isArray(keys) || keys.length < 1 || keys.length > 256)
    throw new RangeError('Focus requires 1 to 256 keys');
  const track = Array.from(keys, (key, i) => {
    if (!key || Object.getPrototypeOf(key) !== Object.prototype ||
        Object.keys(key).length !== 3 || !Number.isFinite(key.time))
      throw new TypeError(`Key ${i} must contain time (s), eye and target`);
    const eye = xyz(key.eye, `Key ${i} eye`), target = xyz(key.target, `Key ${i} target`);
    pose(eye, target);
    return { time: key.time, eye, target };
  });
  for (let i = 1; i < track.length; i++) {
    if (track[i].time <= track[i - 1].time || !Number.isFinite(track[i].time - track[0].time))
      throw new RangeError(`Key ${i} needs increasing time and finite duration (s)`);
  }
  const segments = track.slice(1).map((_, i) => {
    const eye = controls(track, i, 'eye'), target = controls(track, i, 'target');
    const ray = eye.map((p, j) => axes.map(k => p[k] - target[j][k]));
    if (!ray.every(p => p.every(Number.isFinite)) || !separated(ray))
      throw new RangeError(`Eye and target collide or lose precision in segment ${i}`);
    return { eye, target };
  });
  return time => {
    if (!Number.isFinite(time)) throw new TypeError('Focus time (s) must be finite');
    let lo = 0, hi = track.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (time < track[mid].time) hi = mid;
      else lo = mid;
    }
    const a = track[lo], b = track[hi];
    if (time <= a.time) return pose(a.eye.slice(), a.target.slice());
    if (time >= b.time) return pose(b.eye.slice(), b.target.slice());
    const u = (time - a.time) / (b.time - a.time);
    return pose(cubic(segments[lo].eye, u), cubic(segments[lo].target, u));
  };
}

/** Mean XYZ in metres of one RVP part. Input is the native payload without header.
 * Pass the measured positive metresPerUnit unless positions are already in metres. */
export function partCentroid(points, part, metresPerUnit = 1) {
  if (!(points instanceof Float32Array) || !points.length || points.length % 12 || points.length > 12_000_000)
    throw new TypeError('Expected Float32Array with 1 to 1000000 rows of 12 floats');
  const validId = id => Number.isInteger(id) && id >= 0 && id <= 0xffffff;
  if (!validId(part)) throw new RangeError('Part ID must be an integer from 0 to 16777215');
  if (!Number.isFinite(metresPerUnit) || metresPerUnit <= 0)
    throw new RangeError('metresPerUnit must be finite and positive');
  let count = 0;
  const sum = [0, 0, 0];
  for (let i = 0; i < points.length; i += 12) {
    const id = points[i + 11];
    if (!validId(id)) throw new RangeError('Invalid part ID at row ' + i / 12);
    if (id !== part) continue;
    count++;
    for (let j = 0; j < 3; j++) sum[j] += points[i + j];
  }
  if (!count) throw new RangeError('Missing part ' + part);
  return xyz(sum.map(value => value / count * metresPerUnit), 'Part centroid');
}
