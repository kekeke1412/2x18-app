(function () {
  try {
    var storedScheme = localStorage.getItem('color-scheme');
    if (storedScheme === 'light' || storedScheme === 'dark') {
      var meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute('content', storedScheme);
      document.documentElement.dataset.theme = storedScheme;
    }
  } catch (e) {
    // Ignore storage errors in restricted environments
  }
})();
