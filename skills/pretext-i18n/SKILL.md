---
name: pretext-i18n
description: Multilingual text measurement and layout with Pretext 1.x; RTL/bidi, CJK, Thai/Khmer/Lao/Myanmar, soft hyphens, locale, font fallback.
---

Read ../../knowledge/api.md and ../../knowledge/recipes/rtl-arabic.md. Use prepare() + layout() for geometry, and prepareWithSegments() only when materializing line text. Pretext 1.0 does not resolve visual bidi order or expose embedding levels; render a whole paragraph in the DOM with its direction set, or use a separate bidi resolver/shaper for custom glyph placement. Per-line Canvas drawing can change paragraph-direction behavior. Set the page lang, use named fonts with appropriate script fallbacks, wait for fonts to load, and reprepare if the locale or font changes. Intl.Segmenter is required for Southeast Asian scripts without word spaces. See the official caveats in the pinned API reference.

- ../../knowledge/recipes/cjk-keep-all.md — word-break keep-all and grapheme fallback.
- ../../knowledge/recipes/soft-hyphenation.md — explicit discretionary hyphens.
- ../../knowledge/recipes/harfbuzz-shaping.md — shaping is separate from line breaking.
