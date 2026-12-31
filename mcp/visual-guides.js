// The same curated text in MCP resources, the guide tool and the standalone build.
export const topics=['visual','strata','particles','fili','granular','particle-states','particle-bond','particle-fields','geometry','music','roccia-music','pennino','banco','lettering','impact','delivery','forme']
export function curate(topic,body){
 if(topic==='granular')return body.split('## Terminale locale')[0]
 if(topic==='fili')return body.replace(/^\|.*motion_rig.*$/gm,'').replace(/^Per la prova senza salvataggio,.*$/gm,'Chiama `particle_video` con i campi seguenti, aggiungendo `project` e `name`.').replace(/^2\. In `vision_preview`.*$/gm,'2. Controlla la cresta in `sheet` ai tempi di picco e dopo il rilascio.')
 if(topic==='particles')return body.replace(/\n\*\*\[Studio[\s\S]*?Per un modello,/, '\nPer un modello,').replace(/1\. Cerca il soggetto.*\n/,'1. Scegli il progetto con `project`.\n').replace(/ In alternativa `particles` senza nome.*?Verifica/,' Verifica').split('## Terminale locale')[0]
 if(topic==='geometry')return body.split('## Compile a reusable')[0]
 if(topic==='pennino')return body.replace(/Dalla cartella di Roccia Vision[\s\S]*?Per MCP/,'Per MCP').split('## Parti componibili')[0]
 return body
}
