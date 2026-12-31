// Plan-only adapter. No transport, project access, environment reads or credentials.
// Atlas MCP 2.11.10. Re-check the connected tools/list and model schema before use.
const tasks = ['model','character','photo','expression']
const ticket = '$upload.url'
function reference(input) {
  if (input === undefined || input === null || input === '') return null
  if (typeof input !== 'string' || input.length > 2048 || /[\x00-\x1f\\]/.test(input))
    throw new Error('Invalid Atlas input reference')
  if (/^asset:\/\/[\w.-]+$/.test(input)) return {value:input}
  if (input.startsWith('https://')) {
    const url = new URL(input)
    if (url.username || url.password || url.search || url.hash)
      throw new Error('Use an unsigned public reference or asset://ID')
    return {value:url.href}
  }
  if (!/^(?:assets\/|\/).+\.(png|jpe?g|webp)$/i.test(input) || input.split('/').includes('..'))
    throw new Error('Use assets/name.png, an absolute image path, HTTPS or asset://ID')
  return {value:ticket,local:true,extension:input.split('.').pop().toLowerCase()}
}

const step = (id,tool,args,requires,extra={}) => ({id,tool,arguments:args,requires,...extra})
const polling = id => step('poll','atlas_get_prediction',{prediction_id:id},['existing-prediction'])
const tripo = {face_limit:220000,geometry_quality:'detailed',texture:true,texture_quality:'detailed',pbr:true,quad:false}
export function atlasPlan({task,prompt='',input}={}) {
  if (!tasks.includes(task)) throw new Error('Atlas tasks: '+tasks.join(', '))
  if (typeof prompt !== 'string') throw new Error('Expected prompt string')
  const ref = reference(input), mesh = task === 'model' || task === 'character'
  prompt = prompt.trim()
  const model = mesh ? 'tripo-h3.1/'+(ref?'image':'text')+'-to-3d' : 'bytedance/seedream-v4.5'+(ref?'/edit':'')
  if (mesh && !ref && [...prompt].length > 1024) throw new Error('Tripo prompt exceeds 1024 characters')
  const steps = [
    step('catalog','atlas_list_models',{type:'Image',limit:100,offset:0},['tools/list'],{page:'while has_more, increment offset by count until model_id matches'}),
    step('schema','atlas_get_model_info',{model},['exact-model-id'],{check:'Check schema_available and required fields. Price at defaults is not a quote.'})
  ]
  const plan = {
    provider:'atlas',mode:'plan',task,model,steps,
    endpoint:'https://mcp.atlascloud.ai/mcp',
    expected:mesh?'GLB':'still',
    next:mesh?['asset','particle_catalog','particle_video']:['asset','study'],
    warning:'No execution. Check auto-submit before any generation call. The first call can already spend credits.',
    review:mesh?'Verify topology, materials, rig and occluded parts locally. A GLB may contain a single static mesh.':
      'Synthetic reference only. Use local capture for observed expression curves.'
  }
  if (!prompt && (!mesh || !ref)) return {...plan,blocked:'prompt-required'}
  if (mesh && ref && prompt) plan.promptUsage='Local review only. Tripo image-to-3D accepts only the reference and mesh settings.'
  if (ref?.local) {
    // Deliberately keep the user's local path out of every remote template.
    steps.push(
      step('upload','atlas_get_upload_url',{filename_hint:'reference.'+ref.extension},
        ['approved-file-transfer','hosted-only'],{then:'POST only the chosen file following the upload ticket. Bind the resulting url, never the ticket.'})
    )
  }
  const params = mesh ? {...tripo,...(ref ? {image_url:ref.value} : {prompt})} :
    {prompt,...(ref ? {images:[ref.value]} : {})}
  const request = {model,params}
  steps.push(
    step('quote','atlas_generate_image',request,
      ['schema-match','approved-data','verified-auto-submit-off-or-preapproved-spend',...(ref?.local?['upload-url']:[])],
      {on:'confirmation_required → stop and show estimated_cost_usd. submitted → poll. completed → inspect outputs.'}),
    step('submit','atlas_generate_image',{...structuredClone(request),confirmed:true,
      idempotency_key:'$quote.idempotency_key',confirmation_token:'$quote.confirmation_token'},
      ['confirmation_required','complete-quote','explicit-approval','same-request','unexpired','no-previous-submission']),
    polling('$prediction.prediction_id')
  )
  return plan
}

// Interpret structuredContent without returning live tickets, quote tokens or signed URLs.
// A transition to a billable call always stays with the host and the user.
export function atlasResult(result) {
  const x = result?.structuredContent ?? result
  const stop = reason => ({state:'stop',reason})
  if (!x || result?.isError || x.error) return stop('provider-error')
  const existing = x.already_submitted
  const id = existing?.prediction_id ?? x.prediction_id
  const valid = typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._~-]{0,255}$/.test(id)
  if (existing || x.transfer_pending || ['submitted','starting','processing'].includes(x.status))
    return valid ? {state:'poll',step:polling(id)} : stop('recover-prediction-id')
  if (x.status === 'confirmation_required') {
    if (x.repeat_of || id) return stop('check-duplicate')
    if (!Number.isFinite(x.estimated_cost_usd) || x.estimated_cost_usd < 0 ||
        x.estimate_partial || x.estimate_reason === 'settles_on_usage' || x.estimate_missing?.length ||
        x.confirmation_valid_seconds <= 0 || !x.idempotency_key || !x.confirmation_token)
      return stop('verify-quote')
    return {state:'await-approval',estimatedUSD:x.estimated_cost_usd}
  }
  if (['completed','succeeded'].includes(x.status)) {
    if (!Array.isArray(x.outputs) || !x.outputs.length) return stop('missing-outputs')
    return {state:'inspect',outputs:x.outputs.length}
  }
  return stop('check-status')
}
