// Native pullupSlider mounts after cloning and disposes before navigation.
(() => {
  'use strict';
  if (window.YMCapabilityCards) return;
  const mounted = new WeakMap();
  const identified = new WeakSet();
  let serial = 0;

  function scopeIds(svg) {
    if (identified.has(svg)) return;
    identified.add(svg);
    const prefix = 'ym-cap-instance-' + (++serial) + '-';
    const ids = new Map([...svg.querySelectorAll('[id]')].map(node => [node.id, prefix + node.id]));
    const urls = value => value.replace(/url\(\s*(['"]?)#([^'"\s)]+)\1\s*\)/g,
      (original, quote, id) => ids.has(id) ? 'url(' + quote + '#' + ids.get(id) + quote + ')' : original);
    for (const node of [svg, ...svg.querySelectorAll('*')]) {
      for (const attribute of [...node.attributes]) {
        let value = urls(attribute.value);
        if (attribute.name === 'id') value = ids.get(value) || value;
        else if (attribute.name === 'href' || attribute.name === 'xlink:href') {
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
    const svg = host.querySelector(':scope > svg');
    if (!card || !svg) return null;
    scopeIds(svg);
    const doc = host.ownerDocument, win = doc.defaultView;
    const media = win.matchMedia('(any-hover: hover)');
    const record = { refs: 0, disposed: false };
    let visible = typeof win.IntersectionObserver !== 'function';
    let hovered = media.matches && card.matches(':hover');
    const sync = () => {
      if (!record.disposed) host.setAttribute('data-ym-cap-playing', String(hovered && media.matches && visible && !doc.hidden));
    };
    const pointer = event => { hovered = event.pointerType !== 'touch' && media.matches; sync(); };
    const leave = () => { hovered = false; sync(); };
    const mediaChange = () => { if (!media.matches) hovered = false; sync(); };
    const observer = typeof win.IntersectionObserver === 'function' ? new win.IntersectionObserver(entries => {
      visible = entries.some(entry => entry.target === svg && entry.isIntersecting);
      sync();
    }) : null;
    for (const name of ['pointerenter', 'pointermove', 'pointerdown']) card.addEventListener(name, pointer);
    for (const name of ['pointerleave', 'pointercancel']) card.addEventListener(name, leave);
    doc.addEventListener('visibilitychange', sync);
    media.addEventListener('change', mediaChange);
    observer?.observe(svg);
    sync();
    record.dispose = () => {
      if (record.disposed) return;
      record.disposed = true;
      observer?.disconnect();
      doc.removeEventListener('visibilitychange', sync);
      media.removeEventListener('change', mediaChange);
      for (const name of ['pointerenter', 'pointermove', 'pointerdown']) card.removeEventListener(name, pointer);
      for (const name of ['pointerleave', 'pointercancel']) card.removeEventListener(name, leave);
      host.setAttribute('data-ym-cap-playing', 'false');
      mounted.delete(host);
    };
    return record;
  }

  window.YMCapabilityCards = {
    mount(root) {
      const records = [];
      for (const host of root.querySelectorAll('[data-ym-cap-custom]')) {
        let record = mounted.get(host);
        if (!record) { record = create(host); if (record) mounted.set(host, record); }
        if (record) { record.refs++; records.push(record); }
      }
      let disposed = false;
      return () => {
        if (disposed) return;
        disposed = true;
        for (const record of records) if (!--record.refs) record.dispose();
      };
    }
  };
  window.dispatchEvent(new Event('ym-capabilities-ready'));
})();
