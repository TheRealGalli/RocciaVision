// Diagnostics on two opaque previews before transport compression. Treat
// each RGB8 channel equally. An error is a change, not a quality ranking.
function frame({width,height,data}) {
  if (![width,height].every(n=>Number.isInteger(n) && n>=1 && n<=384))
    throw new RangeError('difference: width and height must be integers in 1..384')
  if (!(data instanceof Uint8ClampedArray) || data.length!==width*height*4)
    throw new TypeError('difference: expected one RGBA8 Uint8ClampedArray')
  return {width,height,data}
}

// As in film review, assign pixels by their centres. Rectangles start at
// zero-based (x,y) from top left and extend width by height whole pixels.
const boundary=(i,size,count)=>Math.ceil(i*size/count-.5) || 0

export function pixelDifference(first,second) {
  const {width:w,height:h,data:left}=frame(first)
  const {width,height,data:right}=frame(second)
  if (width!==w || height!==h) throw new RangeError('difference: dimensions must match')
  const rows=Math.min(3,h), cols=Math.min(3,w)
  let sum=0,squares=0,max=0,changedPixels=0
  let xMin=w,yMin=h,xMax=-1,yMax=-1,peakRegion=null
  for (let j=0;j<rows;j++) {
    const top=boundary(j,h,rows), bottom=boundary(j+1,h,rows)
    for (let i=0;i<cols;i++) {
      const start=boundary(i,w,cols), end=boundary(i+1,w,cols)
      let total=0
      for (let y=top;y<bottom;y++) {
        let p=(y*w+start)*4
        for (let x=start;x<end;x++,p+=4) {
          if (left[p+3]!==255 || right[p+3]!==255)
            throw new RangeError('difference: expected opaque frames')
          const r=Math.abs(left[p]-right[p]), g=Math.abs(left[p+1]-right[p+1])
          const b=Math.abs(left[p+2]-right[p+2])
          if (!(r+g+b)) continue
          total+=r+g+b
          squares+=r*r+g*g+b*b
          max=Math.max(max,r,g,b)
          changedPixels++
          xMin=Math.min(xMin,x)
          yMin=Math.min(yMin,y)
          xMax=Math.max(xMax,x)
          yMax=Math.max(yMax,y)
        }
      }
      sum+=total
      const mae=total/((end-start)*(bottom-top)*3)
      // Ties retain the first cell in reading order.
      if (mae>(peakRegion?.mae??0)) peakRegion={x:start,y:top,width:end-start,height:bottom-top,mae}
    }
  }
  const pixels=w*h,channels=pixels*3
  const bounds=changedPixels?{x:xMin,y:yMin,width:xMax-xMin+1,height:yMax-yMin+1}:null
  return {mae:sum/channels,rmse:Math.sqrt(squares/channels),max,
    changedPixels,changedFraction:changedPixels/pixels,bounds,peakRegion}
}
