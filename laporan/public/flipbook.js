// Flipbook reader: StPageFlip (page-flip, MIT) over page images rendered by
// the server. Only pages near the current one are loaded, so a 260-page
// report opens quickly on a phone. One page at a time on narrow screens,
// two pages side by side on wide screens.
(function () {
  var el = document.getElementById('flipbook');
  if (!el || !window.St) return;
  var total = Number(el.dataset.pages);
  var w = Number(el.dataset.w) || 1400, h = Number(el.dataset.h) || 1980;
  var pages = el.querySelectorAll('.page');
  var input = document.getElementById('fb-page');
  var thumbs = document.getElementById('fb-thumbs');
  var restricted = el.dataset.restricted === '1';

  function load(i) {
    for (var k = i - 2; k <= i + 4; k++) {
      var img = pages[k] && pages[k].querySelector('img');
      if (img && !img.getAttribute('src')) img.src = img.dataset.src;
    }
  }
  var start = Math.min(total, Math.max(1, Number((location.hash.match(/ms=(\d+)/) || [])[1]) || 1)) - 1;
  load(start);

  // Fit the spread in the window on computers; full width on phones.
  var wide = window.innerWidth >= 768;
  var maxH = wide ? Math.max(420, window.innerHeight - 290) : 1415;
  var maxW = wide ? Math.round(maxH * w / h) : 1000;
  if (wide) el.parentElement.style.maxWidth = '100%';
  var base = 550;
  var pf = new St.PageFlip(el, {
    width: base, height: Math.round(base * h / w), size: 'stretch',
    minWidth: 260, maxWidth: maxW, minHeight: 360, maxHeight: maxH,
    showCover: true, usePortrait: true, mobileScrollSupport: true,
    maxShadowOpacity: 0.45, flippingTime: 700, startPage: start, swipeDistance: 30,
  });
  pf.loadFromHTML(pages);

  function current() { return pf.getCurrentPageIndex(); }
  function show(i) {
    load(i);
    input.value = i + 1;
    if (history.replaceState) history.replaceState(null, '', '#ms=' + (i + 1));
    var on = thumbs.querySelector('.on');
    if (on) on.classList.remove('on');
    var t = thumbs.querySelector('[data-n="' + (i + 1) + '"]');
    if (t) t.classList.add('on');
  }
  pf.on('flip', function (e) { show(e.data); });
  pf.on('init', function () { show(current()); });

  document.getElementById('fb-prev').onclick = function () { pf.flipPrev(); };
  document.getElementById('fb-next').onclick = function () { pf.flipNext(); };
  input.onchange = function () {
    var n = Math.min(total, Math.max(1, Number(input.value) || 1));
    pf.turnToPage(n - 1); show(n - 1);
  };
  document.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'INPUT' || !zoombox.hidden) return;
    if (e.key === 'ArrowRight') pf.flipNext();
    if (e.key === 'ArrowLeft') pf.flipPrev();
  });

  var tbtn = document.getElementById('fb-thumbs-btn');
  tbtn.onclick = function () {
    thumbs.hidden = !thumbs.hidden;
    tbtn.setAttribute('aria-expanded', String(!thumbs.hidden));
    if (!thumbs.hidden) thumbs.querySelectorAll('img[data-src]').forEach(function (img) { img.src = img.dataset.src; img.removeAttribute('data-src'); });
  };
  thumbs.onclick = function (e) {
    var b = e.target.closest('.thumb');
    if (!b) return;
    var n = Number(b.dataset.n) - 1;
    pf.turnToPage(n); show(n);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Zoom: the current page at 100-300% in a scrollable overlay.
  var zoombox = document.getElementById('fb-zoombox');
  var zimg = document.getElementById('zb-img');
  function openZoom(n) {
    zimg.src = '/' + location.pathname.split('/').slice(1, 3).join('/') + '/p/' + (n + 1) + '.webp';
    zimg.alt = 'Muka surat ' + (n + 1);
    document.getElementById('zb-label').textContent = 'Muka surat ' + (n + 1) + ' / ' + total;
    setZoom(2);
    zoombox.hidden = false;
    document.getElementById('zb-close').focus();
  }
  function setZoom(z) { zimg.style.width = (z * 100) + '%'; }
  zoombox.addEventListener('click', function (e) {
    if (e.target.dataset.z) setZoom(Number(e.target.dataset.z));
    if (e.target.id === 'zb-close') zoombox.hidden = true;
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') zoombox.hidden = true; });
  document.getElementById('fb-zoom').onclick = function () { openZoom(current()); };
  el.addEventListener('dblclick', function () { openZoom(current()); });

  if (restricted) {
    document.addEventListener('contextmenu', function (e) { if (e.target.tagName === 'IMG') e.preventDefault(); });
  }
})();
