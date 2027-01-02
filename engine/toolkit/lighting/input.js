import {objectBounds} from './bounds.js'
import {cross, sub, unit} from './framing.js'

const profiles = {
  matte:  ['#bcbcbc', .8, 0],
  steel:  ['#c5c9ca', .28, 1],
  gold:   ['#ffda88', .2, 1],
  satin:  ['#bcbcbc', .45, 0],
  glossy: ['#bcbcbc', .18, 0],
  metal:  ['#d4d7da', .24, 1],
  glass:  ['#13181b', .09, 0]
}
// Visual swatches matching the assembly adapter in solids/assembly.js.
const solidProfiles = {
  ...profiles,
  steel: ['#a7b0bc',.27,.93], aluminum: ['#c0c6ce',.34,.9],
  brass: ['#d2a055',.28,.93], copper: ['#cb8057',.29,.95],
  gold: ['#e4b453',.2,.97], rubber: ['#292a2c',.82,0]
}

function check(ok, message) {
  if (!ok) throw new RangeError('lighting · ' + message)
}
function data(obj,key) {
  const d = Object.getOwnPropertyDescriptor(obj,key)
  return d?.enumerable && Object.hasOwn(d,'value') && d.value !== undefined
}
function fields(o,keys,path) {
  check(o && typeof o === 'object' && !Array.isArray(o) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(o)), path+' richiede un oggetto JSON')
  for (const k of Reflect.ownKeys(o))
    check(keys.includes(k) && data(o,k), path+' · campo non ammesso '+String(k))
}
function array(a,min,max,path) {
  check(Array.isArray(a) && Object.getPrototypeOf(a) === Array.prototype &&
    a.length >= min && a.length <= max && Reflect.ownKeys(a).length === a.length+1,
    path+' richiede un array JSON di '+min+'…'+max+' elementi')
  for (let i=0;i<a.length;i++) check(data(a,i),path+'['+i+'] non valido')
}
function range(x,min,max,path) {
  check(Number.isFinite(x) && x >= min && x <= max,path+' fuori intervallo '+min+'…'+max)
  return x
}
function xyz(a,path,min=-1e6,max=1e6) {
  array(a,3,3,path)
  return a.map(x => range(x,min,max,path))
}
function hex(s,path) {
  check(typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s),path+' richiede #rrggbb')
  return s.toLowerCase()
}

function geometry(input) {
  check((input.bounds !== undefined) !== (input.objects !== undefined),'scegli bounds oppure objects')
  if (input.bounds !== undefined) {
    const b = input.bounds
    fields(b,['min','max','size'],'bounds')
    const min = xyz(b.min,'bounds.min',-2e6,2e6), max = xyz(b.max,'bounds.max',-2e6,2e6)
    check(min.every((v,i)=> v <= max[i]),'bounds.min supera bounds.max')
    if (b.size !== undefined) {
      const size = xyz(b.size,'bounds.size',0,4e6)
      check(size.every((x,i)=>Math.abs(max[i]-min[i]-x) <= 16*Number.EPSILON*
        Math.max(1,Math.abs(min[i]),Math.abs(max[i]),x)), 'bounds.size incoerente con min e max')
    }
    return {min,max}
  }
  const ids = new Set()
  array(input.objects,1,2048,'objects')
  return objectBounds(input.objects.map((o,i) => {
    const p = 'objects['+i+']'
    const keys = ['id','shape','center','size','rotation','material']
    if (input.solids?.unit === 'm') keys.push('round')
    fields(o,keys,p)
    if (o.round !== undefined) check(o.round===0,p+'.round richiede 0, oppure usa bounds')
    const {id,shape,rotation=[0,0,0]} = o
    check(typeof id === 'string' && id.length <= 192 &&
      /^[a-z0-9_-]+(?:\[\d+\])?(?:\/[a-z0-9_-]+(?:\[\d+\])?)*$/i.test(id) && !ids.has(id),p+'.id non valido o duplicato')
    ids.add(id)
    check(['box','sphere','cylinder','capsule','torus'].includes(shape),p+'.shape sconosciuta')
    if (o.material !== undefined) check(typeof o.material === 'string' && o.material.length <= 64 &&
      o.material.trim() && !/[\x00-\x1f]/.test(o.material),p+'.material non valido')
    const size = xyz(o.size,p+'.size',1e-9,1e6)
    const [w,h,d] = size
    if (shape !== 'box') check(w === d,p+' richiede diametri X e Z uguali')
    if (shape === 'sphere') check(w === h,p+' richiede tre diametri uguali')
    if (shape === 'capsule') check(h >= w,p+' richiede altezza almeno pari al diametro')
    if (shape === 'torus') check(w > 2*h,p+' richiede diametro esterno superiore al doppio dello spessore')
    return {shape,center:xyz(o.center,p+'.center'),size,rotation:xyz(rotation,p+'.rotation')}
  }))
}

