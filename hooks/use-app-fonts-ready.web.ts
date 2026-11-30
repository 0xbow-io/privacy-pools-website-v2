// The faces are embedded in global.css. Start decoding them before React's first
// layout so a cold route can use the final glyph widths on its first frame.
if (typeof document !== 'undefined' && document.fonts) {
  for (const face of document.fonts) {
    if (face.family.startsWith('Geist_')) void face.load().catch(() => {});
  }
}

export function useAppFontsReady() {
  return true;
}
