(() => {
  const selector = 'select[data-ym-language]';

  function matchLanguage(tag, supported) {
    const parts = String(tag || '').replace(/_/g, '-').toLowerCase().split('-');
    const exact = supported.find(code => code.toLowerCase() === parts.join('-'));
    if (exact) return exact;
    if (parts[0] === 'zh') {
      if (parts.includes('hant')) return 'zh-TW';
      if (parts.includes('hans')) return 'zh-CN';
      return parts.some(part => ['tw', 'hk', 'mo'].includes(part)) ? 'zh-TW' : 'zh-CN';
    }
    if (parts[0] === 'pt') return 'pt-BR';
    if (parts[0] === 'iw') return 'he';
    return supported.find(code => code === parts[0]);
  }

  function switchTo(code, supported, replace) {
    const url = new URL(location.href);
    const path = url.pathname.split('/');
    if (supported.includes(path[1])) path.splice(1, 1);
    const page = document.querySelector('meta[name="ym-page"]')?.content;
    const route = page === '/404/' ? page : path.join('/') || '/';
    url.pathname = (code === 'en' ? '' : '/' + code) + route;
    url.searchParams.delete('lang');
    if (url.href !== location.href) location[replace ? 'replace' : 'assign'](url.href);
  }

  function available(select) {
    return Array.from(select.options, option => option.value).filter(code => code !== 'auto');
  }

  document.addEventListener('change', event => {
    const select = event.target;
    if (!select.matches?.(selector)) return;
    const supported = available(select);
    const browserLanguages = navigator.languages?.length ? navigator.languages : [navigator.language];
    const code = select.value === 'auto'
      ? browserLanguages.map(tag => matchLanguage(tag, supported)).find(Boolean) || 'en'
      : select.value;
    select.value = code;
    switchTo(code, supported, false);
  });

  // Old shared links can carry a language query alongside a fragment or other parameters.
  const select = document.querySelector(selector);
  if (!select) return;
  const supported = available(select);
  const preferred = new URL(location.href).searchParams.get('lang');
  const code = preferred && matchLanguage(preferred, supported);
  if (code) switchTo(code, supported, true);

  // Pages serves the same /404.html for every unknown path, including localized URLs.
  const prefix = location.pathname.split('/')[1];
  if (document.querySelector('meta[name="ym-page"]')?.content === '/404/' &&
      supported.includes(prefix) && document.documentElement.lang !== prefix) {
    fetch('/' + prefix + '/404/').then(res => {
      if (!res.ok) throw new Error('Localized 404 unavailable');
      return res.text();
    }).then(markup => {
      document.open();
      document.write(markup);
      document.close();
    }).catch(() => {});
  }
})();
