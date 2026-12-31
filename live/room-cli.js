// Local session for clients which do not run the MCP server.
import {readFileSync} from 'node:fs'
import {openRealtime,closeRealtime} from './realtime-server.js'
const file=process.argv[2]
const config=file?JSON.parse(readFileSync(file,'utf8')):{}
const {url,tracking}=await openRealtime(config)
console.log('Roccia Vision · Open this private address on this computer\n'+url)
if(!tracking.face||!tracking.hands)console.log('Optional face and hand tracking · node scripts/setup-tracking.js')
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>closeRealtime())
