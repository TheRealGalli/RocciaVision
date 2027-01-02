function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function identifier(name, label) {
  if (typeof name !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(name))
    throw new TypeError(`${label} richiede un nome di 1–48 caratteri, lettera iniziale e poi lettere, cifre o _`);
}

// Risolve anche le quote inutilizzate. Al termine la mappa contiene solo numeri.
export function parameters(params = {}) {
  if (!record(params)) throw new TypeError('params richiede un oggetto');
  const names = Object.keys(params);
  if (names.length > 64) throw new RangeError('params ammette al massimo 64 quote');
  for (const name of names) identifier(name, 'params');

  const values = new Map(Object.entries(params));
  const pending = new Set();

  function lookup(name, label) {
    identifier(name, label);
    if (!values.has(name)) throw new RangeError(`${label} usa il parametro sconosciuto ${name}`);
    const value = values.get(name);
    if (Number.isFinite(value)) return value;
    if (pending.has(name)) throw new RangeError(`Ciclo in params: ${[...pending, name].join(' -> ')}`);
    pending.add(name);
    const result = resolve(value, `params.${name}`);
    pending.delete(name);
    values.set(name, result);
    return result;
  }

  function resolve(value, label = 'quota') {
    if (Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.startsWith('$')) return lookup(value.slice(1), label);
    if (!record(value) || !Object.hasOwn(value, 'param'))
      throw new TypeError(`${label} richiede un numero finito, $nome o {param, scale?, offset?}`);
    for (const key of Object.keys(value)) {
      if (!['param', 'scale', 'offset'].includes(key)) throw new TypeError(`${label}.${key} non ammesso`);
    }
    const scale = Object.hasOwn(value, 'scale') ? value.scale : 1;
    const offset = Object.hasOwn(value, 'offset') ? value.offset : 0;
    if (!Number.isFinite(scale) || !Number.isFinite(offset))
      throw new TypeError(`${label} richiede scale e offset numerici finiti`);
    const result = lookup(value.param, label) * scale + offset;
    if (!Number.isFinite(result)) throw new RangeError(`${label} produce una quota non finita`);
    return result;
  }

  for (const name of names) lookup(name, 'params');
  return resolve;
}
