/** Pre-paint light/dark selection. */
export const THEME_BOOTSTRAP_SCRIPT = `(function () {
  try {
    var scheme = null;
    try {
      // location.search is read INSIDE each guarded block (like the pure
      // resolvers): a hostile/throwing getter degrades to defaults instead
      // of aborting the whole bootstrap.
      var colorParam = new URLSearchParams(window.location.search).get('color');
      if (colorParam === 'light' || colorParam === 'dark') {
        scheme = colorParam;
        try {
          window.localStorage.setItem('ppv2_theme_preference', colorParam);
        } catch (e) {}
      }
    } catch (e) {}
    if (scheme === null) {
      try {
        var storedScheme = window.localStorage.getItem('ppv2_theme_preference');
        if (storedScheme === 'light' || storedScheme === 'dark') scheme = storedScheme;
      } catch (e) {}
    }
    if (scheme === null) {
      scheme =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    }
    var root = document.documentElement;
    var kept = root.className.split(/\\s+/).filter(function (c) {
      return c !== '' && !/^pp-v\\d+$/.test(c) && c !== 'dark';
    });
    if (scheme === 'dark') kept.push('dark');
    root.className = kept.join(' ');
  } catch (e) {
    // Never block first paint — the provider reconciles after hydration.
  }
})();`;
