// Isolate the bounded numerical search so the stdio process can still answer
// lightweight requests. No file or project access is needed for the search.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {solveRigidBeat} from './core/rigid-beat.js'

if(!isMainThread&&workerData?.task==='vision-rigid-search'){
 const {recipe,options,seconds}=workerData
 try{parentPort.postMessage({result:solveRigidBeat(recipe,options,seconds)})}
 catch(error){parentPort.postMessage({error:error.message})}
}

export function searchWorker(recipe,options,seconds){
 return new Promise((resolve,reject)=>{
   const worker=new Worker(new URL(import.meta.url),{
     workerData:{task:'vision-rigid-search',recipe,options,seconds},execArgv:[]
   })
   worker.once('message',({error,result})=>error?reject(Error(error)):resolve(result))
   worker.once('error',reject)
   worker.once('exit',code=>reject(Error('rigid: search exited without a result ('+code+')')))
 })
}
