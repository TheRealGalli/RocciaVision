import assert from 'node:assert/strict'
import { test } from 'node:test'
import { run, info } from '../../engine/toolkit/assembly.js'

function near(a, b, tol = 1e-10) {
  assert.ok(Math.abs(a - b) <= tol, a + ' invece di ' + b)
}
function xyz(p, q, tol) {
  assert.equal(p.length, q.length)
  p.forEach((v, i) => near(v, q[i], tol))
}
// Calcolo indipendente, tre rotazioni elementari successive.
function rotate(point, angles) {
  const v = [...point]
  angles.forEach((deg, i) => {
    const j = (i+1)%3, k = (i+2)%3, a = deg * Math.PI / 180
    const c = Math.cos(a), s = Math.sin(a)
    const w = v[j] * c - v[k] * s
    v[k] = v[j] * s + v[k] * c
    v[j] = w
  })
  return v
}
const box = { id: 'beam', shape: 'box', size: [4,2,1] }
const model = (...objects) => run({ objects })
const one = patch => model({ ...box, ...patch })

test('esempio, ID e materiali deterministici, sorgente e copie isolate', () => {
  const input = structuredClone(info.example)
  const out = run(input)
  assert.deepEqual(out, JSON.parse(JSON.stringify(out)))
  assert.equal(out.pass, true)
  assert.equal(out.count, 4)
  assert.deepEqual(out.objects.map(o => o.id), ['pair[0]/rim','pair[0]/pin','pair[1]/rim','pair[1]/pin'])
  assert.deepEqual(out.objects.map(o => o.material), ['rubber','steel','rubber','steel'])
  xyz(out.bounds.size, [50,20,12])
  assert.deepEqual(input, info.example)
  out.objects[0].size[0] = 123
  assert.equal(out.objects[2].size[0], 20)
  input.params.wheel = 24
  const next = run(input)
  xyz(next.bounds.size, [54,24,12])
  assert.deepEqual(next.objects.map(o => o.id), out.objects.map(o => o.id))
  assert.equal(run(info.example).objects[0].size[0], 20)
})

test('quote concatenate, riferimenti, ripetizioni circolari attorno al genitore', () => {
  const params = { step: 5, d: { param: 'r', scale: 2 }, r: { param: 'step', offset: -4 } }
  const out = run({ params, objects: [{ id: 'hub', center: [8,2,4], children: [
    { id: 'roller', shape: 'cylinder', size: ['$d',4,'$d'], center: ['$step',0,0],
      repeat: { count: 4, axis: [0,2,0] } }
  ] }], checks: [
    { kind:'distance', a:'hub/roller[0]', b:'hub/roller[2]', target:{ param:'step',scale:2 } },
    { kind:'parallel', a:'hub/roller[1]', b:'hub/roller[2]' },
    { kind:'coaxial', a:'hub/roller[0]', b:'hub/roller[3]' }
  ] })
  ;[[13,2,4],[8,2,-1],[3,2,4],[8,2,9]].forEach((p,i) => xyz(out.objects[i].center,p))
  assert.deepEqual(out.checks.map(q => q.pass), [true,true,false])
  assert.equal(out.pass, false)
  near(out.volumeSum, 16 * Math.PI)
})

test('perno locale, composizione non commutativa e poli di Eulero', () => {
  const a = [37,31,-22], b = [-42,15,73]
  const root = { id:'hinge', center:[5,0,0], pivot:[1,0,0], axis:[0,0,4], angle:90,
    children: [{ id:'inner', rotation:a, children:[{ ...box, center:[2,1,3], rotation:b }] }] }
  const [o] = model(root).objects
  const [x,y,z] = rotate([2,1,3],a)
  xyz(o.center,[6-y,x-1,z])
  for (const p of [[1,0,0],[0,1,0],[0,0,1]]) {
    xyz(rotate(p,o.rotation),rotate(rotate(rotate(p,b),a),[0,0,90]))
    for (const pole of [-90,90]) {
      const r = [17,pole,39]
      xyz(rotate(p,one({ rotation:r }).objects[0].rotation), rotate(p,r))
    }
  }
})

