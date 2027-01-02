// Fixed simulation step = 1/hz seconds. A call receives a duration, not a timestamp.
// hz: 1e-6..1e6 Hz. maxSteps: integer 1..65536 (default 8).
// steps is the work due now. alpha in [0,1) is the fraction of the next step.
// droppedSeconds reports only whole steps discarded on this call, never the residue.
export function compileClock(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(options)) ||
      Reflect.ownKeys(options).some(key => key !== 'hz' && key !== 'maxSteps')) {
    throw new TypeError('clock: expected a JSON object with hz and optional maxSteps')
  }
  function field(key, fallback) {
    const desc = Object.getOwnPropertyDescriptor(options, key)
    if (!desc && fallback !== undefined) return fallback
    if (!desc?.enumerable || !Number.isFinite(desc.value)) {
      throw new TypeError(`clock.${key}: expected a finite number`)
    }
    return desc.value
  }
  const hz = field('hz')
  const maxSteps = field('maxSteps', 8)
  if (hz < 1e-6 || hz > 1e6) throw new RangeError('clock.hz: expected 1e-6 to 1e6 Hz')
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 65536) {
    throw new RangeError('clock.maxSteps: expected an integer from 1 to 65536')
  }

  let alpha = 0, error = 0, roundoff = 0
  return function advance(elapsedSeconds, apply) {
    const saved = [alpha, error, roundoff]
    if (!Number.isFinite(elapsedSeconds)) throw new TypeError('elapsedSeconds: expected finite seconds')
    const ticks = elapsedSeconds * hz
    if (elapsedSeconds < 0 || ticks >= Number.MAX_SAFE_INTEGER) {
      throw new RangeError('elapsedSeconds: expected 0 <= elapsedSeconds * hz < 2^53 - 1')
    }

    // Split before adding so even a long pause cannot erase the previous fraction.
    let due = Math.floor(ticks)
    const fraction = ticks - due
    if (fraction > 0) {
      // Compensation handles the sum, but each seconds-to-ticks product also
      // rounds before the split. Bound that accumulated uncertainty in ticks.
      roundoff = Math.min(1e-12, roundoff + ticks * Number.EPSILON)
      const increment = fraction - error
      const sum = alpha + increment
      error = (sum - alpha) - increment
      const nearest = Math.round(sum)
      if ((nearest > 0 || due > 0) && Math.abs(sum - nearest) <= roundoff + 4 * Number.EPSILON) {
        due += nearest
        alpha = error = roundoff = 0
      } else {
        const carry = Math.floor(sum)
        due += carry
        alpha = sum - carry
      }
    }
    const steps = Math.min(due, maxSteps)
    if (apply) {
      try { apply(steps) }
      catch (errorThrown) {
        ;[alpha, error, roundoff] = saved
        throw errorThrown
      }
    }
    return { steps, alpha, droppedSeconds: (due - steps) / hz }
  }
}
