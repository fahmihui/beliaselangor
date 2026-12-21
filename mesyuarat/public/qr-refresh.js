// Reload the attendance QR every 10 s (the code itself changes every 30 s).
(() => {
  const img = document.getElementById('qr');
  if (!img) return;
  setInterval(() => { img.src = `${img.dataset.src}?t=${Date.now()}`; }, 10000);
})();
