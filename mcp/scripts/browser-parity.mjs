import assert from 'node:assert/strict'
import { chromium, firefox, webkit } from 'playwright'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const engine=process.env.PRETEXT_BROWSER || 'chromium'
const impl={chromium,firefox,webkit}[engine]
if(!impl)throw Error('Unknown browser '+engine)
const manifest=JSON.parse(readFileSync(new URL('../../reference/UPSTREAM.json',import.meta.url),'utf8'))
const browser=await impl.launch({headless:true})
try {
  const page=await browser.newPage({viewport:{width:1200,height:900},locale:'en-US'})
  await page.setContent('<!doctype html><html lang="en"><body></body></html>')
  await page.addScriptTag({path:fileURLToPath(new URL('../dist/pretext-browser.js',import.meta.url))})
  const results=await page.evaluate(async ()=>{
    const P=window.pretext
    const font='16px Arial, sans-serif', lineHeight=24
    const fixtures=[
      {text:'The quick brown fox jumps over the lazy dog. Text layout should agree with the DOM.',width:200},
      {text:'A short paragraph with words of several different lengths.',width:320},
      {text:'Alpha beta gamma\nDelta epsilon zeta',width:700,options:{whiteSpace:'pre-wrap'}},
      {text:'English 春天到了 日本語 한국어 🚀 بدأت الرحلة',width:900},
      {text:'A long sentence with enough words to wrap in a small container.',width:148},
    ]
    const rows=[]
    for(const f of fixtures){
      await document.fonts.load(font,f.text)
      const el=document.createElement('div')
      Object.assign(el.style,{font,lineHeight:lineHeight+'px',width:f.width+'px',whiteSpace:f.options?.whiteSpace??'normal',overflowWrap:'break-word',wordBreak:'normal',margin:'0',padding:'0',border:'0',position:'absolute'})
      el.textContent=f.text
      document.body.append(el)
      const domHeight=el.getBoundingClientRect().height
      const prepared=P.prepare(f.text,font,f.options)
      const result=P.layout(prepared,f.width,lineHeight)
      const stats=P.measureLineStats(prepared,f.width)
      let cursor, count=0
      while(true){const range=P.layoutNextLineRange(prepared,f.width,cursor);if(!range)break;cursor=range.end;if(++count>1000)throw Error('cursor did not progress')}
      rows.push({text:f.text,width:f.width,domHeight,computedHeight:result.height,lineCount:result.lineCount,stats:stats.lineCount,cursorLines:count})
      el.remove()
    }
    const rich=P.rich.prepareRichInline([{text:'Hello ',font},{width:20},{text:' world',font}])
    const fragments=[]
    P.rich.walkRichInlineLineRanges(rich,300,r=>fragments.push(...P.rich.materializeRichInlineLineRange(rich,r).fragments))
    return {version:P.upstreamVersion,rows,box:fragments.some(f=>f.itemIndex===1&&f.occupiedWidth===20),offsets:fragments.filter(f=>f.itemIndex!==1).every(f=>Number.isInteger(f.sourceStart)&&Number.isInteger(f.sourceEnd)&&f.sourceEnd>=f.sourceStart)}
  })
  assert.equal(results.version,manifest.version,'browser bundle version drift')
  for(const r of results.rows){
    assert.ok(Math.abs(r.domHeight-r.computedHeight)<0.5,JSON.stringify(r))
    assert.equal(r.stats,r.lineCount,JSON.stringify(r))
    assert.equal(r.cursorLines,r.lineCount,JSON.stringify(r))
  }
  assert.ok(results.box,'non-text inline box is preserved')
  assert.ok(results.offsets,'source offsets are available')
  console.log(JSON.stringify({engine,version:browser.version(),upstream:manifest.version,cases:results.rows.length,passed:true,results},null,2))
}finally{await browser.close()}
