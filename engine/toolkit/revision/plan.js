// The parser builds a canonical representation: fixed key order, sorted sets.
export const different = (a,b) => JSON.stringify(a) !== JSON.stringify(b)
export const changedFields = (a,b,fields) => fields.filter(k => different(a[k],b[k]))

export function plan(before, after, sequence, triggers) {
  const added = [], removed = [], changed = [], relabeled = [], reuse = [], regenerate = [], reasons = []
  const dirty = new Set()
  for (const id of before.keys()) if (!after.has(id)) removed.push(id)
  for (const id of sequence) {
    const prev = before.get(id), next = after.get(id)
    const fields = prev ? changedFields(prev, next, Object.keys(next).filter(k => k !== 'label')) : []
    if (!prev) added.push(id)
    else {
      if (fields.length) changed.push(id)
      if (prev.label !== next.label) relabeled.push(id)
    }
    const causes = triggers(next, dirty)
    if (!prev || fields.length || causes.length) {
      dirty.add(id)
      regenerate.push(id)
      reasons.push({id, fields, causes: prev ? causes : ['added']})
    } else reuse.push(id)
  }
  return {dirty, result:{added, removed, changed, relabeled, regenerate, reuse, reasons}}
}

export function merge(ranges, end) {
  const out = []
  for (const [a,b] of ranges.sort((x,y) => x[0] - y[0])) {
    const stop = Math.min(end,b)
    if (stop <= a) continue
    const last = out.at(-1)
    if (last && last[1] >= a) last[1] = Math.max(last[1], stop)
    else out.push([a,stop])
  }
  return out
}

export function complement(ranges, end) {
  const out = []
  let cursor = 0
  for (const [a,b] of ranges) {
    if (a > cursor) out.push([cursor,a])
    cursor = b
  }
  if (cursor < end) out.push([cursor,end])
  return out
}
