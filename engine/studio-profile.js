// Optional Codex session profile. It never writes to the global configuration.
// Keep the registered Atlas connection intact, use only a scoped tool subset
// on the specialist server. No audio, generative video, publishing or account tools.
import {fileURLToPath} from 'node:url'
export const specialistTools=[
 'models_list','models_get','models_search','media_upload','media_confirm',
 'generate_3d','jobs_wait','soul_list','estimate_image_cost','generate_image',
 'gpu_list_gpus','gpu_rent','gpu_rental','gpu_rental_prepare','gpu_rental_exec',
 'gpu_rental_logs','gpu_rental_stop','gpu_my','gpu_show_computer',
 'scene_builder_3d_create_project','scene_builder_3d_import_asset',
 'scene_builder_3d_get_project','scene_builder_3d_show_scene',
 'scene_builder_3d_get_operation','scene_builder_3d_get_artifact',
 'scene_builder_3d_get_blend','scene_builder_3d_get_glb'
]
export const endpoint='https://mcp.higgsfield.ai/mcp'
export function specialistFlags(){
 return ['-c','mcp_servers.higgsfield.url='+JSON.stringify(endpoint),
   '-c','mcp_servers.higgsfield.enabled_tools='+JSON.stringify(specialistTools)]
}
export function studioFlags({specialist=false}={}){
 const file=fileURLToPath(new URL('../mcp/server.js',import.meta.url))
 return ['-c','mcp_servers.roccia-visions.command='+JSON.stringify(process.execPath),
   '-c','mcp_servers.roccia-visions.args='+JSON.stringify([file]),
   ...(specialist?specialistFlags():[])]
}
