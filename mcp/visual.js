#!/usr/bin/env node
// Start a dedicated library before project.js computes HOME. The private
// installation and its tool selection never enter this server's registry.
import path from 'node:path'
import os from 'node:os'
process.env.VISIONS_HOME ||= path.join(os.homedir(),'Roccia Visual','projects')
await import('./visual-tools.js')
