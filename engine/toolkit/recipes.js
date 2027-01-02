import { check, fields, name, normalize, overrides, record, snapshot } from './recipes/data.js'
import { expand } from './recipes/scene.js'
import { forRenderer } from './recipes/renderer.js'
import { diff, impact } from './recipes/diff.js'

export const info = {
  description: 'Validate, migrate, expand, compare or plan updates to local 3D recipes, optionally checking renderer compatibility.',
  example: {
    op: 'expand',
    recipe: {
      schema: 'vision.recipe/2', id: 'rail',
      params: { count: { type: 'integer', min: 1, max: 8, default: 3 } },
      variants: { long: { count: 6 } },
      scene: { objects: [
        { id: 'post', shape: 'cylinder', center: [0,1,0], size: [0.2,2,0.2],
          repeat: { count: { $param: 'count' }, step: [1,0,0] } }
      ] }
    },
    variant: 'long'
  }
}

function prepare(raw) {
  const recipe = normalize(raw)
  const defaults = Object.fromEntries(Object.entries(recipe.params).map(([k,def]) => [k, def.default]))
  const scene = expand(recipe, defaults)
  for (const [variant, values] of Object.entries(recipe.variants)) {
    try { expand(recipe, { ...defaults, ...values }) }
    catch (error) { throw new TypeError('variants.' + variant + ': ' + error.message) }
  }
  return { recipe, defaults, scene }
}

function instance({ recipe, defaults, scene }, { variant, values = {} }) {
  const { id, params, variants } = recipe
  if (variant !== undefined) {
    name(variant, 'variant')
    check(Object.hasOwn(variants, variant), 'variant', 'unknown variant ' + variant)
  }
  const resolved = { ...defaults, ...(variant === undefined ? {} : variants[variant]),
    ...overrides(values, params, 'values') }
  return { schema: 'vision.scene/1', id, variant: variant ?? null, values: resolved,
    scene: variant === undefined && !Object.keys(values).length ? scene : expand(recipe, resolved) }
}

// A proposed override must reproduce the old scene and all prior resolved
// values. Never drop the variant, rename a key or clamp a user choice.
function planCase(after, selection, previous, next, result) {
  const changedValues = Object.keys(previous.values).filter(k => previous.values[k] !== next.values[k])
  const status = !result.compatible ? 'blocked' : result.identical && !changedValues.length ? 'keep' : 'review'
  const plan = { ...result, status, selection, changedValues }
  if (!changedValues.length || previous.id !== next.id) return plan
  const values = { ...selection.values }
  for (const key of changedValues) values[key] = previous.values[key]
  const preserve = { ...selection, values }
  try {
    const restored = instance(after, preserve)
    if (JSON.stringify(restored.scene) === JSON.stringify(previous.scene) &&
        Object.keys(previous.values).every(k => previous.values[k] === restored.values[k])) {
      plan.preserve = preserve
    }
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
  }
  return plan
}

function compare(request) {
  const planning = request.op === 'planUpdate'
  fields(request, 'input', ['op','before','after'], ['cases'])
  const before = prepare(request.before), after = prepare(request.after)
  const result = diff(before.recipe, after.recipe)
  if (!planning && request.cases === undefined) return result
  check(Array.isArray(request.cases) && request.cases.length >= 1 && request.cases.length <= 8,
    'cases', 'expected 1..8 configurations')
  result.cases = request.cases.map((sample, index) => {
    fields(sample, 'cases.' + index, [], ['variant','values'])
    let previous, next
    try { previous = instance(before, sample) }
    catch (error) { throw new TypeError('cases.' + index + ' before: ' + error.message) }
    try { next = instance(after, sample) }
    catch (error) {
      if (!(error instanceof TypeError)) throw error
      const failure = { index, compatible: false, error: error.message }
      return planning ? { ...failure, status: 'blocked', selection: sample } : failure
    }
    const outcome = { index, ...impact(previous.scene, next.scene) }
    return planning ? planCase(after, sample, previous, next, outcome) : outcome
  })
  result.compatible &&= result.cases.every(c => c.compatible)
  if (planning) {
    result.from = request.before.schema
    result.to = after.recipe.schema
    result.status = !result.compatible ? 'blocked'
      : result.cases.every(c => c.status === 'keep') ? 'keep' : 'review'
  }
  return result
}

export function run(input) {
  const request = snapshot(input)
  check(record(request), 'input', 'expected a JSON object')
  const { op = 'expand' } = request
  if (op === 'diff' || op === 'planUpdate') return compare(request)
  check(['validate','migrate','expand'].includes(op), 'op', 'expected validate, migrate, expand, diff or planUpdate')
  fields(request, 'input', ['recipe'], op === 'expand' ? ['op','values','variant','renderer'] : ['op'])
  const prepared = prepare(request.recipe)
  const { recipe, scene } = prepared
  const { schema, id, params, variants } = recipe
  if (op === 'migrate') return { from: request.recipe.schema, to: schema, recipe }
  if (op === 'validate') return {
    valid: true, schema, id, params, variants: Object.keys(variants), defaultObjects: scene.objects.length
  }

  const output = instance(prepared, request)
  return request.renderer === undefined ? output : forRenderer(output, request.renderer)
}
