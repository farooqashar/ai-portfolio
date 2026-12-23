// Progressive enhancement: the archive is visible and usable without animation.
export function createMotion() {
  const root = document.documentElement;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const button = document.querySelector('#motion-toggle');
  const animations = new Set();
  const observed = new Set();
  let paused = false, countFrame = 0, stats = [];
  const enabled = () => !paused && !preference.matches;
  const finishCounts = () => stats.forEach(([element, value]) => { element.textContent = value.toLocaleString('en-US'); });

  function animate(element, frames, options = {}) {
    if (!element || !enabled() || typeof element.animate !== 'function') return;
    const animation = element.animate(frames, {
      duration: 700, easing: 'cubic-bezier(.2,.75,.25,1)', ...options
    });
    animations.add(animation);
    const cleanup = () => animations.delete(animation);
    animation.addEventListener('finish', cleanup, {once: true});
    animation.addEventListener('cancel', cleanup, {once: true});
  }
  function updatePreference() {
    root.dataset.motion = enabled() ? 'running' : 'paused';
    button.disabled = preference.matches;
    button.setAttribute('aria-pressed', String(!enabled()));
    button.innerHTML = preference.matches
      ? '<span aria-hidden="true">−</span> Motion reduced'
      : paused ? '<span aria-hidden="true">▷</span> Resume motion'
        : '<span aria-hidden="true">Ⅱ</span> Pause motion';
    if (!enabled()) {
      animations.forEach(animation => animation.finish());
      animations.clear();
      cancelAnimationFrame(countFrame);
      finishCounts();
    }
  }
  button.addEventListener('click', () => { paused = !paused; updatePreference(); });
  if (typeof preference.addEventListener === 'function') preference.addEventListener('change', updatePreference);
  else if (typeof preference.addListener === 'function') preference.addListener(updatePreference);
  updatePreference();

  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      observer.unobserve(element);
      const isBar = element.matches('.month-bar');
      const sibling = isBar ? element.parentElement : element;
      const order = [...sibling.parentElement.children].indexOf(sibling);
      animate(element, isBar
        ? [{transform: 'scaleY(.05)', opacity: .25}, {transform: 'scaleY(1)', opacity: 1}]
        : [{transform: 'translateY(26px)', opacity: 0}, {transform: 'translateY(0)', opacity: 1}],
      {delay: Math.min(order % 12, isBar ? 11 : 4) * (isBar ? 45 : 55), fill: 'backwards'});
    }
  }, {threshold: .08}) : null;

  function reveal() {
    if (!observer) return;
    for (const element of observed) {
      if (!element.isConnected) { observer.unobserve(element); observed.delete(element); }
    }
    document.querySelectorAll('[data-reveal], .section-heading, .closing, .moment-card, .story-card, .month-bar').forEach(element => {
      if (observed.has(element)) return;
      observed.add(element);
      observer.observe(element);
    });
  }
  function countStats(values) {
    stats = Object.entries(values).map(([selector, value]) => {
      const element = document.querySelector(selector);
      element.setAttribute('aria-label', value.toLocaleString('en-US'));
      return [element, value];
    });
    finishCounts();
    if (!enabled() || typeof IntersectionObserver !== 'function') return;
    const counterObserver = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      counterObserver.disconnect();
      if (!enabled()) return;
      const start = performance.now();
      const tick = now => {
        const progress = Math.max(0, Math.min((now - start) / 1150, 1));
        const eased = 1 - (1 - progress) ** 3;
        stats.forEach(([element, value]) => { element.textContent = Math.round(value * eased).toLocaleString('en-US'); });
        if (progress < 1) countFrame = requestAnimationFrame(tick);
      };
      countFrame = requestAnimationFrame(tick);
    }, {threshold: .2});
    counterObserver.observe(document.querySelector('.stats-strip'));
  }
  let scrollFrame = 0;
  const updateProgress = () => {
    const distance = root.scrollHeight - root.clientHeight;
    root.style.setProperty('--reading', distance > 0 ? String(Math.min(1, Math.max(0, scrollY / distance))) : '0');
    scrollFrame = 0;
  };
  const scheduleProgress = () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(updateProgress); };
  addEventListener('scroll', scheduleProgress, {passive: true});
  addEventListener('resize', scheduleProgress);
  updateProgress();

  return {
    reveal,
    countStats,
    scrollBehavior: () => enabled() ? 'smooth' : 'instant',
    intro() {
      document.querySelectorAll('.hero-copy .eyebrow, h1>span, h1>em, .hero-description, .hero-actions, .scope-line').forEach((element, i) => {
        animate(element, [{opacity: 0, transform: 'translateY(22px)'}, {opacity: 1, transform: 'translateY(0)'}], {delay: i * 85, duration: 850, fill: 'backwards'});
      });
      reveal();
      scheduleProgress();
    },
    chapter(index) {
      document.querySelector('#recap-number').textContent = String(index + 1).padStart(2, '0');
      const accents = ['#d2f878','#eddbb4','#d5d4ff','#c6e5ef','#e3db9d','#c7e7c0','#efc9a5','#e1d0e8','#e7cdab','#c1e6d7','#e0dcbc','#eac9ab'];
      document.querySelector('#recap-dialog').style.setProperty('--chapter-accent', accents[index]);
      const content = document.querySelector('#recap-content');
      if (typeof content.getAnimations === 'function') content.getAnimations().forEach(animation => animation.cancel());
      animate(content, [{opacity: 0, transform: 'translateY(20px)'}, {opacity: 1, transform: 'translateY(0)'}], {duration: 450});
    }
  };
}
