// The supplied runtime owns visibility; this adapter owns deliberate hover
// and follows the existing slider's mount/cleanup lifecycle, including clones.
(() => {
'use strict';
const mounted = new WeakMap();
const kinds = new Set(['scrobbling', 'queue', 'metadata']);

function create(host) {
  const card = host.closest('.slider-item');
  const art = host.querySelector(':scope > .ymb-illustration > svg.ymb-figure');
  if (!card || !art || !kinds.has(host.getAttribute('data-ym-scrobbling-figure'))) return null;
  const win = host.ownerDocument.defaultView;
  const record = { refs: 0, disposed: false };
  const visibilityCleanup = window.YMBridgeFigures.mount(host);
  const canHover = () => win.matchMedia('(any-hover: hover)').matches;
  const leave = () => host.removeAttribute('data-ym-scrobbling-hover');
  const pointer = event => {
    if (event.pointerType === 'touch' || !canHover()) leave();
    else host.setAttribute('data-ym-scrobbling-hover', 'true');
  };
  card.addEventListener('pointerenter', pointer);
  card.addEventListener('pointermove', pointer);
  card.addEventListener('pointerdown', pointer);
  card.addEventListener('pointerleave', leave);
  card.addEventListener('pointercancel', leave);
  if (canHover() && card.matches(':hover')) host.setAttribute('data-ym-scrobbling-hover', 'true');

  record.dispose = () => {
    if (record.disposed) return;
    record.disposed = true;
    leave();
    card.removeEventListener('pointerenter', pointer);
    card.removeEventListener('pointermove', pointer);
    card.removeEventListener('pointerdown', pointer);
    card.removeEventListener('pointerleave', leave);
    card.removeEventListener('pointercancel', leave);
    visibilityCleanup();
    art.setAttribute('data-ymb-paused', 'true');
    if (mounted.get(host) === record) mounted.delete(host);
  };
  return record;
}

window.YMScrobblingCards = {
  mount(root) {
    const records = [];
    for (const host of root.querySelectorAll('[data-ym-scrobbling-figure]')) {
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
window.dispatchEvent(new Event('ym-scrobbling-ready'));
})();
