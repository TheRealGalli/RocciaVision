import { isProxy } from 'node:util/types';

const forbidden = new Set(['__proto__', 'prototype', 'constructor']);

// La radice conta come valore a profondità 0. I riferimenti condivisi
// contano a ogni occorrenza, come dopo il passaggio attraverso JSON.
export function validateJSON(input) {
  const ancestors = new Set();
  let remaining = 50000;
  function visit(value, path, depth) {
    if (depth > 48) throw new RangeError(path + ' supera la profondità massima di 48');
    if (--remaining < 0) throw new RangeError('assembly supera 50000 valori JSON');
    if (isProxy(value)) throw new TypeError(path + ' non ammette Proxy');
    if (!depth && (!value || typeof value !== 'object' || Array.isArray(value)))
      throw new TypeError('assembly richiede un oggetto JSON alla radice');
    if (value === null || typeof value === 'boolean' || Number.isFinite(value)) return;
    if (typeof value === 'string') {
      if (value.length > 256) throw new RangeError(path + ' supera 256 caratteri');
      return;
    }
    if (typeof value !== 'object')
      throw new TypeError(path + ' richiede valori JSON e numeri finiti');
    const array = Array.isArray(value);
    const proto = Object.getPrototypeOf(value);
    if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null)
      throw new TypeError(path + ' richiede un oggetto o array JSON semplice');
    if (ancestors.has(value)) throw new TypeError(path + ' contiene un riferimento ciclico');
    ancestors.add(value);
    if (array && value.length > remaining) throw new RangeError('assembly supera 50000 valori JSON');
    const keys = Reflect.ownKeys(value);
    if (array && keys.length !== value.length + 1)
      throw new TypeError(path + ' richiede un array denso senza proprietà extra');
    if (!array && keys.length > remaining) throw new RangeError('assembly supera 50000 valori JSON');
    for (let i = 0; i < (array ? value.length : keys.length); i++) {
      const key = array ? String(i) : keys[i];
      if (typeof key !== 'string' || key.length > 256 || forbidden.has(key))
        throw new TypeError(path + ' contiene una chiave vietata o oltre 256 caratteri');
      const field = array ? path + '[' + key + ']' : path + '.' + key;
      // Leggere il descrittore evita di eseguire codice fornito dall’ingresso.
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc?.enumerable || !Object.hasOwn(desc, 'value'))
        throw new TypeError(field + ' richiede un dato enumerabile presente senza getter o setter');
      visit(desc.value, field, depth + 1);
    }
    ancestors.delete(value);
  }
  visit(input, 'assembly', 0);
  return input;
}
