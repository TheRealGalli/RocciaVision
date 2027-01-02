// Inputs are canonical copies. Map order and enum order do not affect the API.
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const byId = list => Object.fromEntries(list.map(o => [o.id, o]))

export function diff(before, after) {
  const changes = []
  function note(path, kind, breaking = false) {
    changes.push({ path, kind, breaking })
  }
  function compareMap(path, a, b, compare) {
    for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      const field = path + '.' + key
      if (!Object.hasOwn(b, key)) note(field, 'removed', true)
      else if (!Object.hasOwn(a, key)) note(field, 'added')
      else if (!same(a[key], b[key])) compare(field, a[key], b[key])
    }
  }

  if (before.id !== after.id) note('id', 'renamed', true)
  compareMap('params', before.params, after.params, (path, a, b) => {
    if (a.type !== b.type) note(path + '.type', 'changed', true)
    else if (a.type === 'enum') {
      if (!same(a.choices, b.choices)) {
        const lost = a.choices.some(item => !b.choices.includes(item))
        note(path + '.choices', lost ? 'restricted' : 'extended', lost)
      }
    } else {
      for (const k of ['min','max']) {
        if (a[k] === b[k]) continue
        const lost = k === 'min' ? a.min < b.min : a.max > b.max
        note(path + '.' + k, lost ? 'restricted' : 'extended', lost)
      }
    }
    if (a.default !== b.default) note(path + '.default', 'changed')
  })
  compareMap('variants', before.variants, after.variants, path => note(path, 'changed'))
  const a = before.scene, b = after.scene
  compareMap('scene.objects', byId(a.objects), byId(b.objects), (path, left, right) => {
    for (const k of ['shape','enabled','repeat','center','size','rotation','material']) {
      if (same(left[k], right[k])) continue
      // Keep declarative edits visible even when the effective flag is unchanged.
      const breaking = k === 'enabled' ? !same(left.enabled ?? true, right.enabled ?? true)
        : k === 'shape' || k === 'repeat'
      note(path + '.' + k, 'changed', breaking)
    }
  })
  const oldIds = a.objects.map(o => o.id), newIds = b.objects.map(o => o.id)
  if (!same(oldIds.filter(id => newIds.includes(id)), newIds.filter(id => oldIds.includes(id)))) {
    note('scene.objects', 'reordered')
  }
  for (const k of ['camera','lights']) {
    if (same(a[k], b[k])) continue
    const kind = !a[k] ? 'added' : !b[k] ? 'removed' : 'changed'
    const breaking = k === 'camera' ? kind === 'removed'
      : (b.lights?.length ?? 0) < (a.lights?.length ?? 0)
    note('scene.' + k, kind, breaking)
  }
  return { compatible: !changes.some(c => c.breaking), changes }
}

// Compare an actual call in addition to the declared API. Limit examples so
// a multi-case diff never returns two complete scenes for every sample.
export function impact(before, after) {
  const old = byId(before.objects), next = byId(after.objects)
  const removed = Object.keys(old).filter(k => !Object.hasOwn(next, k))
  const added = Object.keys(next).filter(k => !Object.hasOwn(old, k))
  const retained = Object.keys(old).filter(k => Object.hasOwn(next, k))
  const changed = retained.filter(k => !same(old[k], next[k]))
  const reshaped = changed.filter(k => old[k].shape !== next[k].shape)
  const summary = ids => ({ count: ids.length, ids: ids.slice(0, 16) })
  return {
    compatible: !removed.length && !reshaped.length,
    identical: same(before, after),
    added: summary(added), removed: summary(removed), changed: summary(changed),
    reshaped: summary(reshaped), cameraChanged: !same(before.camera, after.camera),
    lightsChanged: !same(before.lights, after.lights)
  }
}
