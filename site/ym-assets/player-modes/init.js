// Both supplied SVG states are already in the card. CSS owns hover playback;
// this adapter pauses hidden artwork and follows the slider's lifecycle.
const mounted = new WeakMap();
const modes = new Set(['sidebar', 'mini-player', 'popup']);

function create(host) {
  const card = host.closest('.slider-item');
  const art = host.querySelector(':scope > svg[data-ym-player-animation]');
  const mode = host.getAttribute('data-ym-player-mode');
  if (!card || !art || !modes.has(mode)) return null;
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const record = { refs: 0, disposed: false };
  let inView = typeof win.IntersectionObserver !== 'function';

  const sync = () => {
    if (record.disposed) return;
    if (doc.hidden || !inView) art.setAttribute('data-ym-paused', 'true');
    else art.removeAttribute('data-ym-paused');
  };
  const observer = typeof win.IntersectionObserver === 'function'
    ? new win.IntersectionObserver(entries => {
        inView = entries.some(entry => entry.target === art && entry.isIntersecting);
        sync();
      })
    : null;
  const startPopupVisible = () => {
    if (mode !== 'popup' || typeof art.getAnimations !== 'function') return;
    // Popup CSS starts at the fully open part of its cycle. Restart only its
    // own CSS animations on deliberate entry, even if the last hover ended
    // during the closed phase. Keep fill transitions and other cards intact.
    for (const animation of art.getAnimations({ subtree: true })) {
      if (animation.animationName?.startsWith('ym-popup-')) animation.currentTime = 0;
    }
  };
  const pointer = event => {
    // Hybrid devices can have a mouse and sticky :hover after a touch. Keep
    // the still for touch until a real mouse/pen enters or moves in the card.
    if (event.pointerType === 'touch') host.setAttribute('data-ym-player-touch', 'true');
    else {
      const wasTouch = host.hasAttribute('data-ym-player-touch');
      host.removeAttribute('data-ym-player-touch');
      if (event.type === 'pointerenter' || wasTouch) startPopupVisible();
    }
  };
  card.addEventListener('pointerenter', pointer);
  card.addEventListener('pointermove', pointer);
  card.addEventListener('pointerdown', pointer);
  doc.addEventListener('visibilitychange', sync);
  observer?.observe(art);
  sync();

  record.dispose = () => {
    if (record.disposed) return;
    record.disposed = true;
    observer?.disconnect();
    doc.removeEventListener('visibilitychange', sync);
    card.removeEventListener('pointerenter', pointer);
    card.removeEventListener('pointermove', pointer);
    card.removeEventListener('pointerdown', pointer);
    art.setAttribute('data-ym-paused', 'true');
    host.removeAttribute('data-ym-player-touch');
    if (mounted.get(host) === record) mounted.delete(host);
  };
  return record;
}

window.YMPlayerModeCards = {
  mount(root) {
    const records = [];
    for (const host of root.querySelectorAll('[data-ym-player-mode]')) {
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
window.dispatchEvent(new Event('ym-player-modes-ready'));
