import assert from 'node:assert/strict'
import shards from '../../engine/core/worlds/shards.js'
const options=shards.set
assert.equal(options.jolt[0],0)
assert.equal(options.voice[0],0)
assert.equal(options.tumble[0].speed,'.109+.14*energy')
assert.deepEqual(shards.free({set:{pieces:206}}),shards.free({set:{pieces:206}}))
assert(shards.wgsl.includes('let gone=dir*(go+push)'))
console.log('Shards: stable seed and inertial defaults.')
