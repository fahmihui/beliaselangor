// Gallery lightbox: tap a photo to view it large; arrows, keys or swipe to move.
(function () {
  const items = [...document.querySelectorAll('.gph')];
  const lb = document.getElementById('lb');
  if (!items.length || !lb) return;
  const img = document.getElementById('lb-img');
  const n = document.getElementById('lb-n');
  const cap = document.getElementById('lb-cap');
  const asal = document.getElementById('lb-asal');
  let i = 0;
  let opener = null;

  function show(k) {
    i = (k + items.length) % items.length;
    const it = items[i];
    img.src = it.dataset.src;
    img.alt = it.querySelector('img').alt;
    n.textContent = `${i + 1} / ${items.length}`;
    cap.textContent = it.dataset.cap || '';
    if (it.dataset.asal) { asal.href = it.dataset.asal; asal.hidden = false; } else asal.hidden = true;
    // Warm the next photo so swiping feels instant.
    const nx = items[(i + 1) % items.length];
    if (nx) new Image().src = nx.dataset.src;
  }
  function open(k) {
    opener = document.activeElement;
    lb.hidden = false;
    document.body.style.overflow = 'hidden';
    show(k);
    document.getElementById('lb-close').focus();
  }
  function close() {
    lb.hidden = true;
    img.removeAttribute('src');
    document.body.style.overflow = '';
    if (opener) opener.focus();
  }

  items.forEach((it, k) => it.addEventListener('click', () => open(k)));
  document.getElementById('lb-prev').addEventListener('click', () => show(i - 1));
  document.getElementById('lb-next').addEventListener('click', () => show(i + 1));
  document.getElementById('lb-close').addEventListener('click', close);
  lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
  document.addEventListener('keydown', (e) => {
    if (lb.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') show(i - 1);
    else if (e.key === 'ArrowRight') show(i + 1);
  });
  const m = location.hash.match(/^#foto-(\d+)$/);
  if (m && items[Number(m[1]) - 1]) open(Number(m[1]) - 1);
  let x0 = null;
  img.addEventListener('touchstart', (e) => { if (e.touches.length === 1) x0 = e.touches[0].clientX; }, { passive: true });
  img.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 50) show(dx < 0 ? i + 1 : i - 1);
  });
}());
