// The existing slider calls mount after creating its desktop clones, and
// disposes the returned cleanup on navigation. Pause preserves each phase.
window.YMCardFigures = {
  mount(root) {
    const cleanups = [...root.querySelectorAll('[data-ym-figure]')].map(host => {
      const figure = window.YMFigures.mount(host, {
        paused: true,
        speed: host.getAttribute('data-ym-figure') === 'torus' ? 0.25 : 1
      });
      const card = host.closest('.slider-item');
      const enter = event => {
        if (event.pointerType !== 'touch') figure.resume();
      };
      const leave = () => figure.pause();
      card.addEventListener('pointerenter', enter);
      card.addEventListener('pointerleave', leave);
      card.addEventListener('pointercancel', leave);
      if (matchMedia('(any-hover: hover)').matches && card.matches(':hover')) {
        figure.resume();
      }
      return () => {
        card.removeEventListener('pointerenter', enter);
        card.removeEventListener('pointerleave', leave);
        card.removeEventListener('pointercancel', leave);
        figure.destroy();
      };
    });
    let retroCleanup;
    const mountRetro = () => { retroCleanup = window.YMRetroCards.mount(root); };
    if (root.querySelector('svg[data-ym-retro]')) {
      if (window.YMRetroCards) mountRetro();
      else window.addEventListener('ym-retro-ready', mountRetro, { once: true });
    }
    let playerModesCleanup;
    const mountPlayerModes = () => { playerModesCleanup = window.YMPlayerModeCards.mount(root); };
    if (root.querySelector('[data-ym-player-mode]')) {
      if (window.YMPlayerModeCards) mountPlayerModes();
      else window.addEventListener('ym-player-modes-ready', mountPlayerModes, { once: true });
    }
    let scrobblingCleanup;
    const mountScrobbling = () => { scrobblingCleanup = window.YMScrobblingCards.mount(root); };
    if (root.querySelector('[data-ym-scrobbling-figure]')) {
      if (window.YMScrobblingCards) mountScrobbling();
      else window.addEventListener('ym-scrobbling-ready', mountScrobbling, { once: true });
    }
    let personalizationCleanup;
    const mountPersonalization = () => { personalizationCleanup = window.YMPersonalizationCards.mount(root); };
    if (root.querySelector('[data-ym-personalization-figure]')) {
      if (window.YMPersonalizationCards) mountPersonalization();
      else window.addEventListener('ym-personalization-ready', mountPersonalization, { once: true });
    }
    let capabilitiesCleanup;
    const mountCapabilities = () => { capabilitiesCleanup = window.YMCapabilityCards.mount(root); };
    if (root.querySelector('[data-ym-cap-custom]')) {
      if (window.YMCapabilityCards) mountCapabilities();
      else window.addEventListener('ym-capabilities-ready', mountCapabilities, { once: true });
    }
    return () => {
      window.removeEventListener('ym-capabilities-ready', mountCapabilities);
      capabilitiesCleanup?.();
      window.removeEventListener('ym-personalization-ready', mountPersonalization);
      personalizationCleanup?.();
      window.removeEventListener('ym-scrobbling-ready', mountScrobbling);
      scrobblingCleanup?.();
      window.removeEventListener('ym-player-modes-ready', mountPlayerModes);
      playerModesCleanup?.();
      window.removeEventListener('ym-retro-ready', mountRetro);
      retroCleanup?.();
      cleanups.forEach(cleanup => cleanup());
    };
  }
};
window.dispatchEvent(new Event('ym-figures-ready'));
