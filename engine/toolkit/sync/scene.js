import {check,number,record} from './av.js'

const vector = (v, name, min = -1e9) => {
  check(Array.isArray(v) && v.length === 3, name + ' needs XYZ')
  for (const x of v) number(x,min,1e9,name)
}
const shapes = ['box','sphere','cylinder','capsule','torus']
const validId = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(id)

// Resolve writable components once. Never traverse a caller-provided property path.
export function scene(input, groups, count) {
  if (input.objects === undefined && input.lights === undefined) return null
  const {objects = [], lights = []} = input
  check(Array.isArray(objects) && Array.isArray(lights) && objects.length <= 128 &&
    lights.length <= 64 && count * (objects.length + lights.length) <= 4096, 'scene page too large')
  const ids = new Map()
  objects.forEach((o,i) => {
    record(o,'object',['id','shape','center','size','rotation','material'])
    check(validId(o.id) && !ids.has(o.id),'missing or duplicate object id')
    ids.set(o.id,i)
    check(shapes.includes(o.shape),'unsupported shape')
    vector(o.center,'center')
    vector(o.rotation,'rotation')
    vector(o.size,'size',1e-12)
    check(typeof o.material === 'string' && o.material.length > 0 && o.material.length <= 96,'invalid material')
  })
  lights.forEach(light => {
    record(light,'light',['position','color','power','radius'])
    vector(light.position,'position')
    check(typeof light.color === 'string' && /^#[0-9a-f]{6}$/i.test(light.color),'invalid light color')
    number(light.power,0,1e9,'power')
    number(light.radius,0,1e9,'radius')
  })
  const updates = []
  for (const [target,g] of groups) {
    if (target.startsWith('reaction.')) continue
    const object = /^object\.([A-Za-z0-9_-]+)\.(center|rotation)\.([xyz])$/.exec(target)
    const light = /^light\.(0|[1-9]\d?)\.(?:(position)\.([xyz])|(power|radius))$/.exec(target)
    check(object || light,'invalid scene target: ' + target)
    const [,id,vectorName,axis,scalar] = object || light
    const list = object ? 'objects' : 'lights'
    const index = object ? ids.get(id) : Number(id)
    const initial = (object ? objects : lights)[index]
    check(initial,'missing scene entry: ' + target)
    const component = 'xyz'.indexOf(axis)
    g.base ??= scalar ? initial[scalar] : initial[vectorName][component]
    updates.push((out,values) => {
      const row = out[list][index]
      const value = number(values[target],scalar ? 0 : -1e9,1e9,target)
      if (scalar) row[scalar] = value
      else row[vectorName][component] = value
    })
  }
  return values => {
    const out = {
      objects:objects.map(o => ({...o,center:[...o.center],rotation:[...o.rotation],size:[...o.size]})),
      lights:lights.map(l => ({...l,position:[...l.position]}))
    }
    for (const apply of updates) apply(out,values)
    return out
  }
}
