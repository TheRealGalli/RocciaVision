import {lettering} from '../engine/lettering.js'

export function registerLettering(tool,{proj,s,n,b,txt,dir}){
  const unit=description=>n(description,{minimum:0,maximum:1})
  const layer={type:'object',properties:{
    text:s('Text, with optional line breaks'),font:s('anton, manrope, mono, installed family, or atlas'),
    fallback:s('Local font for missing atlas cells, default anton'),px:n('Type or cell height in pixels'),
    x:unit('Horizontal anchor, default .5'),y:unit('Vertical centre, default .5'),
    align:s('Horizontal anchor',{enum:['left','center','right']}),width:unit('Maximum fraction of frame width, default .9'),
    tracking:n('Extra letter spacing in pixels'),color:s('Ink #RRGGBB, default white'),
    opacity:unit('Opacity greater than 0'),angle:n('Clockwise degrees')
  },required:['text'],additionalProperties:false}
  const atlas={type:'object',description:'Optional imported glyph grid or a previous lettering recipe.',properties:{
    file:s('assets/grid.png, webp or jpeg'),glyphs:s('Unique characters in row order'),
    columns:n('Cells across'),rows:n('Rows, inferred if omitted'),
    mode:s('Alpha mask, light-on-dark, dark-on-light or original colour',{enum:['alpha','light','dark','color']}),
    from:s('Reuse the grid from assets/name.lettering.json, alone')
  },additionalProperties:false}
  tool('lettering','Compose layered text for a video',
    'Create a transparent PNG and editable recipe inside an existing project. Stack layers back to front. Uses local fonts or an imported glyph atlas, with local fallback. No generation or downloads. See guide lettering.',
    {project:proj,name:s('New asset name without extension'),size:{type:'array',minItems:2,maxItems:2,items:{type:'number'},description:'Video width and height in pixels'},
      layers:{type:'array',items:layer,minItems:1,maxItems:12},atlas,separate:b('Also save one full-frame PNG per layer')},
    ['project','name','layers'],async args=>[txt(await lettering(dir(args.project),args))])
}
