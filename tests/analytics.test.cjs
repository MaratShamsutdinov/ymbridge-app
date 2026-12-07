const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '../l10n/analytics.js'), 'utf8');
const preferenceKey = 'ym-site-analytics-ga4-v1';
const measurementId = 'G-TEST123456';
const storeId = 'cjemkikpabifhldcdkopinpejahljcin';
const storeUrl = 'https://chromewebstore.google.com/detail/' + storeId;

function visit({ url = 'https://ymbridge.app/ru/', saved, id = measurementId, redirect = false } = {}) {
  const window = new EventTarget();
  const document = new EventTarget();
  const location = new URL(url);
  const canonical = { href: new URL(location.pathname, location).href };
  const storage = new Map(saved ? [[preferenceKey, saved]] : []);
  const scripts = [];
  const banner = { hidden: true, querySelector: () => null };
  const expiredCookies = [];
  Object.defineProperty(document, 'cookie', {set: value => expiredCookies.push(value)});
  const elements = {
    '[data-analytics-banner]': banner,
    'link[rel="canonical"]': canonical,
    'meta[property="og:title"]': { content: 'YM Bridge' },
  };
  Object.assign(document, {
    currentScript: { dataset: { measurementId: id } },
    documentElement: { lang: 'ru' },
    referrer: 'https://example.net/private/?q=private',
    querySelector: selector => elements[selector] || null,
    createElement: tag => ({ tag }),
    head: { append: script => scripts.push(script) },
  });
  window.ymLanguageRedirect = redirect;
  const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  runInNewContext(source, { window, document, location, localStorage, URL });

  function dispatch(type, fields) {
    const event = new Event(type, { cancelable: true });
    for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value });
    document.dispatchEvent(event);
  }

  function button(choice) {
    const element = {
      dataset: { analyticsChoice: choice },
      hasAttribute: attribute => choice === 'settings' && attribute === 'data-analytics-settings',
    };
    dispatch('click', { button: 0, target: { closest: selector => selector.includes('[data-analytics-choice]') ? element : null } });
  }

  function link(href, button = 0) {
    const target = { closest: selector => selector === 'a[href]' ? { href } : null };
    dispatch(button ? 'auxclick' : 'click', { button, target });
  }

  function navigate(url) {
    location.href = new URL(url, location).href;
    canonical.href = new URL(location.pathname, location).href;
    document.dispatchEvent(new Event('ym:pageview'));
  }

  function calls(command) {
    return Array.from(window.dataLayer || [], args => Array.from(args))
      .filter(args => !command || args[0] === command);
  }

  function loadSdk() {
    assert.equal(scripts.length, 1, 'the remote SDK must have been requested');
    scripts[0].onload();
  }

  const events = name => calls('event').filter(args => args[1] === name);
  return { window, banner, scripts, storage, expiredCookies, button, link, navigate, calls, events, loadSdk };
}

test('no SDK or measurement before consent, after refusal, or on excluded hosts and redirects', () => {
  const first = visit();
  assert.equal(first.banner.hidden, false);
  first.link(storeUrl);
  first.navigate('/ru/guides/');
  assert.equal(first.scripts.length, 0);
  first.button('decline');
  assert.equal(first.storage.get(preferenceKey), 'decline');
  assert.equal(first.banner.hidden, true);
  first.navigate('/ru/support/');
  assert.equal(first.calls().length, 0);
  for (const options of [{ saved: 'decline' }, { saved: 'allow', url: 'http://localhost:8983/' },
    { saved: 'allow', id: '12345678' }, { saved: 'allow', id: '' }, { saved: 'allow', redirect: true }]) {
    const page = visit(options);
    page.navigate('/ru/');
    assert.equal(page.scripts.length, 0);
    assert.equal(page.calls().length, 0);
  }
});

