function ymCardDirection() {
  return document.dir === 'rtl' ? 1 : -1;
}

// On Hebrew pages the fixed logo and menu sit directly over the card title
// and arrows as the section passes the top edge. Observe the actual title
// strip: the site's smooth scrolling moves it with transforms, not scrollY.
if (document.dir === 'rtl' && 'IntersectionObserver' in window) {
  let observer;
  const watchCardHeader = () => {
    observer?.disconnect();
    const bar = document.querySelector('.header .desktop-menu');
    const strip = document.querySelector('.pullupSlider-header');
    if (!bar) return;
    if (!strip) {
      bar.classList.remove('ym-over-cards');
      return;
    }
    const bottom = Math.min(0, bar.offsetHeight + 12 - window.innerHeight);
    observer = new IntersectionObserver(([entry]) => {
      bar.classList.toggle('ym-over-cards', entry.isIntersecting);
    }, {rootMargin: `0px 0px ${bottom}px`});
    observer.observe(strip);
  };
  watchCardHeader();
  document.addEventListener('ym:pageview', watchCardHeader);
  window.addEventListener('resize', watchCardHeader);
}

// Desktop animates between two sets of clones. Mobile scrolls the original
// cards natively. Keep the two layouts in sync when the viewport changes.
function ymResizeCards(slider, gsap) {
  const {track, settings} = slider;
  const {total, slideWidth} = settings;
  const mobile = window.innerWidth <= 749;
  gsap.set(slider.controls, {autoAlpha: !mobile && total > 3 ? 1 : 0});
  // The initial setup creates and mounts its own slides after measuring.
  if (!slider.ymFigureMount || total <= 3 || !slideWidth) return;
  if (mobile && slider.isMobile) return;

  gsap.killTweensOf(track, 'x');
  slider.isAnimating = false;
  if (mobile !== slider.isMobile) {
    slider.off();
    slider.isMobile = mobile;
    if (mobile) {
      track.querySelectorAll('.slider-item.is-clone').forEach(item => item.remove());
      slider.slides = track.querySelectorAll('.slider-item');
      settings.virtual = total;
      gsap.set(track, {x: 0});
      track.scrollLeft = -ymCardDirection() * settings.current * slideWidth;
    } else {
      track.scrollLeft = 0;
      slider.buildClones();
    }
    if (window.YMCardFigures) slider.ymFigureMount();
    else window.addEventListener('ym-figures-ready', slider.ymFigureMount, {once: true});
    slider.on();
  }
  if (!mobile) {
    gsap.set(track, {x: ymCardDirection() * (total + settings.current) * slideWidth});
  }
}