function turntable(raw) {
  fields(raw,['unit','angles','maxDrift','balance'],'solids')
  const {unit,angles=[-30,0,30],maxDrift=1,balance=true} = raw
  check(['m','cm','mm'].includes(unit),'solids.unit richiede m, cm o mm')
  const poses = xyz(angles,'solids.angles',-75,75)
  check(poses[0]<0 && poses[1]===0 && poses[2]>0,'solids.angles richiede tre pose negativa, zero e positiva')
  range(maxDrift,0,16,'solids.maxDrift')
  check(typeof balance === 'boolean','solids.balance richiede un booleano')
  return {unit,angles:poses,maxDrift,balance}
}

function surface(input) {
  const palette = input.solids ? solidProfiles : profiles
  const {material='satin'} = input
  const name = typeof material === 'string' ? material : 'custom'
  if (typeof material === 'string') check(Object.hasOwn(palette,name),'material sconosciuto')
  else fields(material,['color','roughness','metal'],'material')
  const [color,roughness,metal] = name === 'custom' ?
    [material.color,material.roughness,material.metal] : palette[name]
  check(input.color === undefined || name !== 'custom','usa material.color per il materiale personalizzato')
  return {name,color:hex(input.color === undefined ? color : input.color,'color'),
    roughness:range(roughness,0,1,'roughness'),metal:range(metal,0,1,'metal')}
}

export function read(input) {
  fields(input,['bounds','objects','camera','aspect','material','color','colors','side','contrast','exposure','rim','softness','solids'],'input')
  const {aspect=1,contrast=3,exposure=0,rim=.65,side='left',colors={}} = input
  range(aspect,.1,10,'aspect')
  range(contrast,1,64,'contrast')
  range(exposure,-8,8,'exposure')
  range(rim,0,4,'rim')
  check(side === 'left' || side === 'right','side richiede left o right')
  fields(colors,['key','fill','rim'],'colors')
  const palette = ['key','fill','rim'].map(role => {
    const c = hex(colors[role] === undefined ? '#ffffff' : colors[role],'colors.'+role)
    check(c !== '#000000','colors.'+role+' non può essere nero')
    return c
  })
  const solids = input.solids === undefined ? null : turntable(input.solids)
  const bounds = geometry(input)
  if (solids) {
    // Assembly geometry is in the declared unit, camera and lights in metres.
    const scale = {m:1,cm:.01,mm:.001}[solids.unit]
    for (const k of ['min','max']) bounds[k] = bounds[k].map(v=>v*scale)
  }
  const center = bounds.min.map((x,i) => (x+bounds.max[i])/2)
  const radius = Math.hypot(...sub(bounds.max,bounds.min))/2
  check(radius >= 5e-7,'diagonale dei bounds inferiore a 1e-6')
  let camera
  if (input.camera === undefined) {
    const distance = radius/Math.sin(Math.atan(.84*Math.min(1,aspect)*Math.tan(Math.PI/9)))
    camera = {eye:[center[0],center[1],center[2]+distance],target:[...center],up:[0,1,0],fov:40}
  } else {
    fields(input.camera,['eye','target','up','fov'],'camera')
    const c = input.camera
    const eye = xyz(c.eye,'camera.eye',-1e10,1e10), target = xyz(c.target,'camera.target',-1e10,1e10), up = xyz(c.up,'camera.up')
    const view = sub(eye,target)
    check(Math.hypot(...view) >= 1e-9,'camera.eye e target troppo vicini')
    check(Math.hypot(...up) >= 1e-9 && Math.hypot(...cross(unit(up),unit(view))) >= 1e-6,
      'camera.up nullo o parallelo alla vista')
    camera = {eye,target,up,fov:range(c.fov,1,170,'camera.fov')}
  }
  if (solids) {
    check(radius>=5e-5,'solids richiede una diagonale di almeno 0,1 mm')
    check(Math.hypot(...sub(camera.eye,center))>1e-5,'solids richiede una camera esterna al centro')
  }
  const material = surface(input)
  const {softness=Math.max(1-material.roughness,material.metal)} = input
  range(softness,0,1,'softness')
  return {bounds,center,radius,camera,aspect,material,palette,side,contrast,exposure,rim,softness,solids}
}
