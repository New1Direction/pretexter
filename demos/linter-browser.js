(() => {
  // pretexter/mcp/src/lint.ts
  var MANUAL_REVIEW_IDS = ["font-not-synced-to-css", "empty-string-height-clamp"];
  var SEGMENT_APIS = ["layoutWithLines", "layoutNextLine", "materializeLineRange"];
  var DEFAULT_SEVERITY = {
    "rerun-prepare-on-resize": "error",
    "system-ui-unsafe": "warning",
    "prepare-does-horizontal-only": "error",
    "letterspacing-not-synced": "error",
    "prepare-vs-preparewithsegments-misuse": "error",
    "materialize-in-hot-loop": "warning",
    "lineheight-not-synced": "info",
    "variable-font-axis-not-in-font-string": "info",
    "missing-intl-segmenter": "info"
  };
  function skipString(code, i) {
    const q = code[i];
    i++;
    while (i < code.length) {
      const c = code[i];
      if (c === "\\") {
        i += 2;
        continue;
      }
      if (q === "`" && c === "$" && code[i + 1] === "{") {
        let depth = 1;
        i += 2;
        while (i < code.length && depth > 0) {
          const d = code[i];
          if (d === '"' || d === "'" || d === "`") {
            i = skipString(code, i);
            continue;
          }
          if (d === "{")
            depth++;
          else if (d === "}")
            depth--;
          i++;
        }
        continue;
      }
      if (c === q)
        return i + 1;
      i++;
    }
    return i;
  }
  function matchPair(code, openIndex, open, close) {
    let depth = 0;
    let i = openIndex;
    while (i < code.length) {
      const c = code[i];
      if (c === "/" && code[i + 1] === "/") {
        const nl = code.indexOf(`
`, i);
        i = nl < 0 ? code.length : nl;
        continue;
      }
      if (c === "/" && code[i + 1] === "*") {
        const e = code.indexOf("*/", i + 2);
        i = e < 0 ? code.length : e + 2;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        i = skipString(code, i);
        continue;
      }
      if (c === open)
        depth++;
      else if (c === close) {
        depth--;
        if (depth === 0)
          return i;
      }
      i++;
    }
    return -1;
  }
  function lineColAt(code, index) {
    let line = 1;
    let last = -1;
    for (let i = 0;i < index && i < code.length; i++) {
      if (code[i] === `
`) {
        line++;
        last = i;
      }
    }
    return { line, column: index - last };
  }
  function lineTextAt(code, index) {
    const start = code.lastIndexOf(`
`, index - 1) + 1;
    let end = code.indexOf(`
`, index);
    if (end < 0)
      end = code.length;
    return code.slice(start, end).trim();
  }
  function stringLiterals(code) {
    const out = [];
    let i = 0;
    while (i < code.length) {
      const c = code[i];
      if (c === "/" && code[i + 1] === "/") {
        const nl = code.indexOf(`
`, i);
        i = nl < 0 ? code.length : nl;
        continue;
      }
      if (c === "/" && code[i + 1] === "*") {
        const e = code.indexOf("*/", i + 2);
        i = e < 0 ? code.length : e + 2;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        const start = i;
        const end = skipString(code, i);
        out.push({ value: code.slice(start, end), start });
        i = end;
        continue;
      }
      i++;
    }
    return out;
  }
  function splitTopLevelArgs(args) {
    const out = [];
    let depth = 0;
    let cur = "";
    let i = 0;
    while (i < args.length) {
      const c = args[i];
      if (c === '"' || c === "'" || c === "`") {
        const end = skipString(args, i);
        cur += args.slice(i, end);
        i = end;
        continue;
      }
      if (c === "(" || c === "[" || c === "{")
        depth++;
      else if (c === ")" || c === "]" || c === "}")
        depth--;
      if (c === "," && depth === 0) {
        out.push(cur.trim());
        cur = "";
        i++;
        continue;
      }
      cur += c;
      i++;
    }
    if (cur.trim())
      out.push(cur.trim());
    return out;
  }
  function findCalls(code, name) {
    const out = [];
    const re = new RegExp(`\\b${name}\\s*\\(`, "g");
    let m;
    while (m = re.exec(code)) {
      const open = code.indexOf("(", m.index);
      if (open < 0)
        continue;
      const close = matchPair(code, open, "(", ")");
      if (close < 0)
        continue;
      out.push({ index: m.index, open, close, args: code.slice(open + 1, close) });
      re.lastIndex = close;
    }
    return out;
  }
  var SIZE_DEP = /\b(width|height|size|rect|bounds|clientWidth|offsetWidth|containerWidth|maxWidth)\b/i;
  function lint(code, pitfalls) {
    const metaById = new Map(pitfalls.map((p) => [p.id, p]));
    const raw = [];
    const add = (id, index, opts) => raw.push({ id, index, ...opts });
    const importsPretext = /from\s*['"]@chenglou\/pretext(?:\/rich-inline)?['"]/.test(code);
    for (const s of stringLiterals(code)) {
      if (/\bsystem-ui\b/i.test(s.value)) {
        const before = code.slice(Math.max(0, s.start - 200), s.start);
        const inPrepareArg = /\b(prepare|prepareWithSegments|prepareRichInline)\s*\([^)]*$/.test(before) || /font\s*:\s*$/.test(before.trimEnd().slice(-12));
        add("system-ui-unsafe", s.start, { severity: inPrepareArg ? "error" : "warning" });
      }
    }
    const prepareCalls = [...findCalls(code, "prepare"), ...findCalls(code, "prepareWithSegments")];
    const callTriggers = [
      { re: /addEventListener\s*\(\s*['"](resize|scroll)['"]/g, requireSizeDep: false },
      { re: /new\s+ResizeObserver\s*\(/g, requireSizeDep: false },
      { re: /requestAnimationFrame\s*\(/g, requireSizeDep: false },
      { re: /\buse(Layout)?Effect\s*\(/g, requireSizeDep: true },
      { re: /\buseMemo\s*\(/g, requireSizeDep: true }
    ];
    for (const { re, requireSizeDep } of callTriggers) {
      let m;
      re.lastIndex = 0;
      while (m = re.exec(code)) {
        const open = code.indexOf("(", m.index);
        if (open < 0)
          continue;
        const close = matchPair(code, open, "(", ")");
        if (close < 0)
          continue;
        const region = code.slice(open, close);
        if (requireSizeDep && !SIZE_DEP.test(region))
          continue;
        for (const p of prepareCalls) {
          if (p.open > open && p.open < close)
            add("rerun-prepare-on-resize", p.index);
        }
        re.lastIndex = close;
      }
    }
    const declRe = /\b(?:function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\s*\*?\s*)?\([^)]*\)\s*(?:=>)?)\s*\{/g;
    let dm;
    while (dm = declRe.exec(code)) {
      const fnName = dm[1] ?? dm[2] ?? "";
      if (!/resize|scroll|redraw|repaint|reflow|^draw$|^render$|onMeasure/i.test(fnName))
        continue;
      const braceIdx = code.indexOf("{", dm.index);
      if (braceIdx < 0)
        continue;
      const end = matchPair(code, braceIdx, "{", "}");
      if (end < 0)
        continue;
      for (const p of prepareCalls) {
        if (p.open > braceIdx && p.open < end)
          add("rerun-prepare-on-resize", p.index);
      }
    }
    for (const p of prepareCalls) {
      if (/\blineHeight\s*:/.test(p.args) || /['"]line-height['"]\s*:/.test(p.args)) {
        add("prepare-does-horizontal-only", p.index);
      }
    }
    for (const l of [...findCalls(code, "layout"), ...findCalls(code, "layoutWithLines")]) {
      const parts = splitTopLevelArgs(l.args);
      if (/\bletterSpacing\b/.test(l.args) || parts.length > 3)
        add("letterspacing-not-synced", l.index);
    }
    const fastHandles = new Set;
    const assignRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*prepare\s*\(/g;
    let am;
    while (am = assignRe.exec(code))
      fastHandles.add(am[1]);
    if (fastHandles.size) {
      for (const api of SEGMENT_APIS) {
        const re = new RegExp(`\\b${api}\\s*\\(\\s*([A-Za-z_$][\\w$]*)`, "g");
        let mm;
        while (mm = re.exec(code)) {
          if (fastHandles.has(mm[1]))
            add("prepare-vs-preparewithsegments-misuse", mm.index);
        }
      }
    }
    for (const walk of [...findCalls(code, "walkLineRanges"), ...findCalls(code, "walkRichInlineLineRanges")]) {
      const region = code.slice(walk.open, walk.close);
      for (const api of ["materializeLineRange", "materializeRichInlineLineRange"]) {
        const idx = region.indexOf(api + "(");
        if (idx >= 0)
          add("materialize-in-hot-loop", walk.open + idx);
      }
    }
    for (const l of [...findCalls(code, "layout"), ...findCalls(code, "layoutWithLines")]) {
      const parts = splitTopLevelArgs(l.args);
      const lh = parts[2];
      if (lh && /^\d+(\.\d+)?$/.test(lh) && parseFloat(lh) < 4)
        add("lineheight-not-synced", l.index);
    }
    if (importsPretext) {
      const vfMatch = /font-variation-settings|font-feature-settings|font-optical-sizing/.exec(code);
      if (vfMatch) {
        const fontsEncodeWeight = prepareCalls.some((p) => /\b[1-9]00\b|\bbold\b/i.test(p.args)) || /['"][^'"]*\b[1-9]00\b[^'"]*['"]/.test(code);
        if (!fontsEncodeWeight)
          add("variable-font-axis-not-in-font-string", vfMatch.index);
      }
    }
    if (importsPretext && prepareCalls.length) {
      const hasGuard = /Intl\.Segmenter|['"]Segmenter['"]\s+in\s+Intl/.test(code);
      const ssrSignal = /renderToString|renderToStaticMarkup|getServerSideProps|['"]use server['"]|from\s*['"]node:|process\.(env|cwd)/.test(code);
      if (!hasGuard && ssrSignal)
        add("missing-intl-segmenter", prepareCalls[0].index);
    }
    const seen = new Set;
    const findings = [];
    for (const r of raw) {
      const { line, column } = lineColAt(code, r.index);
      const key = `${r.id}:${line}`;
      if (seen.has(key))
        continue;
      seen.add(key);
      const meta = metaById.get(r.id);
      findings.push({
        id: r.id,
        title: meta?.title ?? r.id,
        severity: r.severity ?? DEFAULT_SEVERITY[r.id] ?? "warning",
        line,
        column,
        excerpt: lineTextAt(code, r.index),
        why: r.note ?? meta?.why ?? "",
        fix: meta?.fix ?? ""
      });
    }
    findings.sort((a, b) => a.line - b.line || a.column - b.column);
    return findings;
  }

  // pretexter/knowledge/pitfalls.json
  var pitfalls_default = [
    {
      id: "rerun-prepare-on-resize",
      title: "Rerunning prepare() on resize instead of only layout()",
      detect: "A call to `prepare(` or `prepareWithSegments(` appearing inside a resize handler, a scroll handler, a render/draw function, or a `useEffect`/`useMemo`/`useLayoutEffect` whose dependency array includes a width/size/containerWidth value. Also flag any `prepare(`/`prepareWithSegments(` call where one of its arguments is the same variable later passed as the `maxWidth` argument to `layout(`/`layoutWithLines(`.",
      why: "prepare() does the expensive one-time work: normalize whitespace, segment the text, apply glue rules, and measure every segment via canvas. Reusing it per resize throws away that precomputation and reintroduces canvas measurement on the hot path, defeating the entire two-phase design. The prepared handle is width-independent, so the recompute produces identical segment data.",
      fix: "Call prepare()/prepareWithSegments() once when the text and its font/options first appear (cold path). On resize, rerun only layout()/layoutWithLines()/walkLineRanges() with the new maxWidth and the same prepared handle. Re-prepare only when the text string, font, or prepare()-time options actually change.",
      refs: "README 'API' section ('Do not rerun prepare() ... on resize, only rerun layout()'); AGENTS.md 'layout() is the resize hot path' note"
    },
    {
      id: "system-ui-unsafe",
      title: "Using 'system-ui' in the font string",
      detect: "The `font` string argument passed to `prepare(`/`prepareWithSegments(`, or any `font` field inside a `prepareRichInline([...])` item, contains the token `system-ui` (case-insensitive substring match, e.g. /\\bsystem-ui\\b/i).",
      why: "On macOS the canvas font engine and the DOM can resolve 'system-ui' to different optical variants, so the widths prepare() measures via canvas no longer match what the browser actually paints. layout() height/line-count predictions then drift from the rendered result.",
      fix: `Pass a concrete named font family that matches your CSS, e.g. '16px Inter' or '500 17px "Helvetica Neue"'. Keep that exact family in sync with the CSS that styles the same text.`,
      refs: "README 'Caveats' ('system-ui is unsafe for layout() accuracy on macOS. Use a named font.'); AGENTS.md 'system-ui is unsafe for accuracy' note"
    },
    {
      id: "font-not-synced-to-css",
      title: "Font string out of sync with the consuming CSS",
      detect: "The `font` string literal/variable passed to `prepare(`/`prepareWithSegments(`/`prepareRichInline` item does not match the font of the element that renders the measured text: differing font-size, font-family, or font-weight between the canvas `font` shorthand and the CSS `font`/`font-size`/`font-family`/`font-weight` declarations for that element. Heuristic: a hardcoded font literal (e.g. '16px Inter') that differs from the CSS rule applied to the rendered node, or a font value sourced from a different constant than the one driving the styles.",
      why: "prepare() measures segment widths with the exact canvas `font` shorthand you give it. If the rendered text uses a different size/family/weight, the cached widths are wrong, so layout() returns a height/line count that does not match what the browser paints.",
      fix: "Drive both the canvas `font` shorthand and the CSS from a single source of truth. The shorthand is the same string you would assign to `myCanvasContext.font`, e.g. '16px Inter' or '500 17px Inter'; ensure font-size, family, and weight all agree with the element's computed style.",
      refs: "README 'API Glossary' prepare() note ('Make sure font and letterSpacing are synced with your CSS'); README intro on using the browser font engine as ground truth"
    },
    {
      id: "lineheight-not-synced",
      title: "lineHeight argument out of sync with CSS line-height",
      detect: "The third argument to `layout(`/`layoutWithLines(` (the `lineHeight` number) does not equal the resolved CSS `line-height` (in px) of the element rendering the text. Heuristics: a magic-number lineHeight literal that differs from the CSS line-height; a unitless CSS line-height (e.g. `line-height: 1.5`) not multiplied by font-size before being passed; or lineHeight derived from a different font-size than the one in the `font` string.",
      why: "Pretext computes height as lineCount * lineHeight. lineHeight is a pure layout-time multiplier and is never measured for you. A mismatched value yields a height that disagrees with the rendered block even when the line count is correct.",
      fix: "Pass lineHeight in CSS px, resolved to match the element's computed `line-height`. For a unitless CSS line-height, multiply by the font-size first. Keep it synced with the same CSS that styles the measured text. Note lineHeight is supplied only at layout() time, never to prepare().",
      refs: "README 'API Glossary' layout() note ('Make sure lineHeight is synced with your css line-height'); README 'Notes' ('lineHeight stays a layout-time input'); AGENTS.md 'layout() / layoutWithLines() take explicit lineHeight'"
    },
    {
      id: "letterspacing-not-synced",
      title: "letterSpacing not synced (or supplied at the wrong call)",
      detect: "Either: (a) the rendered element has a CSS `letter-spacing` declaration but no `letterSpacing` is passed in the options object to `prepare(`/`prepareWithSegments(`/`prepareRichInline` item; or (b) a `letterSpacing` value is passed whose number differs from the CSS `letter-spacing` px value; or (c) `letterSpacing` is mistakenly handed to `layout(`/`layoutWithLines(` (which take no options object) instead of to prepare().",
      why: "letterSpacing affects horizontal advance, which is measured at prepare() time. If CSS adds letter-spacing the engine was not told about (or the numbers disagree), segment widths are off and layout() mispredicts line breaks and height. layout() cannot fix it because it does no horizontal work.",
      fix: "Pass `{ letterSpacing: n }` (n as a CSS px value) in the options object to prepare()/prepareWithSegments() (or per-item in prepareRichInline) so it matches the element's CSS `letter-spacing`. Never pass spacing to layout().",
      refs: "README 'API' ('{ letterSpacing: n } to match CSS letter-spacing'); README 'API Glossary' prepare() note; README 'Caveats' ('letter-spacing as a numeric pixel value passed to prepare()')"
    },
    {
      id: "missing-intl-segmenter",
      title: "No Intl.Segmenter / Canvas 2D feature guard for unsupported runtimes",
      detect: "The module imports from '@chenglou/pretext' or '@chenglou/pretext/rich-inline' and calls prepare()/prepareWithSegments()/prepareRichInline(), but the codebase contains no feature guard for `Intl.Segmenter` (e.g. `typeof Intl.Segmenter === 'undefined'` / `'Segmenter' in Intl`) nor for Canvas 2D `measureText` before that call path runs, especially in code that may execute in SSR/Node or older runtimes.",
      why: "Canvas 2D text measurement and Unicode property escapes are required; Intl.Segmenter is required for Southeast Asian scripts without spaces. In a non-browser runtime provide a compatible OffscreenCanvas measurement adapter.",
      fix: "Guard the required runtime features for your text. In SSR defer preparation or use a supported measurement adapter; test parity in the target browser.",
      refs: "README 'Caveats' ('Runtime requires Intl.Segmenter and Canvas 2D text measurement. Browsers or runtimes without Intl.Segmenter are currently unsupported.')"
    },
    {
      id: "empty-string-height-clamp",
      title: "Not clamping empty-string height to one line",
      detect: "A `layout(` result's `height` (or `lineCount`) is used directly for element/box sizing without a `Math.max(1, lineCount)` (or equivalent `height || lineHeight`) clamp, in a code path where the measured text can be the empty string ''. Heuristic: text fed to prepare() comes from a possibly-empty source (input value, optional field) and the returned height is assigned to a layout dimension with no zero-height guard.",
      why: "layout() with an empty string returns { lineCount: 0, height: 0 }. Browsers still size an empty block to one line-height, so using the raw 0 collapses the element and causes a visual mismatch / layout shift versus what the DOM renders.",
      fix: "When you need browser-like empty-block sizing, clamp: `Math.max(1, lineCount) * lineHeight`. Apply this anywhere an empty measured string can reach the sizing path.",
      refs: "README 'Notes' ('layout() with an empty string returns { lineCount: 0, height: 0 } ... clamp with Math.max(1, lineCount) * lineHeight if you need that behavior')"
    },
    {
      id: "prepare-vs-preparewithsegments-misuse",
      title: "Mixing up prepare() and prepareWithSegments()",
      detect: "A handle from prepare() is passed to layoutWithLines(), layoutNextLine() or materializeLineRange(); or a richer handle is prepared unnecessarily when only geometry is needed.",
      why: "Pretext 1.x accepts PreparedText for layout(), measureLineStats(), measureNaturalWidth(), walkLineRanges() and layoutNextLineRange(). Only text materialization requires PreparedTextWithSegments.",
      fix: "Use prepare() for geometry and prepareWithSegments() when you need line text. For iterators pass width before the optional cursor.",
      refs: "Pinned README API glossary."
    },
    {
      id: "materialize-in-hot-loop",
      title: "Materializing line text inside a measurement/probe hot loop",
      detect: "A call to `materializeLineRange(`, `materializeRichInlineLineRange(`, `layoutNextLine(` (text-building), or `layoutWithLines(` inside a loop whose purpose is measurement only — e.g. a binary search over candidate widths, a shrinkwrap/`walkLineRanges(` callback, a virtualization/occlusion pass — where the produced `.text`/`.lines[].text`/`.fragments[].text` strings are never rendered.",
      why: "Materializing builds line/fragment text strings (allocations and string work). Doing it inside speculative width probing or aggregate stats loops wastes work the non-materializing range APIs were designed to avoid, hurting the hot path.",
      fix: "Probe with the non-materializing APIs — walkLineRanges()/measureLineStats()/layoutNextLineRange() (or walkRichInlineLineRanges()/measureRichInlineStats()/layoutNextRichInlineLineRange()) — to pick a width/line count, then call layoutWithLines() once at the chosen width, or materializeLineRange()/materializeRichInlineLineRange() only on the lines you will actually render.",
      refs: "README 'API' use-case 2 ('binary search a nice width ... then call layoutWithLines once'; 'turns that one range back into a full line'); AGENTS.md 'rich public surface is intentionally split between stats/range helpers ... and text-materializing helpers'"
    },
    {
      id: "variable-font-axis-not-in-font-string",
      title: "Variable-font axis not reflected in the canvas font string",
      detect: "The rendered text uses CSS variable-font controls outside the canvas `font` shorthand — `font-variation-settings`, standalone `font-optical-sizing`, or `font-feature-settings` — that change advance width, while the `font` string passed to prepare()/prepareWithSegments()/prepareRichInline only carries the canvas shorthand (size/weight/family) and omits that axis. Heuristic: presence of these CSS properties on the measured element with no corresponding effect encoded in the canvas font string (e.g. weight).",
      why: "Pretext models only the canvas `font` shorthand. CSS text features like font-optical-sizing, font-feature-settings, and standalone font-variation-settings are not modeled separately, so a width-changing variable-font axis the canvas font string cannot express will not be reflected in measured widths, and layout() will mispredict.",
      fix: "Express the active axis through the canvas font string where possible — e.g. encode weight in the shorthand ('500 17px Inter') so it is reflected in measurement. Variable-font axes only help when the active axis appears in the canvas font string. Avoid relying on axes the shorthand cannot represent for measured text.",
      refs: "README 'Caveats' ('CSS text features outside the canvas font shorthand ... are not modeled separately. Variable-font axes only help when the active axis is reflected in the canvas font string, for example via weight.')"
    },
    {
      id: "prepare-does-horizontal-only",
      title: "Expecting prepare() to handle vertical/line-height work",
      detect: "A `lineHeight`, `line-height`, vertical-spacing, or block-height value is passed into the options object of `prepare(`/`prepareWithSegments(`, or the codebase assumes the prepared handle already encodes height (e.g. reading a height off the prepared result, or caching prepared handles keyed by lineHeight) instead of supplying lineHeight at layout() time.",
      why: "prepare() and prepareWithSegments() do horizontal-only work (segmentation + width measurement). They have no lineHeight option and produce no vertical sizing. Treating them as if they encode height leads to wrong assumptions; lineHeight only enters at layout()/layoutWithLines().",
      fix: "Keep prepare() horizontal-only and width-independent. Supply lineHeight as the layout-time input to layout()/layoutWithLines(). Cache prepared handles by (text, font, prepare-options) — never by lineHeight or width — and pass lineHeight/maxWidth fresh on each layout() call.",
      refs: "README 'Notes' ('prepare() and prepareWithSegments() do horizontal-only work. lineHeight stays a layout-time input.'); AGENTS.md 'prepare() / prepareWithSegments() do horizontal-only work'"
    }
  ];

  // linter-entry.ts
  globalThis.pretexterLinter = {
    lint: (code) => lint(code, pitfalls_default),
    pitfalls: pitfalls_default,
    MANUAL_REVIEW_IDS
  };
})();
