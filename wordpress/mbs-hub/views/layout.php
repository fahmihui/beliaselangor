<?php
if (!defined('ABSPATH')) {
    exit;
}
require_once MBS_HUB_DIR . 'views/data.php';
$mbs_logo = content_url('/uploads/2026/01/LOGO-MBNS.png');
$mbs_title = $view === 'badan-gabungan' ? 'Badan Gabungan & MBS Daerah – Majlis Belia Negeri Selangor' : 'Majlis Belia Negeri Selangor – Belia Selangor Teguh & Mara Bersama';
?><!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo('charset'); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?php echo esc_html($mbs_title); ?></title>
<meta name="description" content="Majlis Belia Negeri Selangor (MBS): suara dan wadah pembangunan belia Selangor. Daftar ahli, sertai program, kumpul mata ganjaran dan ikuti berita terkini.">
<?php if (!empty($GLOBALS['mbs_hub_is_preview'])) : ?><meta name="robots" content="noindex,nofollow"><?php endif; ?>
<link rel="icon" href="<?php echo esc_url(content_url('/uploads/2026/01/cropped-LOGO-MBNS-32x32.png')); ?>">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;800;900&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="<?php echo esc_url(MBS_HUB_URL . 'assets/hub.css?v=' . MBS_HUB_VER); ?>">
</head>
<body class="mbs">
<?php if (!empty($GLOBALS['mbs_hub_is_preview'])) : ?>
<div class="pv">Pratonton reka bentuk baharu. Laman sebenar belum berubah.</div>
<?php endif; ?>

<div class="topbar">
  <div class="wrap topbar-in">
    <span class="launch">Pelancaran Platform Digital MBS · <strong>19 Disember 2026</strong> <span id="cd" class="cd"></span></span>
    <span class="toplinks">
      <a href="https://ahli.beliaselangor.com">Portal Ahli</a>
      <a href="https://www.facebook.com/majlisbeliaselangor">Facebook MBS</a>
    </span>
  </div>
</div>

<header class="hdr">
  <div class="wrap hdr-in">
    <a class="brand" href="<?php echo esc_url(mbs_hub_link('home')); ?>">
      <img src="<?php echo esc_url($mbs_logo); ?>" alt="Logo Majlis Belia Negeri Selangor" width="52" height="52">
      <span><b>Majlis Belia</b><b>Negeri Selangor</b></span>
    </a>
    <button class="burger" aria-expanded="false" aria-controls="nav" id="burger"><span></span><span></span><span></span><em>Menu</em></button>
    <nav id="nav" class="nav" aria-label="Menu utama">
      <ul>
        <?php foreach (mbs_hub_menu() as $item) : ?>
          <li class="<?php echo $item[2] ? 'has-sub' : ''; ?>">
            <a href="<?php echo esc_url($item[1]); ?>"><?php echo esc_html($item[0]); ?></a>
            <?php if ($item[2]) : ?>
              <ul class="sub">
                <?php foreach ($item[2] as $sub) : ?>
                  <li><a href="<?php echo esc_url($sub[1]); ?>"><?php echo esc_html($sub[0]); ?></a></li>
                <?php endforeach; ?>
              </ul>
            <?php endif; ?>
          </li>
        <?php endforeach; ?>
      </ul>
      <a class="btn btn-y nav-cta" href="https://ahli.beliaselangor.com">Daftar Ahli</a>
    </nav>
  </div>
</header>

<main id="main">
<?php require MBS_HUB_DIR . 'views/' . $view . '.php'; ?>
</main>

<footer class="ftr">
  <div class="wrap ftr-grid">
    <div>
      <div class="brand brand-ftr">
        <img src="<?php echo esc_url($mbs_logo); ?>" alt="" width="56" height="56">
        <span><b>Majlis Belia</b><b>Negeri Selangor</b></span>
      </div>
      <p>Pertubuhan bukan kerajaan berdaftar di bawah Pendaftar Pertubuhan Belia (ROY), Kementerian Belia dan Sukan Malaysia. No. Pendaftaran PPBM 0024/08.</p>
      <p class="tag">Belia Selangor Teguh &amp; Mara Bersama</p>
    </div>
    <div>
      <h3>Platform Digital</h3>
      <ul>
        <li><a href="https://ahli.beliaselangor.com">Portal Ahli</a></li>
        <li><a href="https://ahli.beliaselangor.com">Daftar Program</a></li>
        <li><a href="https://ahli.beliaselangor.com">Mata &amp; Ganjaran</a></li>
      </ul>
    </div>
    <div>
      <h3>Pautan</h3>
      <ul>
        <li><a href="<?php echo esc_url(home_url('/agenda-pergerakan/')); ?>">Agenda Pergerakan</a></li>
        <li><a href="<?php echo esc_url(home_url('/mbs-daerah/')); ?>">MBS Daerah</a></li>
        <li><a href="<?php echo esc_url(mbs_hub_link('badan-gabungan')); ?>">Badan Gabungan</a></li>
        <li><a href="<?php echo esc_url(home_url('/category/berita/')); ?>">Berita</a></li>
        <li><a href="<?php echo esc_url(home_url('/privacy-policy/')); ?>">Dasar Privasi</a></li>
      </ul>
    </div>
    <div>
      <h3>Hubungi</h3>
      <ul>
        <li><a href="mailto:majlisbeliaselangor@gmail.com">majlisbeliaselangor@gmail.com</a></li>
        <li><a href="https://www.facebook.com/majlisbeliaselangor">Facebook: Majlis Belia Selangor</a></li>
        <li><a href="https://linktr.ee/beliaselangor">Linktree: beliaselangor</a></li>
      </ul>
    </div>
  </div>
  <div class="wrap ftr-base">© <?php echo esc_html(gmdate('Y')); ?> Majlis Belia Negeri Selangor. Hak cipta terpelihara.<small style="display:block;padding:4px 0 14px;font-size:12px">Powered By <a href="https://www.instagram.com/adzhadigitalworks/" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline;display:inline;min-height:0;padding:0;font:inherit">@adzhadigitalworks</a></small></div>
</footer>

<script>
{
  const b = document.getElementById('burger'), n = document.getElementById('nav');
  b.addEventListener('click', () => { const o = n.classList.toggle('open'); b.setAttribute('aria-expanded', o); });
  const cd = document.getElementById('cd'), t = new Date('2026-12-19T09:00:00+08:00').getTime();
  const tick = () => { const d = Math.ceil((t - Date.now()) / 864e5); cd.textContent = d > 1 ? '· ' + d + ' hari lagi' : d === 1 ? '· esok' : ''; };
  tick();
  document.querySelectorAll('[data-filter]').forEach(el => el.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach(x => x.setAttribute('aria-pressed', x === el));
    window.mbsFilter && window.mbsFilter();
  }));
  const q = document.getElementById('q');
  if (q) {
    window.mbsFilter = () => {
      const f = document.querySelector('[data-filter][aria-pressed="true"]').dataset.filter, s = q.value.trim().toLowerCase();
      let shown = 0;
      document.querySelectorAll('.org').forEach(o => { const ok = (f === 'semua' || o.dataset.cat === f) && o.dataset.name.includes(s); o.hidden = !ok; shown += ok; });
      document.getElementById('none').hidden = shown > 0;
    };
    q.addEventListener('input', window.mbsFilter);
  }
}
</script>
</body>
</html>
