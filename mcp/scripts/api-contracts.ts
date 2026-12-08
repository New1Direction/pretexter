// Complete, compilable public API contract. No DOM required for type checking.
import {prepare, prepareWithSegments, layout, layoutWithLines, layoutNextLine, layoutNextLineRange, walkLineRanges, materializeLineRange, measureLineStats, measureNaturalWidth, type LayoutCursor} from '../../reference/src/layout.ts'
import {prepareRichInline, layoutNextRichInlineLineRange, materializeRichInlineLineRange, measureRichInlineStats, type RichInlineBox} from '../../reference/src/rich-inline.ts'

export function contract(text: string, font: string, width: number) {
  const opaque=prepare(text,font,{whiteSpace:'pre-wrap',letterSpacing:0})
  layout(opaque,width,20)
  measureLineStats(opaque,width)
  measureNaturalWidth(opaque)
  walkLineRanges(opaque,width,r=>{ const w:number=r.width; return w })
  const start:LayoutCursor={segmentIndex:0,graphemeIndex:0}
  const range=layoutNextLineRange(opaque,width,start)
  const rich=prepareWithSegments(text,font)
  layoutNextLine(rich,width,start)
  if(range)materializeLineRange(rich,range)
  layoutWithLines(rich,width,20)
  const box:RichInlineBox={width:20}
  const inline=prepareRichInline([{text,font},box],{whiteSpace:'pre-wrap'})
  measureRichInlineStats(inline,width)
  const rr=layoutNextRichInlineLineRange(inline,width)
  if(rr)for(const f of materializeRichInlineLineRange(inline,rr).fragments){
    const offsets:[number,number]=[f.sourceStart,f.sourceEnd]
    const gap:number=f.gapItemIndex
    void offsets;void gap
  }
}