test('assi locali, rotazioni esatte ai quarti e limiti di precisione', () => {
  for (const [shape,size,axis,coord] of [
    ['capsule',[1e-9,1e6,1e-9],[1,0,1],1],
    ['torus',[1e6,1e-9,1e6],[1,0,0],0]
  ]) near(one({ shape,size,axis }).bounds.size[coord],1e-9,1e-23)
  near(one({ size:[1e-9,1e6,1e-9], rotation:[90,0,0] }).bounds.size[1],1e-9,1e-23)
  const t = one({shape:'torus', size:[10,2,10], axis:[0,0,-1]})
  xyz(t.bounds.size,[10,10,2])
  near(t.volumeSum,8*Math.PI**2)
  const c = one({shape:'capsule', size:[2,8,2], axis:[3,4,0]})
  xyz(c.bounds.size,[5.6,6.8,2])
  near(c.volumeSum,Math.PI*(6+4/3))
})

test('raccordi 3D, estremi e verso del percorso dopo la rotazione', () => {
  const path = [[0,0,0],[3,4,0],[3,4,-2],[3,1,-2]]
  const r = [25,31,-43]
  const tube = { id:'hose', shape:'pipe', radius:.25, path, rotation:r }
  const flat = model(tube)
  assert.equal(flat.count,5)
  assert.equal(model({...tube,ends:'round'}).count,7)
  for (const [i,o] of flat.objects.slice(0,3).entries()) {
    for (const side of [0,1]) {
      const v = rotate([0,(side-.5)*o.size[1],0],o.rotation)
      xyz(o.center.map((x,j)=>x+v[j]),rotate(path[i+side],r))
    }
  }
  xyz(flat.objects[3].center,rotate(path[1],r))
  assert.equal(flat.objects[4].shape,'sphere')
  assert.equal(flat.warnings.length,1)
})

test('tornitura cilindrica esatta e scarto noto delle fasce di un cono', () => {
  const p = {id:'axis', shape:'lathe', profile:[[0,0],[2,1],[4,1]], slices:8, axis:[-1,0,0]}
  const out = model(p)
  assert.equal(out.count,9)
  assert.equal(out.objects[8].id,'axis/8')
  xyz(out.bounds.min,[-4,-1,-1])
  xyz(out.bounds.max,[0,1,1])
  near(out.maxRadialError,1/16)
  const exact = Math.PI*(2+2/3)
  near(exact-out.volumeSum,4*(exact-model({...p,slices:16}).volumeSum))
  assert.equal(model({...p,profile:[[0,1],[2,1]]}).maxRadialError,0)
})

test('rifiuta dati irregolari, cicli, ambiguità e controlli sospesi', () => {
  for (const bad of [null, [], {}, {objects:[]}, {objects:[box,box]}, {objects:[box],unit:'cm2'},
    {objects:[box],params:{a:'$b',b:'$a'}}, {objects:[box],modules:{a:[{id:'ref',use:'a'}]}},
    {objects:[box],checks:[{kind:'parallel',a:'beam',b:'unknown'}]}, {objects:[{id:'oops',use:'absent'}]}])
    assert.throws(() => run(bad))
  for (const patch of [{size:[1,-1,2]},{size:[0,1,1]},{size:[1,1,Infinity]},{axis:[0,0,0]},
    {rotation:[1,0,0],axis:[0,1,0]}, {repeat:{count:2,axis:[0,1,0],step:[1,2,3]}},
    {size:['$missing',1,1]},{shape:'sphere'},{shape:'capsule',size:[2,1,2]},
    {shape:'torus',size:[2,1,2]},{center:[1,,3]},{center:[1,2,1e7]}, {extra:1},{use:'x'}])
    assert.throws(() => one(patch))
  assert.throws(() => model({id:'invalid',shape:'pipe',path:[[0,0,0],[0,0,0]],radius:1}))
  assert.throws(() => model({id:'invalid',shape:'lathe',profile:[[1,2],[0,1]]}))
  assert.throws(() => run({get objects(){assert.fail()}}),/getter/)
  const loop = {objects:[]}
  loop.objects.push(loop)
  assert.throws(() => run(loop),/ciclico/)
})

