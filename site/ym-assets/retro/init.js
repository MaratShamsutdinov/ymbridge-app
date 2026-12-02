(() => {
  let nextId = 0;
  function scopeIds(svg) {
    const ids = new Map();
    const prefix = 'ym-retro-card-' + (++nextId) + '-';
    for (const element of svg.querySelectorAll('[id]')) {
      const oldId = element.id;
      ids.set(oldId, prefix + oldId);
      element.id = ids.get(oldId);
    }
    if (!ids.size) return;
    for (const element of [svg, ...svg.querySelectorAll('*')]) {
      for (const name of ['mask', 'clip-path', 'filter', 'fill', 'stroke', 'href', 'xlink:href']) {
        const value = element.getAttribute(name);
        if (!value) continue;
        let next = value;
        for (const [oldId, newId] of ids) {
          next = next.replaceAll('url(#' + oldId + ')', 'url(#' + newId + ')');
          if (next === '#' + oldId) next = '#' + newId;
        }
        if (next !== value) element.setAttribute(name, next);
      }
    }
  }

  window.YMRetroCards = {
    mount(root) {
      // Existing desktop slider clones must already exist at this point.
      root.querySelectorAll('svg[data-ym-retro]').forEach(scopeIds);
      const controllers = window.YMRetro.mountAll(root, { paused: true });
      const cleanups = controllers.map(controller => {
        const card = controller.svg.closest('.slider-item');
        const enter = event => {
          if (event.pointerType !== 'touch') controller.play();
        };
        const leave = () => controller.pause();
        card.addEventListener('pointerenter', enter);
        card.addEventListener('pointerleave', leave);
        card.addEventListener('pointercancel', leave);
        if (matchMedia('(any-hover: hover)').matches && card.matches(':hover')) controller.play();
        return () => {
          card.removeEventListener('pointerenter', enter);
          card.removeEventListener('pointerleave', leave);
          card.removeEventListener('pointercancel', leave);
          controller.destroy();
        };
      });
      return () => cleanups.forEach(cleanup => cleanup());
    }
  };
  window.dispatchEvent(new Event('ym-retro-ready'));
})();
