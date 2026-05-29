/**
 * Browser entry for the Phase-2 headless-Chromium executor.
 *
 * Bundled (IIFE, browser target) into ../dist/pretext-browser.js and injected into the
 * Playwright page via addScriptTag. It exposes the REAL @chenglou/pretext on window.pretext
 * so page.evaluate() can run prepare/layout against the browser's own font engine — the same
 * ground truth pretext uses for accuracy.
 *
 * This is the only place the published @chenglou/pretext package is consumed; it never enters
 * the Node server bundle.
 */
import * as core from '@chenglou/pretext'
import * as rich from '@chenglou/pretext/rich-inline'

;(globalThis as unknown as { pretext: unknown }).pretext = { ...core, rich }