test('consent produces one initial pageview and one per distinct canonical SPA page', () => {
  const page = visit({ url: 'https://ymbridge.app/ru/?utm_source=store&access_token=secret#player' });
  page.button('allow');
  assert.equal(page.storage.get(preferenceKey), 'allow');
  assert.equal(page.scripts.length, 1);
  assert.equal(page.scripts[0].src, 'https://www.googletagmanager.com/gtag/js?id=' + measurementId);
  assert.equal(page.calls('consent')[0][2].analytics_storage, 'denied');
  const bootstrap = page.calls();
  const disableAutoView = bootstrap.findIndex(([command, key, value]) =>
    command === 'set' && key === 'send_page_view' && value === false);
  assert.ok(disableAutoView >= 0 && disableAutoView < bootstrap.findIndex(([command]) => command === 'js'),
    'suppress the implicit SDK pageview before bootstrap, while individual events remain cancellable');
  assert.equal(page.events('page_view').length, 0);
  page.loadSdk();
  const granted = page.calls('consent').at(-1)[2];
  assert.equal(granted.analytics_storage, 'granted');
  assert.equal(granted.ad_storage, 'denied');
  assert.equal(granted.ad_user_data, 'denied');
  assert.equal(granted.ad_personalization, 'denied');
  page.navigate('/ru/#another');
  page.navigate('/ru/guides/');
  page.navigate('/ru/guides/?ui=compact');
  page.navigate('/ru/');
  const configs = page.calls('config').map(call => call[2]);
  assert.deepEqual(configs.map(config => config.page_location), [
    'https://ymbridge.app/ru/?utm_source=store',
    'https://ymbridge.app/ru/guides/',
    'https://ymbridge.app/ru/',
  ]);
  assert.equal(configs[0].page_referrer, 'https://example.net/');
  assert.equal(configs[1].page_referrer, 'https://ymbridge.app/ru/');
  const globalContexts = page.calls('set').map(call => call[1]).filter(value => typeof value === 'object');
  assert.deepEqual(globalContexts.map(context => context.page_location), configs.map(config => config.page_location));
  assert.deepEqual(globalContexts.map(context => context.page_referrer), configs.map(config => config.page_referrer));
  assert.ok(configs.every(config => config.send_page_view === false && config.allow_google_signals === false));
  assert.deepEqual(configs.map(config => config.update), [false, true, true]);
  assert.equal(page.events('page_view').length, 3);
});

test('only install clicks for the published extension trigger the conversion', () => {
  const page = visit({ saved: 'allow' });
  page.loadSdk();
  page.link('https://example.net/detail/' + storeId);
  page.link('https://chromewebstore.google.com/detail/other-extension');
  page.link('https://ymbridge.app/ru/guides/');
  page.link(storeUrl, 2);
  assert.equal(page.events('install_click').length, 0);
  page.link(storeUrl);
  page.link(storeUrl + '?hl=ru', 1);
  const goals = page.events('install_click');
  assert.equal(goals.length, 2);
  assert.ok(goals.every(args => args[2].send_to === measurementId && args[2].site_language === 'ru'));
});

test('withdrawing consent clears unsent measurement and stops reporting after the SDK loads', () => {
  for (const loaded of [false, true]) {
    const page = visit({ saved: 'allow' });
    if (loaded) page.loadSdk();
    page.button('settings');
    assert.equal(page.banner.hidden, false);
    page.button('decline');
    assert.equal(page.storage.get(preferenceKey), 'decline');
    page.navigate('/ru/support/');
    page.link(storeUrl);
    if (!loaded) page.loadSdk();
    assert.equal(page.events('page_view').length, loaded ? 1 : 0);
    assert.equal(page.events('install_click').length, 0);
    assert.equal(page.window['ga-disable-' + measurementId], true);
    assert.equal(page.calls('consent').at(-1)[2].analytics_storage, 'denied');
    assert.equal(page.expiredCookies.length, 2);
  }
});

test('a consent change in another tab stops measurement and can be reversed', () => {
  const page = visit({ saved: 'allow' });
  page.loadSdk();
  function changeStorage(key, value) {
    page.window.dispatchEvent(Object.assign(new Event('storage'), { key, newValue: value }));
  }
  changeStorage('unrelated-key', 'decline');
  page.navigate('/ru/guides/');
  changeStorage(preferenceKey, 'decline');
  page.navigate('/ru/support/');
  page.link(storeUrl);
  assert.equal(page.events('page_view').length, 2);
  assert.equal(page.events('install_click').length, 0);
  changeStorage(preferenceKey, 'allow');
  assert.equal(page.scripts.length, 1);
  assert.equal(page.calls('config').at(-1)[2].page_location, 'https://ymbridge.app/ru/support/');
  assert.equal(page.events('page_view').length, 3);
});
