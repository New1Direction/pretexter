#!/usr/bin/env node
// Type-check direct imported Pretext calls in illustrative docs. Incomplete
// snippets may use app-local names; those are NOT a substitute for the complete
// api-contracts fixture. Bad examples in the pitfalls guide are intentionally excluded.
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const require=createRequire(join(root,'mcp/package.json'))
const ts=require('typescript')
const tmp=mkdtempSync(join(root,'mcp','.verify-examples-'))
const docs=(dir)=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?docs(join(dir,e.name)):e.name.endsWith('.md')?[join(dir,e.name)]:[])
const roots=['knowledge/recipes','skills','commands','agents'].flatMap(p=>docs(join(root,p))).concat(join(root,'knowledge/typography.md'))
const records=new Map()
let blocks=0, checked=0
try {
  for(const file of roots){
    const source=readFileSync(file,'utf8')
    for(const m of source.matchAll(/^\x60\x60\x60(?:ts|typescript|tsx|js|javascript|jsx)\s*\r?\n([\s\S]*?)^\x60\x60\x60\s*$/gm)){
      blocks++
      if(!m[1].includes('@chenglou/pretext'))continue
      const path=join(tmp,'example-'+blocks+'.tsx')
      writeFileSync(path,m[1]+'\nexport {}\n')
      records.set(path,{file:file.slice(root.length+1),line:source.slice(0,m.index).split('\n').length+1})
    }
  }
  const fixture=join(root,'mcp/scripts/api-contracts.ts')
  const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,jsx:ts.JsxEmit.Preserve,lib:['lib.es2023.d.ts','lib.dom.d.ts','lib.dom.iterable.d.ts'],types:[],strict:true,skipLibCheck:true,noEmit:true,allowImportingTsExtensions:true,baseUrl:root,paths:{'@chenglou/pretext':['reference/src/layout.ts'],'@chenglou/pretext/rich-inline':['reference/src/rich-inline.ts']}}
  const program=ts.createProgram([fixture,...records.keys()],options)
  const relevant=new Map()
  for(const [file] of records){
    const sf=program.getSourceFile(file);if(!sf)continue
    const names=new Set(), nodes=[]
    for(const s of sf.statements)if(ts.isImportDeclaration(s)&&ts.isStringLiteral(s.moduleSpecifier)&&/^@chenglou\/pretext(?:\/rich-inline)?$/.test(s.moduleSpecifier.text)){
      nodes.push(s)
      const b=s.importClause?.namedBindings
      if(b&&ts.isNamedImports(b))for(const el of b.elements)names.add(el.name.text)
    }
    function visit(n){if(ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&names.has(n.expression.text)){nodes.push(n);checked++}ts.forEachChild(n,visit)}
    visit(sf);relevant.set(file,nodes)
  }
  const ignored=new Set([2304,2552,2454,2448,7006,7031])
  const errors=ts.getPreEmitDiagnostics(program).filter(d=>{
    if(!d.file)return true
    if(!records.has(d.file.fileName))return d.file.fileName===fixture || d.file.fileName.startsWith(join(root,'reference','src'))
    if(ignored.has(d.code))return false
    return relevant.get(d.file.fileName)?.some(n=>d.start>=n.getStart()&&d.start<n.getEnd())
  })
  for(const d of errors){
    const rec=d.file&&records.get(d.file.fileName)
    const pos=d.file&&d.start!==undefined?d.file.getLineAndCharacterOfPosition(d.start):null
    console.error((rec?rec.file+':'+(rec.line+(pos?.line??0)):d.file?.fileName??'compiler')+' TS'+d.code+' '+ts.flattenDiagnosticMessageText(d.messageText,' '))
  }
  console.log('Checked complete API fixture plus '+checked+' direct imported calls in '+records.size+' illustrative blocks ('+blocks+' scanned); incomplete app-local context and intentional bad examples are not compiled as full applications.')
  if(errors.length)process.exitCode=1
}finally{rmSync(tmp,{recursive:true,force:true})}
