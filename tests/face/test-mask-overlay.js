// Capture the projected 3D points without a DOM, a camera or a graphics driver.
import assert from 'node:assert/strict'
import {drawMask} from '../../live/mask.js'

const face={x:.5,y:.5,width:.636,height:.9}
function capture(patch={},look){
  const points=[],styles=new Set()
  let saved
  const ctx={
    globalAlpha:.7,fillStyle:'before',
    save(){saved={globalAlpha:this.globalAlpha,fillStyle:this.fillStyle}},
    restore(){Object.assign(this,saved)},
    beginPath(){},moveTo(){},
    arc(x,y,r){
      assert.ok([x,y,r].every(Number.isFinite)&&r>0)
      points.push([x,y,r])
    },
    fill(){
      assert.ok(this.globalAlpha>0 && this.globalAlpha<=.7)
      styles.add(this.fillStyle)
    }
  }
  assert.equal(drawMask(ctx,{...face,...patch},1000,1000,look),points.length)
  assert.equal(ctx.fillStyle,'before')
  assert.equal(ctx.globalAlpha,.7)
  return {points,styles}
}
const neutral=capture()
assert.equal(neutral.points.length,2600)
assert.ok(neutral.styles.has('#ffd448'))
const tint=capture({},{color:'#259acc',count:400})
assert.ok(tint.styles.has('#259acc'))
assert.equal(tint.points.length,400)
assert.equal(drawMask(null,null,1000,1000),0)
assert.equal(drawMask(null,{...face,roll:NaN},1000,1000),0)
assert.equal(drawMask(null,face,1000,1000,{count:0}),0)
assert.equal(capture({},{count:30000}).points.length,16000)

const count=(points,predicate)=>points.filter(([x,y])=>predicate(x,y)).length
const leftEye=(x,y)=>x>330&&x<395&&y>379&&y<409
const brow=(x,y)=>x>330&&x<395&&y>218&&y<253
const lips=(x,y)=>x>440&&x<560&&y>706&&y<773
const right=points=>points.filter(([x])=>x>500)
const wink=capture({blinkL:1}).points
const raised=capture({browL:1}).points
assert.ok(count(wink,leftEye)>count(neutral.points,leftEye)+25)
assert.ok(count(raised,brow)>count(neutral.points,brow)+30)
assert.deepEqual(right(wink),right(neutral.points))
assert.deepEqual(right(raised),right(neutral.points))
assert.ok(count(capture({jaw:1}).points,lips)<count(neutral.points,lips)*.1)
const mean=(points,index)=>points.reduce((sum,p)=>sum+p[index],0)/points.length
assert.ok(mean(capture({smile:1}).points,1)<mean(neutral.points,1)-1)

// Yaw culls the far cheek. Pitch is positive down. Roll turns clockwise.
const turn=capture({yaw:.47}).points
assert.ok(turn.length<neutral.points.length && mean(turn,0)>540)
assert.ok(mean(capture({yaw:-.47}).points,0)<460)
assert.ok(mean(capture({pitch:.5}).points,1)>530)
const rotated=capture({roll:Math.PI/2,x:.4,y:.3}).points
for(let i=0;i<rotated.length;i++){
  const [x,y]=neutral.points[i],[u,v]=rotated[i]
  assert.ok(Math.abs(u-(400-(y-500)))<1e-8 && Math.abs(v-(300+(x-500)))<1e-8)
}
assert.deepEqual(neutral,capture())
console.log('Mask overlay OK · 3D pose, asymmetric eyelids and brows, jaw, smile and budget')