test('soglia di espansione con moduli annidati e ID stabili', () => {
  const modules = { row:[{...box,repeat:{count:256,step:[5,0,0]}}] }
  const series = count => run({modules,objects:[{id:'stack',use:'row',repeat:{count,step:[0,3,0]}}]})
  const result = series(8)
  assert.equal(result.count,2048)
  assert.equal(result.objects.at(-1).id,'stack[7]/beam[255]')
  xyz(result.bounds.size,[1279,23,1])
  assert.throws(() => series(9), /2048/)
})

test('foro passante, settori sovrapposti e limite radiale su sezioni indipendenti', () => {
  for (const n of [6, 11, 24, 128]) {
    const out = model({id:'rim',shape:'sleeve',innerRadius:2,outerRadius:5,height:3,segments:n})
    assert.equal(out.count,n)
    near(out.maxRadialError,5*(1-Math.cos(Math.PI/n)))
    // Raggi nel piano XZ. Per ogni settore verificare l'intersezione con
    // le due facce tangenti e coprire l'intero angolo fra i vertici.
    for (const o of out.objects) {
      const radial = rotate([1,0,0],o.rotation)
      const mid = Math.hypot(...o.center)
      xyz(o.center,radial.map(x=>x*mid))
      near(mid-o.size[0]/2,2)
      near(Math.hypot(mid+o.size[0]/2,o.size[2]/2),5)
      near(Math.atan2(o.size[2]/2,mid+o.size[0]/2),Math.PI/n)
    }
    const polygonVolume = n * Math.tan(Math.PI/n) * ((5*Math.cos(Math.PI/n))**2 - 4) * 3
    assert.ok(out.volumeSum > polygonVolume)
  }
  assert.throws(() => model({id:'rim',shape:'sleeve',innerRadius:4.999,outerRadius:5,height:1,segments:6}),/sottile/)
})

