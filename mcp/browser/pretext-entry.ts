/**
 * Browser entry for the Phase-2 tools.
 *
 * Bundled (IIFE, browser target) into ../dist/pretext-browser.js and injected into the
 * Playwright page. Exposes on window.pretext: the REAL @chenglou/pretext (core + rich), and
 * the toolkit's pure layout kit (placeRuns, layoutBox, runsToSVG, renderRunsToCanvas,
 * renderRunsToDOM) so page.evaluate can lay out, position, render, and screenshot real text.
 *
 * This is the only place the pinned upstream source + the lib/ kit are consumed
 * in the browser; none of it enters the Node server bundle.
 */
import upstream from '../../reference/UPSTREAM.json'
import * as core from '../../reference/src/layout.ts'
import * as rich from '../../reference/src/rich-inline.ts'
import { placeRuns } from '../../lib/place-runs.ts'
import { makeLayoutBox } from '../../lib/layout-box.ts'
import { runsToSVG, renderRunsToCanvas, renderRunsToDOM, parseFont } from '../../lib/render.ts'
import { balanceWidth, prettyWidth, searchNarrowestWidth } from '../../lib/balance.ts'
import { optimalBreaks } from '../../lib/knuth-plass.ts'
import { fontFromStyle, fontFromElement } from '../../lib/css-sync.ts'
import { computeFontOverrides } from '../../lib/font-fallback.ts'
import { fitFontSize, toClamp, intrinsicSizes, lineClampInfo, cssVars } from '../../lib/css-bridge.ts'

// Wire the dependency-free layoutBox factory with the real pretext line API.
const layoutBox = makeLayoutBox(core as unknown as { prepareWithSegments: any; layoutWithLines: any })

;(globalThis as unknown as { pretext: unknown }).pretext = {
  ...core,
  upstreamVersion: upstream.version,
  rich,
  placeRuns,
  layoutBox,
  runsToSVG,
  renderRunsToCanvas,
  renderRunsToDOM,
  parseFont,
  balanceWidth,
  prettyWidth,
  searchNarrowestWidth,
  optimalBreaks,
  fontFromStyle,
  fontFromElement,
  computeFontOverrides,
  fitFontSize,
  toClamp,
  intrinsicSizes,
  lineClampInfo,
  cssVars,
}
