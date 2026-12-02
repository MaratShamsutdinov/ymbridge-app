// Mounted and disposed by the existing detection component. CSS owns the
// supplied light animation; this adapter only controls hover and visibility.
(() => {
  'use strict';
  const mounted = new WeakMap();

  function create(art) {
    const host = art.closest('.detection-block');
    if (!host) return null;
    const doc = art.ownerDocument;
    const win = doc.defaultView;
    const record = { refs: 0, disposed: false };
    let visible = typeof win.IntersectionObserver !== 'function';
    const canHover = () => win.matchMedia('(any-hover: hover)').matches;
    const sync = () => {
      if (!record.disposed) art.setAttribute('data-ymp-paused', String(doc.hidden || !visible));
    };
    const observer = typeof win.IntersectionObserver === 'function'
      ? new win.IntersectionObserver(entries => {
          for (const entry of entries) if (entry.target === art) visible = entry.isIntersecting;
          sync();
        }, { threshold: 0 })
      : null;
    const leave = () => art.removeAttribute('data-ymp-hover');
    const pointer = event => {
      if (event.pointerType === 'touch' || !canHover()) leave();
      else art.setAttribute('data-ymp-hover', 'true');
    };
    host.addEventListener('pointerenter', pointer);
    host.addEventListener('pointermove', pointer);
    host.addEventListener('pointerdown', pointer);
    host.addEventListener('pointerleave', leave);
    host.addEventListener('pointercancel', leave);
    doc.addEventListener('visibilitychange', sync);
    observer?.observe(art);
    if (canHover() && host.matches(':hover')) art.setAttribute('data-ymp-hover', 'true');
    sync();

    record.dispose = () => {
      if (record.disposed) return;
      record.disposed = true;
      observer?.disconnect();
      doc.removeEventListener('visibilitychange', sync);
      host.removeEventListener('pointerenter', pointer);
      host.removeEventListener('pointermove', pointer);
      host.removeEventListener('pointerdown', pointer);
      host.removeEventListener('pointerleave', leave);
      host.removeEventListener('pointercancel', leave);
      leave();
      art.setAttribute('data-ymp-paused', 'true');
      if (mounted.get(art) === record) mounted.delete(art);
    };
    return record;
  }

  window.YMPrismHero = {
    mount(root) {
      const found = [...root.querySelectorAll('.ymp-hero')];
      if (root.matches?.('.ymp-hero')) found.unshift(root);
      const records = [];
      for (const art of found) {
        let record = mounted.get(art);
        if (!record) {
          record = create(art);
          if (record) mounted.set(art, record);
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
  window.dispatchEvent(new Event('ym-prism-ready'));
})();
