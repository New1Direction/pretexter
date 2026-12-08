# RTL and mixed-direction text (Pretext 1.x)

Pretext measures and breaks logical text; it is not a bidi or glyph-positioning engine. Version 1.0 removed the old per-segment direction metadata. Prefer rendering one DOM paragraph with its direction set so the browser applies the Unicode bidi algorithm across the paragraph. Canvas fillText on separate lines can change the order of adjacent punctuation/numbers. For custom glyph positioning use a bidi resolver and a shaper (see harfbuzz-shaping.md).

```ts
import { prepare, layout } from '@chenglou/pretext'
const text = 'بدأت الرحلة 🚀 AGI is here'
const font = '17px "Noto Naskh Arabic", Arial, sans-serif'
const prepared = prepare(text, font)
const { height, lineCount } = layout(prepared, 320, 26)
```

Render with the same font, content width, line height and wrapping settings; set dir="auto" or an explicit paragraph direction as appropriate. Await document.fonts.load(font, text) before preparing in browsers. In pre-wrap, each hard break starts a new paragraph: use unicode-bidi: plaintext or paint each paragraph separately. For CJK and Southeast Asian scripts see the cjk-keep-all recipe and the upstream caveats. No guarantee of visual glyph order is provided by line widths.

Grounded in reference/README.md, Notes and Caveats.
