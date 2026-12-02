/* Optional: pause inline figures outside the viewport and in hidden tabs.
 * No network, dependencies, canvas or requestAnimationFrame loop.
 * Auto-mounts existing figures. SPA: const dispose = YMBridgeFigures.mount(root).
 */
(() => {
  'use strict';
  if (window.YMBridgeFigures) return;
  const mounted = new WeakMap();
  function mount(root = document) {
    const found = Array.from(root.querySelectorAll('svg.ymb-figure'));
    if (root.matches?.('svg.ymb-figure')) found.unshift(root);
    const figures = found.filter(node => !mounted.has(node));
    const visible = new Map();
    let observer;
    const update = () => figures.forEach(node => {
      const pause = document.hidden || visible.get(node) === false;
      node.setAttribute('data-ymb-paused', String(pause));
    });
    const dispose = () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', update);
      figures.forEach(node => { mounted.delete(node); node.removeAttribute('data-ymb-paused'); });
    };
    figures.forEach(node => {
      const r = node.getBoundingClientRect();
      visible.set(node, r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth);
      mounted.set(node, dispose);
    });
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        entries.forEach(entry => visible.set(entry.target, entry.isIntersecting));
        update();
      }, { threshold: 0 });
      figures.forEach(node => observer.observe(node));
    } else {
      figures.forEach(node => visible.set(node, true));
    }
    document.addEventListener('visibilitychange', update);
    update();
    return dispose;
  }
  window.YMBridgeFigures = Object.freeze({ version: '1.1.3', mount });
})();
