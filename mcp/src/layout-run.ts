/**
 * Phase 2 (designed, gated): real layout execution.
 *
 * `pretext_layout_run` returns ground-truth { height, lineCount, lines, maxLineWidth }
 * by running the actual @chenglou/pretext build inside headless Chromium (Playwright) —
 * mirroring upstream's accuracy methodology, where the real browser font engine is the
 * source of truth. Static knowledge can describe the API; only a real font engine can
 * return real numbers.
 *
 * This build ships the contract + guard. Full enablement (Playwright boot + page eval)
 * lands in a follow-up; see mcp/README.md "Phase 2".
 */

export type LayoutRunInput = {
  text: string
  font: string
  maxWidth: number
  lineHeight: number
  options?: {
    whiteSpace?: 'normal' | 'pre-wrap'
    wordBreak?: 'normal' | 'keep-all'
    letterSpacing?: number
  }
}

export type LayoutRunResult =
  | { enabled: false; message: string }
  | { enabled: true; height: number; lineCount: number; maxLineWidth: number; lines?: string[] }

export function layoutRunEnabled(): boolean {
  const v = process.env.PRETEXT_ENABLE_LAYOUT
  return v === '1' || v === 'true'
}

export async function layoutRun(_input: LayoutRunInput): Promise<LayoutRunResult> {
  if (!layoutRunEnabled()) {
    return {
      enabled: false,
      message:
        'Real layout execution is disabled. This server returns verified knowledge + a static linter without it. ' +
        'To get ground-truth { height, lineCount, lines } numbers, enable Phase 2: set PRETEXT_ENABLE_LAYOUT=1 and ' +
        'install `playwright` plus a built @chenglou/pretext, then this tool runs the real engine in headless Chromium. ' +
        'See mcp/README.md "Phase 2". Until then, use pretext_recipe + pretext_lint to write correct measurement code.',
    }
  }
  // Phase 2 executor (Playwright boot + page.evaluate of prepare/layout) is not bundled in this build.
  throw new Error(
    'PRETEXT_ENABLE_LAYOUT is set but the headless-Chromium executor is not bundled in this build. ' +
      'Install playwright and build @chenglou/pretext, then wire the executor per mcp/README.md "Phase 2".',
  )
}
