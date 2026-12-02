// The package uses SMIL. Pause its native SVG clock rather than swapping image
// URLs or trying to pause it with CSS; both would restart or miss the motion.
(() => {
  'use strict';
  if (window.YMPersonalizationCards) return;
  const mounted = new WeakMap();
  const initialized = new WeakSet();
  const identified = new WeakSet();
  const kinds = new Set(['themes', 'skins', 'notifications']);
  let serial = 0;

  function uniqueIds(svg) {
    if (identified.has(svg)) return;
    identified.add(svg);
    const prefix = `ym-personalization-${++serial}-`;
    const ids = new Map();
    for (const node of svg.querySelectorAll('[id]')) {
      const old = node.id;
      const id = prefix + old;
      ids.set(old, id);
      node.id = id;
    }
    if (!ids.size) return;
    const urls = value => value.replace(/url\(\s*(['"]?)#([^'"\s)]+)\1\s*\)/g,
      (reference, quote, id) => ids.has(id) ? `url(${quote}#${ids.get(id)}${quote})` : reference);
    for (const node of [svg, ...svg.querySelectorAll('*')]) {
      for (const attribute of [...node.attributes]) {
        if (attribute.name === 'id') continue;
        let value = urls(attribute.value);
        if (attribute.name === 'href' || attribute.name === 'xlink:href') {
          if (value[0] === '#' && ids.has(value.slice(1))) value = '#' + ids.get(value.slice(1));
        } else if (attribute.name === 'aria-labelledby' || attribute.name === 'aria-describedby') {
          value = value.split(/\s+/).map(id => ids.get(id) || id).join(' ');
        }
        if (value !== attribute.value) node.setAttribute(attribute.name, value);
      }
      if (node.localName === 'style') node.textContent = urls(node.textContent);
    }
  }

  function create(host) {
    const card = host.closest('.slider-item');
    const art = host.querySelector(':scope > svg[data-ym-personalization-animation]');
    const still = host.querySelector(':scope > svg[data-ym-personalization-static]');
    if (!card || !art || !still || !kinds.has(host.getAttribute('data-ym-personalization-figure'))) return null;
    uniqueIds(still);
    uniqueIds(art);
    host.removeAttribute('data-ym-personalization-ready');
    const doc = host.ownerDocument;
    const win = doc.defaultView;
    const hoverMedia = win.matchMedia('(any-hover: hover)');
    const canHover = () => hoverMedia.matches;
    const record = { refs: 0, disposed: false };
    let ready = false, playing = false, hovered = false;
    let visible = typeof win.IntersectionObserver !== 'function';
    if (['pauseAnimations', 'unpauseAnimations', 'setCurrentTime'].every(name => typeof art[name] === 'function')) {
      try {
        art.pauseAnimations();
        if (!initialized.has(art)) {
          art.setCurrentTime(0);
          initialized.add(art);
        }
        ready = true;
        host.setAttribute('data-ym-personalization-ready', 'true');
      } catch (_) { /* Keep the supplied static layer when SMIL is unavailable. */ }
    }
    const sync = () => {
      if (record.disposed) return;
      const run = ready && hovered && canHover() && visible && !doc.hidden;
      if (run !== playing) {
        try {
          if (run) art.unpauseAnimations();
          else art.pauseAnimations();
          playing = run;
        } catch (_) {
          try { art.pauseAnimations(); } catch (_) { /* Remain on static artwork. */ }
          ready = false;
          playing = false;
          host.removeAttribute('data-ym-personalization-ready');
        }
      }
      art.setAttribute('data-ym-personalization-paused', String(!playing));
    };
    const observer = typeof win.IntersectionObserver === 'function'
      ? new win.IntersectionObserver(entries => {
          for (const entry of entries) if (entry.target === art) visible = entry.isIntersecting;
          sync();
        }, { threshold: 0 })
      : null;
    const pointer = event => {
      hovered = event.pointerType !== 'touch' && canHover();
      sync();
    };
    const leave = () => { hovered = false; sync(); };
    const mediaChange = () => { if (!canHover()) hovered = false; sync(); };
    card.addEventListener('pointerenter', pointer);
    card.addEventListener('pointermove', pointer);
    card.addEventListener('pointerdown', pointer);
    card.addEventListener('pointerleave', leave);
    card.addEventListener('pointercancel', leave);
    doc.addEventListener('visibilitychange', sync);
    if (hoverMedia.addEventListener) hoverMedia.addEventListener('change', mediaChange);
    else hoverMedia.addListener?.(mediaChange);
    observer?.observe(art);
    hovered = canHover() && card.matches(':hover');
    sync();

    record.dispose = () => {
      if (record.disposed) return;
      record.disposed = true;
      observer?.disconnect();
      doc.removeEventListener('visibilitychange', sync);
      card.removeEventListener('pointerenter', pointer);
      card.removeEventListener('pointermove', pointer);
      card.removeEventListener('pointerdown', pointer);
      card.removeEventListener('pointerleave', leave);
      card.removeEventListener('pointercancel', leave);
      if (hoverMedia.removeEventListener) hoverMedia.removeEventListener('change', mediaChange);
      else hoverMedia.removeListener?.(mediaChange);
      if (ready) {
        try { art.pauseAnimations(); } catch (_) { /* Static fallback stays visible. */ }
      }
      host.removeAttribute('data-ym-personalization-ready');
      art.setAttribute('data-ym-personalization-paused', 'true');
      if (mounted.get(host) === record) mounted.delete(host);
    };
    return record;
  }

  window.YMPersonalizationCards = {
    mount(root) {
      const records = [];
      const found = [...root.querySelectorAll('[data-ym-personalization-figure]')];
      if (root.matches?.('[data-ym-personalization-figure]')) found.unshift(root);
      for (const host of found) {
        let record = mounted.get(host);
        if (!record) {
          record = create(host);
          if (record) mounted.set(host, record);
        }
        if (record) { record.refs++; records.push(record); }
      }
      let disposed = false;
      return () => {
        if (disposed) return;
        disposed = true;
        for (const record of records) {
          record.refs--;
          if (!record.refs) record.dispose();
        }
      };
    }
  };
  window.dispatchEvent(new Event('ym-personalization-ready'));
})();
