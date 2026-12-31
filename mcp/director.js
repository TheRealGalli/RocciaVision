#!/usr/bin/env node
process.env.ROCCIA_VISION_TOOLS='director'
await import('./server.js')
