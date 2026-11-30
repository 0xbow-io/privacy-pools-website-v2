These are WOFF2 encodings of the complete fonts already shipped by the pinned
Geist and Expo Vector Icons packages. No characters, icons, or font metrics are
removed. The web stylesheet embeds the compressed Geist faces; native retains the package's TTF assets.

To regenerate after upgrading either package, install `fonttools[woff]==4.60.2`
in a temporary Python environment, then run `python scripts/compress-web-fonts.py`.
The script checks character mappings and advance widths and records source hashes
in `sources.json`. FontTools is only needed for regeneration, not application builds.

Tailwind embeds these four faces in the first web stylesheet so text and arrows have their final glyphs at first paint.
