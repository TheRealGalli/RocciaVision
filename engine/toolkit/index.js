// No user-provided paths or scripts. Each module is pure, and works offline.
export const areas=Object.freeze(['brief','recipes','assembly','camera','lighting','sync','budget','continuity','revision'])
function check(test,message){if(!test)throw new Error('vision_toolkit: '+message)}
function record(input){
  return !!input&&typeof input==='object'&&!Array.isArray(input)
}
const load=id=>import('./'+id+'.js')

export async function toolkit(args={}){
  check(record(args)&&Object.keys(args).every(k=>['area','input'].includes(k)),'expected area and input')
  const {area,input}=args
  if(area===undefined){
    check(input===undefined,'select an area for this input')
    return Promise.all(areas.map(async id=>({area:id,description:(await load(id)).info.description,guide:'toolkit-'+id})))
  }
  check(areas.includes(area),'unknown area')
  const {info,run}=await load(area)
  if(input===undefined)return {area,guide:'toolkit-'+area,...info}
  check(record(input)&&Buffer.byteLength(JSON.stringify(input))<=4194304,'input must be a JSON object up to 4 MiB')
  const result=await run(input)
  check(Buffer.byteLength(JSON.stringify(result))<=4194304,'result exceeds 4 MiB. Reduce the sample count or split the request')
  return result
}
