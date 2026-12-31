// Inputs are the normalized layer shares from readAct, not the incoming recipe.
// The final layer absorbs any unreserved remainder, as in the original shader.
export function layerQuotas(layers,N){
  const first=layers.length>=2?Math.min(N,Math.round(layers[0].share*N)):N
  const second=layers.length===3?Math.min(N,Math.round((layers[0].share+layers[1].share)*N)):N
  return [first,second]
}

export function layerCounts(layers,N){
  const [a,b]=layerQuotas(layers,N)
  return [a,b-a,N-b].slice(0,layers.length)
}

// Only the lookup of a model row changes. Keep i for the image, mark,
// timing, illumination and material variation. A cell's sign always
// uses the very same row and layer as the point at its centre.
const legacy=`
fn rv_quota_layer(i:u32,cum:vec2f)->u32{
  let c=h(i,90u);var l=0u;if(c>=cum.x){l=1u;}if(c>=cum.y){l=2u;}return l;
}
fn rv_model_row(i:u32,n:f32)->u32{return u32(h(i,51u)*n*.99999);}
`

// u.b[32] holds four exact point counts at the cumulative boundaries.
// Each row has W/8 blocks. Every operation below rotates one coordinate
// by an offset computed from coordinates held fixed, so the map is bijective.
const quotaWGSL=`
var<private> rvQuotaRank:u32;
fn rv_quota_shift(index:u32,channel:u32,span:u32)->u32{
  return min(span-1u,u32(h(index,channel)*f32(span)));
}
fn rv_quota_rank(i:u32)->u32{
  let y=i/W;
  let x=i-y*W;
  let blocks=W/8u;
  let lane=x&7u;
  let a=(x/8u+rv_quota_shift(y*8u+lane,1941u,blocks))%blocks;
  let b=(lane+rv_quota_shift(y*blocks+a,1942u,8u))&7u;
  let c=(a+rv_quota_shift(y*8u+b,1943u,blocks))%blocks;
  let d=(b+rv_quota_shift(y*blocks+c,1945u,8u))&7u;
  let column=d*blocks+c;
  // Scramble the low row bits since glyph centres often sample just
  // one row out of eight, and RVP lengths are often powers of two.
  let row=(y+rv_quota_shift(column,1944u,H))%H;
  let start=(row/16u)*16u;
  let extent=min(16u,H-start);
  let baseIndex=column*H+start;
  let phase=row-start+rv_quota_shift(baseIndex,1946u,extent);
  return baseIndex+select(phase,phase-extent,phase>=extent);
}
fn rv_quota_layer(i:u32,cum:vec2f)->u32{
  // Each layer owns a contiguous interval of ranks. A shifted interval
  // still covers every row once per complete cycle. Points that stay in
  // their layer preserve their address if the shares change at a cut.
  let rank=rv_quota_rank(i);
  rvQuotaRank=rank;
  if(rank<u32(cum.x)){return 0u;}
  if(rank<u32(cum.y)){return 1u;}
  return 2u;
}
fn rv_model_row(i:u32,n:f32)->u32{return rv_balanced_row(rvQuotaRank,u32(n));}
`

// The input is a dense request number before visibility/dust
// culling. With n <= 1,000,000 every wrap visits all n source rows
// once. Smaller budgets take a stable, stratified prefix.
const balancedRowsWGSL=`
fn rv_balanced_row(index:u32,count:u32)->u32{
  if(count<=1u){return 0u;}
  let p2=countTrailingZeros(count);
  var width=count>>p2;
  // Power-of-two counts only use low bits, so the wrap is implicit.
  var i=index;
  if(width!=1u && i>=count){i%=count;}
  // Odd multiplication, addition and upward shifts preserve shared
  // low bits and permute the two possible next bits at each split.
  var code=i*0x9e3779b9u+0x4d35e10du;
  code=(code^(code<<5u))*0x377cbc5du+0x9d359c31u;
  var start=0u;
  if(p2>0u){
    start=(reverseBits(code)>>(32u-p2))*width;
    if(width==1u){return start;}
    i>>=p2;
    code>>=p2;
  }
  // Even requests take ceil(width/2), odd requests take the rest.
  // "code" decides which interval begins at the left endpoint.
  for(var d=p2;d<20u;d++){
    if(width<=1u){break;}
    let keep=(width+1u-(i&1u))>>1u;
    start+=(width-keep)*(code&1u);
    width=keep;
    i>>=1u;
    code>>=1u;
  }
  return start;
}
`

export function pointOrderWGSL(balanced){
  return balanced?quotaWGSL+balancedRowsWGSL:legacy
}