test('ricette JSON della guida riproducibili, flangia ruotata e perni a contatto', async () => {
  const { readFile } = await import('node:fs/promises')
  const guide = await readFile(new URL('../../guides/toolkit-assembly.md',import.meta.url),'utf8')
  const examples = [...guide.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(m=>JSON.parse(m[1]))
  assert.deepEqual(examples[0],info.example)
  const outputs = examples.map(run)
  assert.ok(outputs.every(o=>o.pass))
  const flange = outputs[2]
  assert.equal(flange.count,39)
  for (const stud of flange.objects.slice(-6)) {
    near(stud.center[0]-stud.size[1]/2,3)
    near(Math.hypot(stud.center[1],stud.center[2]),18)
  }
  near(flange.maxRadialError,25*(1-Math.cos(Math.PI/32)))
})

test('gioco sul lato di un foro esagonale, assi opposti e posizioni non risolte', () => {
  function check(center, target=0, axis=[0,-1,0]) {
    const input = {
      params:{minimum:target},
      objects:[{ id:'mount', center:[8,2,-5], rotation:[27,-18,91], children:[
        { id:'sleeve',shape:'sleeve',innerRadius:4,outerRadius:7,height:6,segments:6 },
        { id:'shaft',shape:'cylinder',size:[6,8,6],center,axis }
      ]}],
      checks:[{kind:'bore',a:'mount/sleeve',b:'mount/shaft',target:'$minimum'}]
    }
    const result = run(input)
    assert.equal(result.pass,result.checks[0].pass)
    return result.checks[0]
  }
  const axial = check([0,5,0],1)
  near(axial.overlap,2)
  near(axial.value,1)
  assert.equal(axial.status,'clear')
  const corner = check([Math.sqrt(3)/2,0,.5])
  near(corner.value,1-Math.sqrt(3)/2)
  assert.equal(check([1,0,0]).status,'touching')
  assert.equal(check([.9,0,0],.2).status,'belowMinimum')
  assert.equal(check([1.1,0,0]).status,'interference')
  const far = check([0,7,0])
  assert.equal(far.status,'noOverlap')
  assert.equal(far.value,null)
  assert.equal(far.pass,false)
  const skew = check([0,0,0],0,[1,1,1])
  assert.equal(skew.status,'unresolved')
  assert.equal(skew.pass,false)
  assert.equal(skew.value,null)
})

test('dima da banco, posa in tre unità, gioco e superficie del cursore nella scena reale', async () => {
  const { readFile } = await import('node:fs/promises')
  const { fromAssembly } = await import('../../engine/solids/assembly.js')
  const { buildWorld } = await import('../../engine/solids/geometry.js')
  const guide = await readFile(new URL('../../guides/toolkit-assembly.md',import.meta.url),'utf8')
  const [recipe] = [...guide.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)]
    .map(m => JSON.parse(m[1])).filter(o => o.solids)
  const initial = run(recipe)
  assert.equal(initial.count,15)
  const ids = initial.solids.idMap
  for (const [unit,k] of [['mm',1],['cm',.1],['m',.001]]) {
    const data = structuredClone(recipe)
    data.unit = unit
    const scale = a => a.map(x => x*k)
    const [pin, arm] = data.objects
    const [hub,rail,cursor] = arm.children
    pin.size = scale(pin.size)
    for (const field of ['innerRadius','outerRadius','height']) hub[field] *= k
    for (const o of [rail,cursor]) {
      o.center = scale(o.center)
      o.size = scale(o.size)
    }
    cursor.joint.limits = scale(cursor.joint.limits)
    data.checks[0].target *= k
    for (const [angle,travel] of [[90,5],[-120,-20],[0,9],[90,5]]) {
      data.params = {angle, travel:travel*k}
      const saved = structuredClone(data)
      const out = run(data)
      assert.deepEqual(data,saved)
      assert.equal(out.pass,true)
      near(out.checks[0].value,.2*k)
      near(out.checks[0].overlap,4*k)
      const {scene,idMap} = out.solids
      assert.deepEqual(idMap,ids)
      assert.deepEqual(fromAssembly(JSON.parse(JSON.stringify(out))),out.solids)
      assert.equal(scene.objects.length,15)
      const t = angle*Math.PI/180
      const axis = [Math.cos(t),0,-Math.sin(t)]
      const [hinge,slide] = out.joints
      assert.deepEqual([hinge.id,slide.id],['arm','arm/cursor'])
      assert.deepEqual([hinge.unit,slide.unit],['deg',unit])
      xyz(slide.axis,axis)
      xyz(slide.pivot,scale([30*axis[0],6,30*axis[2]]))
      const marker = scene.objects.find(o=>o.id===idMap['arm/cursor'])
      const r = (30+travel)/1000
      xyz(marker.center,[r*axis[0],.006,r*axis[2]],1e-14)
      const hit = buildWorld(scene.objects).hit([r*axis[0],.02,r*axis[2]],[0,-1,0])
      assert.equal(scene.objects[hit.index].id,marker.id)
      near(hit.t,.012,1e-14)
      xyz(hit.normal,[0,1,0])
    }
  }
  const rejected = run({...recipe,checks:[{...recipe.checks[0],target:.3}]})
  assert.equal(rejected.pass,false)
  assert.equal(rejected.checks[0].status,'belowMinimum')
  assert.deepEqual(rejected.solids.idMap,ids)
})

