/* InstaLanding design system · Siliq · siliq@1.0.0 · component script (menu, pricing switch, marquee, form) */
(function () {
  'use strict';
  /* Siliq components. No GSAP: the menu sheet, the pricing switch, the review marquee and the form run here. */
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function each(scope, sel, fn) { [].forEach.call(scope.querySelectorAll(sel), fn); }

  function initMarquee(mq) {
    if (mq._sqBuilt) return;
    mq._sqBuilt = true;
    var track = mq.querySelector('.sq-marquee-track'), list = mq.querySelector('.sq-marquee-list');
    if (!track || !list || !list.children.length || reduce) return;
    var copy = list.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    each(copy, 'a, button', function (a) { a.tabIndex = -1; });
    track.appendChild(copy);
    mq.classList.add('sq-is-running');
  }
  function init(scope) { each(scope, '[data-sq-marquee]', initMarquee); }
  init(document);
  if (window.MutationObserver) {
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; init(document); });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  function setMenu(head, open) {
    var btn = head.querySelector('.sq-menu-btn');
    head.classList.toggle('sq-is-open', open);
    if (!btn) return;
    btn.setAttribute('aria-expanded', String(open));
    var label = btn.getAttribute(open ? 'data-sq-label-close' : 'data-sq-label-open');
    if (label) btn.setAttribute('aria-label', label);
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    var menu = t.closest('.sq-menu-btn');
    if (menu) { var head = menu.closest('.sq-site-head'); if (head) setMenu(head, !head.classList.contains('sq-is-open')); return; }
    var sheetLink = t.closest('.sq-sheet a');
    if (sheetLink) { setMenu(sheetLink.closest('.sq-site-head'), false); return; }
    var sw = t.closest('.sq-switch');
    if (sw) {
      var on = sw.getAttribute('aria-checked') !== 'true';
      sw.setAttribute('aria-checked', String(on));
      var scope = sw.closest('[data-sq-pricing]') || document;
      each(scope, '[data-sq-weekly][data-sq-monthly]', function (el) {
        el.textContent = on ? el.getAttribute('data-sq-monthly') : el.getAttribute('data-sq-weekly');
        if (el.style.getPropertyValue('--sq-len')) el.style.setProperty('--sq-len', String(Math.max(1, el.textContent.trim().length)));
      });
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') each(document, '.sq-site-head.sq-is-open', function (h) { setMenu(h, false); });
  });
  document.addEventListener('submit', function (e) {
    var form = e.target.closest && e.target.closest('[data-sq-form]');
    if (!form) return;
    e.preventDefault();
    if (!form.checkValidity()) { form.reportValidity(); return; }
    var btn = form.querySelector('[data-sq-sent]'), label = btn && btn.querySelector('.sq-btn-label');
    if (label) label.textContent = btn.getAttribute('data-sq-sent');
    if (btn) btn.disabled = true;
    form.classList.add('sq-is-sent');
  });
})();
