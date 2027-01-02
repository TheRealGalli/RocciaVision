// Scalar controls. Times are in seconds, values retain the caller's SI unit.
function finite(value, label) {
  if (!Number.isFinite(value)) throw new TypeError(label + ' must be a finite number');
  return value;
}

function checkArray(input, max, label) {
  if (!Array.isArray(input)) throw new TypeError(label + ' must be a JSON array');
  if (input.length < 1 || input.length > max)
    throw new RangeError(label + ' must contain 1 to ' + max + ' entries');
}

// Avoid overflowing b - a for opposite signs. Interpolate from the nearer end.
function linear(a, b, u) {
  if (u === 0 || a === b) return a;
  if (u === 1) return b;
  if ((a < 0) !== (b < 0)) return (1 - u) * a + u * b;
  return u <= 0.5 ? a + (b - a) * u : b + (a - b) * (1 - u);
}

/** Finite constant or 1–256 strictly increasing [seconds, value] pairs.
 * Times may be relative to any origin. Hold the first and last values outside. */
export function compileSignal(input) {
  if (typeof input === 'number') {
    finite(input, 'Constant');
    return time => {
      finite(time, 'Time (s)');
      return input;
    };
  }
  checkArray(input, 256, 'Signal');
  const times = [], values = [];
  for (let i = 0; i < input.length; i++) {
    const pair = input[i];
    if (!Array.isArray(pair) || pair.length !== 2)
      throw new TypeError(`Signal[${i}] must be [seconds, value]`);
    const t = finite(pair[0], `Signal[${i}] time (s)`);
    if (i && t <= times[i - 1])
      throw new RangeError(`Signal[${i}] time (s) must be strictly increasing`);
    times.push(t);
    values.push(finite(pair[1], `Signal[${i}] value`));
  }
  return time => {
    finite(time, 'Time (s)');
    let lo = 0, hi = times.length - 1;
    if (time <= times[lo]) return values[lo];
    if (time >= times[hi]) return values[hi];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (time < times[mid]) hi = mid;
      else lo = mid;
    }
    const a = times[lo], b = times[hi];
    // Measure from the nearer knot before division: 1 - u can round to
    // zero while the remaining time is still significant on a long ramp.
    const left = time - a, right = b - time;
    const offset = Math.min(left, right);
    const u = Number.isFinite(b - a) ? offset / (b - a)
      : (offset / 2) / (b / 2 - a / 2);
    return left <= right ? linear(values[lo], values[hi], u)
      : linear(values[hi], values[lo], u);
  };
}

/** External envelope, 1–1,000,000 finite samples at i / sampleRateHz seconds.
 * No normalization. Linear between samples, constant beyond the endpoints. */
export function envelopeSignal(samples, sampleRateHz) {
  checkArray(samples, 1_000_000, 'Envelope');
  finite(sampleRateHz, 'Sample rate (Hz)');
  if (sampleRateHz <= 0) throw new RangeError('Sample rate (Hz) must be positive');
  const last = samples.length - 1;
  const end = last / sampleRateHz;
  if (!Number.isFinite(end)) throw new RangeError('Envelope duration (s) must be finite');
  const values = new Float64Array(samples.length);
  for (let i = 0; i <= last; i++) values[i] = finite(samples[i], `Envelope[${i}]`);
  return time => {
    finite(time, 'Time (s)');
    if (time <= 0) return values[0];
    if (time >= end) return values[last];
    const position = time * sampleRateHz;
    const nearest = Math.round(position);
    if (time === nearest / sampleRateHz) return values[nearest];
    const i = Math.min(Math.floor(position), last - 1);
    return linear(values[i], values[i + 1], position - i);
  };
}