test('giunti ripetuti, assi e perni mondo sotto due pose fisse non commutative', () => {
  const source = {unit:'mm',params:{angle:0},objects:[
    { id:'base',center:[10,20,30],pivot:[1,2,3],rotation:[0,0,90],children:[
      {id:'arm',center:[6,0,0],pivot:[1,2,1],rotation:[90,0,0],repeat:{count:4,axis:[0,1,0]},
        joint:{kind:'revolute',pivot:[1,0,0],axis:[0,4,0],value:'$angle',limits:[0,90]},
        children:[{...box,center:[3,0,0]}]}
    ]}
  ]}
  for (const [angle,tip] of [[0,[10,12,31]],[90,[8,14,31]]]) {
    const out = run({...source,params:{angle}})
    assert.equal(out.joints.length,4)
    assert.equal(out.joints[2].id,'base/arm[2]')
    xyz(out.joints[2].axis,[0,0,-1])
    xyz(out.joints[2].pivot,[10,14,31])
    xyz(out.objects[2].center,tip)
    out.joints[0].limits[0] = 2
    assert.deepEqual(out.joints[1].limits,[0,90])
  }
})

test('limiti del ponte e precisione alla soglia inferiore senza alterare la ricetta', () => {
  for (const [unit,a,b,min] of [['mm',.3,.2,.1],['cm',.03,.02,.01],['m',.0003,.0002,.0001]]) {
    const data = {unit, params:{a,d:{param:'a',offset:-b}},objects:[{...box,size:['$d',1,1]}]}
    const plain = run(data)
    assert.equal(plain.objects[0].size[0],a-b)
    const out = run({...data,solids:true})
    assert.equal(out.objects[0].size[0],min)
    assert.equal(out.solids.scene.objects[0].size[0],.0001)
    assert.ok(out.warnings.some(w=>w.includes('0.1 mm')))
    assert.equal(out.volumeSum,min)
    assert.deepEqual(run({...data,solids:false}),plain)
    assert.throws(()=>run({...data,solids:true,params:{d:min*.9999999}}),/beam.*size.*0.1 mm/)
  }
  const cone = {id:'cone',shape:'lathe',profile:[[0,.4],[8,0]],slices:8}
  assert.throws(()=>run({unit:'mm',solids:true,objects:[cone]}),/cone\/7.*0.1 mm/)
  assert.equal(run({unit:'mm',solids:true,objects:[{...cone,slices:4}]}).count,4)
  const series = n => run({solids:true,objects:[{id:'bank',repeat:{count:n,step:[0,1,0]},
    children:[{...box,repeat:{count:256,step:[1,0,0]}}]}]})
  assert.equal(series(2).solids.scene.objects.length,512)
  assert.throws(()=>series(3),/512/)
  assert.throws(()=>run({unit:'mm',objects:[{id:'tiny',shape:'torus',size:[7.820000000000001,3.91,7.820000000000001]}],solids:true}),/torus/)
})

test('rifiuta giunti incompleti o fuori corsa e opzioni ambigue', () => {
  const spec = {kind:'prismatic',axis:[1,0,0],value:1,limits:[-1,1]}
  for (const patch of [{kind:'slide'},{axis:[0,0,0]},{value:1.001},{limits:[2,1]},{pivot:[0,1,0]},
    {value:'$unknown'},{axis:[0,1]},{kind:'revolute',value:-1.1},{extra:true},{value:1e7}])
    assert.throws(()=>one({joint:{...spec,...patch}}))
  assert.throws(()=>one({joint:null}))
  assert.throws(()=>run({objects:[box],solids:{}}))
  assert.throws(()=>model({id:'group',repeat:{count:3,step:[1,0,0]},children:[
    {...box,joint:spec,repeat:{count:200,step:[0,1,0]}}
  ]}),/512 giunti/)
  const plain = model(box)
  assert.ok(!('solids' in plain) && !('joints' in plain))
})
