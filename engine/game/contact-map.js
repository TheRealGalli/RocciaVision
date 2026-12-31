// Camera-centred contact shadows for the solid metric layer only. A receiver
// stores (world Y, unscaled obscurance). Rows increase in world Z. The origin
// is the CENTRE of texel (0,0), snapped in whole texel steps as the eye moves.
export const CONTACT_SIDE=256
export const CONTACT_FLOATS=8+2*CONTACT_SIDE**2
const n=CONTACT_SIDE,area=n*n
const {min,max,ceil,floor,round,fround}=Math
const defaults={span:16,strength:.8,reach:2,maxActors:16}
const maxParts=256,maxVolumes=96,maxTotal=768
// Bound even the pathological case of hundreds of coincident floor slabs
// or many enormous articulated volumes. Process nearby actors first.
const surfaceBudget=524288,shadowBudget=1048576

function range(value,lo,hi,name){
  if(!Number.isFinite(value)||value<lo||value>hi)throw RangeError('contactMap.'+name)
}
export function validateContactMap(settings){
  if(settings===undefined)return
  if(!settings||typeof settings!=='object'||Array.isArray(settings))throw TypeError('contactMap')
  for(const key in settings)if(!Object.hasOwn(defaults,key))throw Error('contactMap.'+key)
  const {span=16,strength=.8,reach=2,maxActors=16}=settings
  range(span,2,128,'span')
  range(strength,0,1,'strength')
  range(reach,.05,16,'reach')
  range(maxActors,1,32,'maxActors')
  if(!Number.isInteger(maxActors))throw RangeError('contactMap.maxActors')
  return settings
}

// By default translate the simulation volumes to the displayed centre.
// Interpolated rigs instead transform rest anchors with the displayed pose.
// The conservative swept radius belongs to physics only. restRadius already
// includes the RVP-to-metre conversion and needs just the current stretch.
// A compound group's enclosing sphere must not fill gaps in the actual rig.
// Evenly sample the active flattened list when many actors share the budget.
function volumes(out,a,limit,offset,scratch){
  const pos=a.visual.position,parts=a.parts
  if(!parts?.length){
    const r=a.radius??a.motor.radius
    out[offset]=pos[0];out[offset+1]=pos[1]-(a.height===undefined?r:a.height*.5)
    out[offset+2]=pos[2];out[offset+3]=r
    return 1
  }
  const end=min(parts.length,maxParts)
  let count=0
  for(let i=0;i<end;i++)if(parts[i].health!==0)count+=parts[i].spheres?.length??1
  if(!count)return 0
  const visual=a.visual,present=visual.poseInterpolation===true
  const rig=present?visual.rig:null,scale=visual.scale??a.scale
  const yaw=visual.yaw??0,c=present?Math.cos(yaw):1,s=present?Math.sin(yaw):0
  const dx=pos[0]-a.center[0],dy=pos[1]-a.center[1],dz=pos[2]-a.center[2]
  const take=min(count,limit)
  let k=0,base=0
  for(let i=0;i<end&&k<take;i++){
    const p=parts[i]
    if(p.health===0)continue
    const next=base+(p.spheres?.length??1)
    const stretch=rig?.stretch(p.id)??1
    while(k<take){
      const index=floor((k+.5)*count/take)
      if(index>=next)break
      const q=p.spheres?p.spheres[index-base]:p
      const row=offset+k++*4
      if(present){
        const v=rig?rig.point(p.id,q.anchor,scratch):q.anchor
        const x=v[0]*scale,z=v[2]*scale,r=q.restRadius*stretch
        out[row]=pos[0]+c*x-s*z;out[row+1]=pos[1]+v[1]*scale-r
        out[row+2]=pos[2]+s*x+c*z;out[row+3]=r
      }else{
        out[row]=q.center[0]+dx;out[row+1]=q.center[1]+dy-q.radius
        out[row+2]=q.center[2]+dz;out[row+3]=q.radius
      }
    }
    base=next
  }
  return k
}

const topFirst=(a,b)=>b.max[1]-a.max[1]

/**
 * Call after world.frame(). The texture array is borrowed until the next
 * call. Record identity changes when the published pixels, grid or count
 * change. A static camera and static contact field need no repeated upload.
 */
