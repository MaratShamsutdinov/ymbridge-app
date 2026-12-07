(() => {
  const selector = 'select[data-ym-language]';
  const storageKey = 'ym-language';
  const supported = document.currentScript?.dataset.locales?.split(' ') ||
    Array.from(document.querySelector(selector)?.options || [], option => option.value)
      .filter(code => code !== 'auto');
  if (!supported.length) return;

  const referralHash = '#ym-ref=';
  function publicReferrerOrigin(value) {
    try {
      const { protocol, hostname } = new URL(value);
      if (!['https:', 'http:'].includes(protocol) || hostname === location.hostname ||
          !/\.(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(hostname) ||
          /\.(?:localhost|local|internal|test|invalid|example|onion|home\.arpa)$/.test(hostname)) return '';
      return protocol + '//' + hostname;
    } catch { return ''; }
  }

  // The fragment never reaches the server. Consume it before other scripts see this URL.
  if (location.hash.startsWith(referralHash)) {
    try {
      const value = decodeURIComponent(location.hash.slice(referralHash.length));
      const origin = publicReferrerOrigin(value);
      if (origin && value === origin) {
        history.replaceState(history.state, '', location.pathname + location.search);
        if (document.referrer && new URL(document.referrer).origin === location.origin) {
          window.ymLandingReferrer = origin;
        }
      }
    } catch { /* Leave an unrelated or malformed anchor alone. */ }
  }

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

  function browserLanguage() {
    const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
    return languages.map(tag => matchLanguage(tag, supported)).find(Boolean) || 'en';
  }

  function preference() {
    try {
      const saved = localStorage.getItem(storageKey);
      return supported.includes(saved) ? saved : null;
    } catch { return null; }
  }

  function switchTo(code, replace) {
    const url = new URL(location.href);
    const path = url.pathname.split('/');
    if (supported.includes(path[1])) path.splice(1, 1);
    const page = document.querySelector('meta[name="ym-page"]')?.content;
    const route = page || path.join('/') || '/';
    url.pathname = (code === 'en' ? '' : '/' + code) + route;
    // English shares the unprefixed URL with automatic detection.
    if (code === 'en' && (preference() || browserLanguage()) !== 'en') {
      url.searchParams.set('lang', 'en');
    } else {
      url.searchParams.delete('lang');
    }
    if (url.href === location.href) return;
    if (replace) {
      window.ymLanguageRedirect = true;
      const origin = window.ymLandingReferrer || publicReferrerOrigin(document.referrer);
      if (origin && !url.hash) url.hash = referralHash + encodeURIComponent(origin);
    }
    location[replace ? 'replace' : 'assign'](url.href);
  }

  document.addEventListener('change', event => {
    const select = event.target;
    if (!select.matches?.(selector)) return;
    const choice = select.value;
    try {
      if (choice === 'auto') localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, choice);
    } catch { /* The URL still selects the language for this visit. */ }
    switchTo(choice === 'auto' ? browserLanguage() : choice, false);
  });

  const query = matchLanguage(new URL(location.href).searchParams.get('lang'), supported);
  const prefix = location.pathname.split('/')[1];
  const saved = preference();
  const browser = browserLanguage();
  const language = query || (supported.includes(prefix) ? prefix : saved || browser);
  const current = document.documentElement.lang;
  const errorPage = document.querySelector('meta[name="ym-page"]')?.content === '/404/';
  if (!errorPage && (language !== current || query)) {
    switchTo(language, true);
    if (language !== current) return;
  }

  function initializePicker() {
    const select = document.querySelector(selector);
    if (select) select.value = !saved && language === browser && !query ? 'auto' : language;
    // GitHub Pages serves the same 404 document for every missing URL. Keep that URL and status.
    if (!errorPage || current === language) return;
    const path = (language === 'en' ? '' : '/' + language) + '/404/';
    fetch(path).then(res => {
      if (!res.ok) throw new Error('Localized 404 unavailable');
      return res.text();
    }).then(markup => {
      document.open();
      document.write(markup);
      document.close();
    }).catch(() => {});
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializePicker, {once: true});
  } else {
    initializePicker();
  }
})();
