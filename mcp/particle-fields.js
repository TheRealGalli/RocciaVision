import {planFields,presets,units} from '../engine/particle-fields.js'
export function fieldTools(tool,{txt}){
 tool('particle_fields','Score local particle forces',
 'List editable presets with no arguments, or supply timed keys [{t:0,preset:"satin",set:{pressure:21}},{t:6,preset:"plume"}]. Returns a Strata shot fragment and the local Metal field timeline including springs, drag, neighbor coupling, pressure, release, travel, sweep, filaments, trails and eight audio gains. Times in seconds, first key at zero.',
 {keys:{type:'array',minItems:1,maxItems:512,items:{type:'object',properties:{t:{type:'number'},preset:{type:'string',enum:Object.keys(presets)},set:{type:'object'}},required:['t','preset'],additionalProperties:false}}},[],a=>[txt(a.keys===undefined?{units,presets}:planFields(a.keys))],true)
}