export function createContactMap(settings){
  if(validateContactMap(settings)===undefined)return null
  const {span=16,strength=.8,reach=2,maxActors=16}=settings
  const step=span/n,inv=1/step,margin=max(step,.045)
  const data=new Float32Array(CONTACT_FLOATS),work=new Float32Array(CONTACT_FLOATS)
  const heights=new Float32Array(area),indices=new Uint16Array(area)
  const nearest=new Int32Array(maxActors),distance=new Float64Array(maxActors)
  const spheres=new Float64Array(4*maxTotal+2*maxActors),scratch=new Float64Array(3)
  const previous=new Float64Array(spheres.length)
  let previousLength=-1
  const runEnd=new Uint16Array(area),stamp=new Float32Array(area)
  let lastBoxes,ordered=[],sample,priorCount=0
  return function bake(world){
    const eye=world.camera.position
    const x0=fround((round(eye[0]*inv)-(n-1)*.5)*step)
    const z0=fround((round(eye[2]*inv)-(n-1)*.5)*step)
    const boxes=world.map.boxes,actors=world.actors
    const staticGeometry=boxes===lastBoxes
    if(!staticGeometry){
      ordered=boxes.slice(0,1024).sort(topFirst)
      lastBoxes=Object.isFrozen(boxes)?boxes:undefined
    }
    let selected=0
    if(strength&&ordered.length&&(world.player?.motor?.dimension??world.dimension)!==2){
      for(let i=0;i<actors.length;i++){
        const a=actors[i]
        if(a===world.player||!a.visual?.key||!(a.health>0)||a.spec?.castContact===false)continue
        const p=a.visual.position,dx=p[0]-eye[0],dz=p[2]-eye[2]
        const d=dx*dx+dz*dz+(p[1]-eye[1])**2
        if(selected===maxActors&&d>=distance[selected-1])continue
        let j=min(selected,maxActors-1)
        while(j>0&&d<distance[j-1]){
          nearest[j]=nearest[j-1];distance[j]=distance[j-1];j--
        }
        nearest[j]=i;distance[j]=d
        selected=min(maxActors,selected+1)
      }
    }
    let casters=0,used=0,receiverWork=0,shadowWork=0,firstRow=n,lastRow=-1
    const quota=selected?min(maxVolumes,floor(maxTotal/selected)):0
    // Cache only the compact numeric projection inputs. A stationary
    // animated actor can keep moving its joints independently of its body.
    let length=0
    for(let i=0;i<selected;i++){
      const actor=actors[nearest[i]]
      const count=volumes(spheres,actor,quota,length+2,scratch)
      if(!count)continue
      spheres[length]=actor.visual.position[1]
      spheres[length+1]=count
      length+=2+count*4
    }
    let unchanged=staticGeometry&&length===previousLength&&data[0]===x0&&data[1]===z0
    for(let i=0;i<length&&unchanged;i++)unchanged=spheres[i]===previous[i]
    if(unchanged)return sample
    for(let i=0;i<length;i++)previous[i]=spheres[i]
    previousLength=length
    if(priorCount)work.fill(0,8+sample.firstRow*2*n,8+(sample.lastRow+1)*2*n)
    for(let start=0,end;start<length;start=end){
      const ceiling=spheres[start],count=spheres[start+1]
      end=start+2+count*4
      let xMin=n,zMin=n,xMax=-1,zMax=-1,low=Infinity
      for(let j=start+2;j<end;j+=4){
        const x=(spheres[j]-x0)*inv,z=(spheres[j+2]-z0)*inv
        const radius=(1.35*spheres[j+3]+margin+.42*reach)*inv
        xMin=min(xMin,ceil(x-radius));xMax=max(xMax,floor(x+radius))
        zMin=min(zMin,ceil(z-radius));zMax=max(zMax,floor(z+radius))
        low=min(low,spheres[j+1]-reach)
      }
      xMin=max(0,xMin);xMax=min(n-1,xMax);zMin=max(0,zMin);zMax=min(n-1,zMax)
      if(xMax<xMin||zMax<zMin||low>ceiling)continue
      const cells=(xMax-xMin+1)*(zMax-zMin+1)
      let missing=cells,lowest=Infinity,highest=-Infinity
      for(let z=zMin;z<=zMax;z++)heights.fill(-Infinity,z*n+xMin,z*n+xMax+1)
      // Highest solid first. A wall intersecting the projection origin
      // occludes that column. An overhead ceiling is entirely irrelevant.
      for(const box of ordered){
        const lo=box.min,hi=box.max
        if(hi[1]<low)break
        if(lo[1]>ceiling)continue
        const l=max(xMin,ceil((lo[0]-x0)*inv)),r=min(xMax,floor((hi[0]-x0)*inv))
        const b=max(zMin,ceil((lo[2]-z0)*inv)),t=min(zMax,floor((hi[2]-z0)*inv))
        if(l>r||b>t)continue
        receiverWork+=(r-l+1)*(t-b+1)
        if(receiverWork>surfaceBudget)break
        const y=hi[1]<=ceiling?fround(hi[1]):Infinity
        if(Number.isFinite(y)){
          lowest=min(lowest,y)
          highest=max(highest,y)
        }
        for(let z=b;z<=t;z++){
          for(let k=z*n+l,last=z*n+r;k<=last;k++)if(heights[k]===-Infinity){
            heights[k]=y;missing--
          }
        }
        if(!missing)break
      }
      if(receiverWork>surfaceBudget)break
      if(missing===cells||lowest>highest)continue
      // Horizontal runs avoid per-texel tests and repeated computation
      // of the penumbra on flat surfaces. Segments without floors are skipped.
      for(let v=zMin;v<=zMax;v++){
        const row=v*n
        stamp.fill(0,row+xMin,row+xMax+1)
        let end=xMax
        for(let u=xMax;u>=xMin;u--){
          if(u<xMax&&heights[row+u]!==heights[row+u+1])end=u
          runEnd[row+u]=end
        }
      }
      let casts=false
      for(let j=start+2;j<end;j+=4){
        const x=(spheres[j]-x0)*inv,z=(spheres[j+2]-z0)*inv
        const bottom=spheres[j+1],core=1.35*spheres[j+3]+margin
        if(bottom-highest>=reach)continue
        const outer=(core+.42*min(reach,max(0,bottom-lowest)))*inv
        const l=max(xMin,ceil(x-outer)),r=min(xMax,floor(x+outer))
        const b=max(zMin,ceil(z-outer)),t=min(zMax,floor(z+outer))
        if(l>r||b>t)continue
        const cost=(r-l+1)*(t-b+1)
        if(shadowWork+cost>shadowBudget)break
        shadowWork+=cost
        let plane=NaN,weight=0,inverse=0
        for(let v=b;v<=t;v++){
          const dz=(v-z)*step,z2=dz*dz,row=v*n
          for(let u=l,right;u<=r;u=right+1){
            right=min(r,runEnd[row+u])
            const floorY=heights[row+u]
            if(!Number.isFinite(floorY))continue
            if(plane!==floorY){
              plane=floorY
              const gap=max(0,bottom-floorY),h=min(1,gap/reach),support=core+.42*gap
              weight=(1-h)*(1-h)*(1+2*h)
              inverse=1/(support*support)
            }
            if(!weight||z2*inverse>=1)continue
            const width=Math.sqrt(1/inverse-z2)*inv,last=min(right,floor(x+width))
            for(let col=max(u,ceil(x-width));col<=last;col++){
              const dx=(col-x)*step,w=1-(dx*dx+z2)*inverse
              stamp[row+col]=max(stamp[row+col],w*w*weight)
            }
          }
        }
      }
      for(let v=zMin;v<=zMax;v++){
        for(let k=v*n+xMin,last=v*n+xMax;k<=last;k++){
          const darkness=stamp[k]
          if(!darkness)continue
          casts=true
          const offset=8+k*2,floorY=heights[k]
          // Max union prevents a dense rig from darkening just because
          // its fit used more collision spheres. Prefer a higher receiver.
          if(work[offset+1]===0){
            indices[used++]=k
            firstRow=min(firstRow,v);lastRow=max(lastRow,v)
          }
          else if(work[offset]>floorY||(work[offset]===floorY&&work[offset+1]>=darkness))continue
          work[offset]=floorY;work[offset+1]=darkness
        }
      }
      if(casts)casters++
    }
    // A sparse comparison detects true changes, including disappearing
    // footprints. Empty texels always have both channels cleared.
    let changed=!sample||sample.casters!==casters||priorCount!==used||data[0]!==x0||data[1]!==z0
    for(let i=0;i<used&&!changed;i++){
      const p=8+indices[i]*2
      changed=data[p]!==work[p]||data[p+1]!==work[p+1]
    }
    if(!changed)return sample
    if(priorCount)data.fill(0,8+sample.firstRow*2*n,8+(sample.lastRow+1)*2*n)
    if(used){
      const offset=8+firstRow*2*n
      data.set(work.subarray(offset,8+(lastRow+1)*2*n),offset)
    }
    data[0]=x0;data[1]=z0;data[2]=step;data[3]=strength
    priorCount=used
    return sample=used?{data,casters,firstRow,lastRow}:{data,casters}
  }
}
