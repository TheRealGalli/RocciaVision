// scenefile.js: a scene named by a video: "ring" or "ring.json" of the project, a .glb file, or a scene written in place
import fs from'node:fs';import path from'node:path';import{createHash}from'node:crypto';import{TIME}from'./shape.js';import{parse,vars}from'./formula.js'
export function inside(base,f,where='scene'){const root=path.resolve(base),a=path.resolve(root,f);if(a!==root&&!a.startsWith(root+path.sep))throw new Error(`${where}: "${f}" is outside the project folder`);if(fs.existsSync(a)&&!fs.realpathSync(a).startsWith(fs.realpathSync(root)+path.sep))throw new Error(`${where}: "${f}" points outside the project folder`);return a}
// A file for an imported model, or a scene of ours ("extends" already solved).
export function sceneOf(s,base='.',where='scene',{particles=false}={}){
  if(typeof s==='string'&&/\.(glb|obj|stl|rvp)$/i.test(s)){
    if(!particles&&!/\.glb$/i.test(s))throw Error(`${where}: use world "model" with set.scene for .obj, .stl and .rvp`)
    const file=inside(base,s,where)
    if(!fs.existsSync(file))throw Error(`${where}: "${s}" is not in the project (use the tool asset)`)
    return {file}
  }
  const read=n=>{const f=inside(base,/\.json$/.test(n)?n:n+'.json',where);if(!fs.existsSync(f))throw new Error(`${where}: there is no scene "${n}" in the project`);return JSON.parse(fs.readFileSync(f,'utf8'))}
  const solve=(d,deep=0)=>{if(typeof d==='string')d=read(d);if(!d||typeof d!=='object')throw new Error(`${where}: the name of a scene, a .glb file, or a scene {"objects":[...]}`);if(!d.extends)return d;if(deep>6)throw new Error(`${where}: "extends" makes a circle`);const b=structuredClone(solve(d.extends,deep+1)),{extends:_,objects,...r}=d;Object.assign(b,r);if(Array.isArray(objects))b.objects=objects;else if(objects)for(const [n,v] of Object.entries(objects)){const i=b.objects.findIndex(o=>o.name===n);if(v===null){if(i>=0)b.objects.splice(i,1)}else if(i<0)b.objects.push({name:n,...v});else b.objects[i]={...b.objects[i],...v}}return b}
  const scene=structuredClone(solve(s));if(scene.acts||scene.shots)throw new Error(`${where}: this is a video, not a scene`);if(!scene.objects?.length&&!scene.sky)throw new Error(`${where}: it has no objects`);return{scene}}
// does anything in it depend on time or on the music?
export function lives(scene,signals=[]){const names=new Set([...TIME,...signals]),strings=[],walk=o=>{if(typeof o==='string')strings.push(o);else if(o&&typeof o==='object')for(const [k,v] of Object.entries(o))if(!['name','note','title','image','svg','text','font'].includes(k))walk(v)},uses=s=>{try{return[...vars(parse(s))].some(n=>names.has(n))}catch{return false}};for(let k=0;k<4;k++)for(const [n,v] of Object.entries(scene.vars||{}))if(typeof v==='string'&&uses(v))names.add(n);const {vars:_,...rest}=scene;walk(rest);return strings.some(uses)}
// changes when the scene, or one of the files it uses, changes
export function stamp(d,base='.'){const h=createHash('sha1');if(d.file){const s=fs.statSync(d.file);return h.update(d.file+s.size+s.mtimeMs).digest('hex')}h.update(JSON.stringify(d.scene));const walk=o=>{if(typeof o==='string'){if(/\.(png|jpe?g|webp|svg|gif|glb)$/i.test(o))try{const s=fs.statSync(path.resolve(base,o));h.update(o+s.size+s.mtimeMs)}catch{}}else if(o&&typeof o==='object')for(const v of Object.values(o))walk(v)};walk(d.scene);return h.digest('hex')}
