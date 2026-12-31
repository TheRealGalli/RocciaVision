#!/usr/bin/env node
import {spawn} from 'node:child_process'
import {studioFlags} from '../engine/studio-profile.js'
const options=process.argv.slice(2)
const login=options.includes('--login')
if(options.some(x=>!['--specialist','--list','--login'].includes(x))||
   login&&(!options.includes('--specialist')||options.includes('--list')))
 throw Error('Use --specialist, --list or --specialist --login')
const child=spawn('codex',[...studioFlags({specialist:options.includes('--specialist')}),
 ...(login?['mcp','login','higgsfield']:options.includes('--list')?['mcp','get',options.includes('--specialist')?'higgsfield':'roccia-visions']:[])],{stdio:'inherit'})
child.on('error',()=>{console.error('Codex CLI required');process.exitCode=1})
child.on('exit',code=>{process.exitCode=code??1})
