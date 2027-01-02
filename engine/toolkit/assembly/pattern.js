function bounded(value, field) {
  if (!Number.isFinite(value) || Math.abs(value) > 1e6)
    throw new RangeError(`repeat.${field} richiede valori finiti tra -1000000 e 1000000`);
  return value || 0;
}

function vector(value, field) {
  if (!Array.isArray(value) || value.length !== 3 || Object.keys(value).length !== 3)
    throw new TypeError(`repeat.${field} richiede [x,y,z]`);
  return [0, 1, 2].map(i => bounded(value[i], field));
}

// La copia 0 è il nodo originale. Ogni posa è relativa all'origine del genitore.
export function pattern(repeat) {
  if (repeat === undefined) return [{ offset: [0, 0, 0], axis: [0, 1, 0], angle: 0 }];
  if (!repeat || typeof repeat !== 'object' || Array.isArray(repeat) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(repeat)))
    throw new TypeError('repeat richiede un oggetto');
  const { count } = repeat;
  if (!Number.isInteger(count) || count < 1 || count > 256)
    throw new RangeError('repeat.count deve essere un intero da 1 a 256');

  const linear = Object.hasOwn(repeat, 'step');
  const fields = linear ? ['count', 'step'] : ['count', 'axis', 'angle'];
  for (const key of Object.keys(repeat)) {
    if (!fields.includes(key)) throw new TypeError(`repeat.${key} non ammesso con ${linear ? 'step' : 'axis'}`);
  }
  if (linear) {
    const step = vector(repeat.step, 'step');
    return Array.from({ length: count }, (_, i) => ({
      offset: step.map(x => bounded(i * x, 'offset')), axis: [0, 1, 0], angle: 0
    }));
  }
  const axis = vector(repeat.axis, 'axis');
  if (axis.every(x => x === 0)) throw new RangeError('repeat.axis non può essere nullo');
  const angle = Object.hasOwn(repeat, 'angle') ? bounded(repeat.angle, 'angle') : 360 / count;
  return Array.from({ length: count }, (_, i) => ({
    offset: [0, 0, 0], axis: [...axis], angle: bounded(i * angle, 'angle')
  }));
}
