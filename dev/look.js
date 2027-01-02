// Day or night mode. It runs before the page is drawn, and again whenever the choice or the device's own setting changes.
(() => {
  const isDark = matchMedia('(prefers-color-scheme: dark)');
  globalThis.showLook = () => {
    let look;
    try {
      look = JSON.parse(localStorage.getItem('dev-bets.settings'))?.look;
    } catch {
      // app.js says what's wrong if the saved settings can't be read.
    }
    const isDay = look === 'DAY' || (look === 'AUTO' && !isDark.matches);
    document.documentElement.dataset.look = isDay ? 'day' : 'night';
    document.querySelector('meta[name=theme-color]').content = isDay ? '#E9F2E4' : '#0E3B2B';
  };
  isDark.addEventListener('change', showLook);
  showLook();
})();
