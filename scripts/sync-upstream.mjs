#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, renameSync, existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ref = join(root, 'reference')
const remote = 'https://github.com/chenglou/pretext.git'
const official = new Set(['README.md','LICENSE','AGENTS.md','CHANGELOG.md','DEVELOPMENT.md','PLATFORM_BUGS.md','package.json'])
const hash = bytes => createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
const git = (cwd, ...args) => execFileSync('git', args, {cwd, encoding:'utf8', maxBuffer: 32*1024*1024}).trim()
const selected = p => official.has(p) || (p.startsWith('src/') && p.endsWith('.ts') && !p.endsWith('.test.ts') && !p.endsWith('/test-data.ts')) || (p.startsWith('pages/demos/') && /\.(ts|md|html|json)$/.test(p) && !p.endsWith('.test.ts'))
const relative = p => p.replace(/^pages\/demos\//, 'demos/')
const manifestText = m => JSON.stringify(m,null,2)+'\n'
const apiText = (m, readme) => '# Pretext '+m.version+' — verified upstream API\n\nThis is generated from the pinned upstream README (tag '+String.fromCharCode(96)+m.tag+String.fromCharCode(96)+', commit '+String.fromCharCode(96)+m.commit+String.fromCharCode(96)+'). Do not hand-edit this file. See '+String.fromCharCode(96)+'reference/PROVENANCE.md'+String.fromCharCode(96)+' and '+String.fromCharCode(96)+'scripts/sync-upstream.mjs'+String.fromCharCode(96)+'.\n\n'+readme
const provenance = m => '# Reference provenance\n\nOfficial source: https://github.com/chenglou/pretext\n\n- Tag: '+m.tag+'\n- Commit: '+m.commit+'\n- License: see LICENSE (upstream notices preserved).\n\nThis is a curated, byte-for-byte upstream snapshot of runtime TypeScript, documentation and demo source. Demos are reference examples, not a standalone runnable copy of the upstream site. UPSTREAM.json records each vendored Git blob SHA. Do not edit vendored files directly; regenerate via '+String.fromCharCode(96)+'node scripts/sync-upstream.mjs --tag '+m.tag+String.fromCharCode(96)+' and run '+String.fromCharCode(96)+'node scripts/sync-upstream.mjs --check'+String.fromCharCode(96)+'. The tagged README is the API authority; knowledge/api.md is generated from it.\n'
const walk = (dir, prefix='') => readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const p=prefix+e.name; if(e.isDirectory())return walk(join(dir,e.name),p+'/');if(!e.isFile())throw Error('unexpected file type: '+p);return [p]})
function check() {
  const m=JSON.parse(readFileSync(join(ref,'UPSTREAM.json'),'utf8'))
  if (!/^v\d+\.\d+\.\d+$/.test(m.tag) || m.tag !== 'v'+m.version || !/^[a-f0-9]{40}$/.test(m.commit)) throw Error('invalid upstream identity')
  const actual=walk(ref).filter(p=>!['UPSTREAM.json','PROVENANCE.md'].includes(p)).sort()
  const expected=Object.keys(m.files).sort()
  if(JSON.stringify(actual)!==JSON.stringify(expected)) throw Error('reference inventory drift')
  for(const p of expected) if(hash(readFileSync(join(ref,p)))!==m.files[p]) throw Error('upstream blob drift: '+p)
  if(JSON.parse(readFileSync(join(ref,'package.json'),'utf8')).version!==m.version)throw Error('package version drift')
  if(readFileSync(join(ref,'PROVENANCE.md'),'utf8')!==provenance(m))throw Error('provenance drift')
  if(readFileSync(join(root,'knowledge/api.md'),'utf8')!==apiText(m,readFileSync(join(ref,'README.md'),'utf8'))) throw Error('API documentation drift')
  console.log('Verified '+m.tag+' '+m.commit+' ('+expected.length+' upstream blobs)')
}
const args=process.argv.slice(2)
if(args.length===1&&args[0]==='--check'){check();process.exit(0)}
if(args.length!==2||args[0]!=='--tag'||!/^v\d+\.\d+\.\d+$/.test(args[1]))throw Error('usage: node scripts/sync-upstream.mjs --check | --tag vX.Y.Z')
const tag=args[1], temp=mkdtempSync(join(root,'.pretext-sync-')), checkout=join(temp,'checkout'), staged=join(temp,'reference')
try {
  execFileSync('git',['clone','--quiet','--depth','1','--branch',tag,'--single-branch','--no-tags',remote,checkout],{stdio:'inherit'})
  const commit=git(checkout,'rev-parse','HEAD')
  const version=JSON.parse(readFileSync(join(checkout,'package.json'),'utf8')).version
  if(tag!=='v'+version)throw Error('tag/package version mismatch')
  const entries=git(checkout,'ls-tree','-r','-z','HEAD').split('\0').filter(Boolean).map(s=>{
    const [meta,p]=s.split('\t');const [mode,type,sha]=meta.split(' ');return {mode,type,sha,p}
  }).filter(e=>selected(e.p))
  const files={}
  for(const e of entries.sort((a,b)=>relative(a.p)<relative(b.p)?-1:1)){
    if(e.type!=='blob'||e.mode!=='100644')throw Error('unexpected upstream mode '+e.p)
    const p=relative(e.p), bytes=readFileSync(join(checkout,e.p))
    if(hash(bytes)!==e.sha)throw Error('checkout bytes differ from upstream object '+e.p)
    const dest=join(staged,p);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,bytes);files[p]=e.sha
  }
  for(const p of ['README.md','LICENSE','package.json','src/layout.ts','src/rich-inline.ts'])if(!files[p])throw Error('missing required file '+p)
  const m={version,tag,commit,files}
  writeFileSync(join(staged,'UPSTREAM.json'),manifestText(m))
  writeFileSync(join(staged,'PROVENANCE.md'),provenance(m))
  const api=apiText(m,readFileSync(join(staged,'README.md'),'utf8'))
  const backup=join(temp,'old-reference')
  renameSync(ref,backup)
  try{renameSync(staged,ref);writeFileSync(join(root,'knowledge/api.md'),api);check()}
  catch(e){rmSync(ref,{recursive:true,force:true});renameSync(backup,ref);writeFileSync(join(root,'knowledge/api.md'),apiText(JSON.parse(readFileSync(join(ref,'UPSTREAM.json'),'utf8')),readFileSync(join(ref,'README.md'),'utf8')));throw e}
}finally{rmSync(temp,{recursive:true,force:true})}
