<?php
if (!defined('ABSPATH')) {
    exit;
}
$videos = mbs_arkib_videos();
$n_live = count(array_filter($videos, 'mbs_arkib_is_live'));
$years = array_unique(array_map(function ($p) { return get_post_time('Y', false, $p); }, $videos));
?>
<link rel="stylesheet" href="<?php echo esc_url(MBS_ARKIB_URL . 'assets/arkib.css?v=' . MBS_ARKIB_VER); ?>">

<section class="phero">
  <div class="wrap">
    <p class="kicker">Media MBS</p>
    <h1>Arkib Video</h1>
    <p class="lead">Siaran langsung dan video Majlis Belia Negeri Selangor dari saluran YouTube dan Facebook rasmi MBS. Tonton semula Perhimpunan Agung, Hari Belia Negara, forum dan program belia.</p>
  </div>
</section>

<section class="band av">
  <div class="wrap">
    <div class="tools">
      <div class="chips" role="group" aria-label="Tapis jenis video">
        <button data-avf="semua" aria-pressed="true">Semua (<?php echo count($videos); ?>)</button>
        <button data-avf="live" aria-pressed="false">Siaran Langsung (<?php echo (int) $n_live; ?>)</button>
        <button data-avf="video" aria-pressed="false">Video (<?php echo count($videos) - $n_live; ?>)</button>
      </div>
      <div class="av-tools">
        <label class="av-year"><span class="sr">Tahun</span>
          <select id="avy">
            <option value="">Semua tahun</option>
            <?php foreach ($years as $y) : ?><option><?php echo esc_html($y); ?></option><?php endforeach; ?>
          </select>
        </label>
        <label class="search"><span class="sr">Cari video</span><input id="avq" type="search" placeholder="Cari tajuk, contoh: HBN, PAT"></label>
      </div>
    </div>

    <div class="av-grid">
      <?php foreach ($videos as $p) :
          $url = mbs_arkib_url($p);
          $live = mbs_arkib_is_live($p);
          $src = mbs_arkib_source($url); ?>
        <article class="av-card" data-kind="<?php echo $live ? 'live' : 'video'; ?>" data-year="<?php echo esc_attr(get_post_time('Y', false, $p)); ?>" data-name="<?php echo esc_attr(mb_strtolower(get_the_title($p))); ?>">
          <a class="av-thumb" href="<?php echo esc_url(mbs_arkib_link($p)); ?>" data-embed="<?php echo esc_attr(mbs_arkib_embed_src($url)); ?>" data-shape="<?php echo esc_attr(mbs_arkib_shape($url)); ?>" data-title="<?php echo esc_attr(get_the_title($p)); ?>">
            <img src="<?php echo esc_url(mbs_arkib_thumb($p)); ?>" alt="" loading="lazy">
            <span class="av-play" aria-hidden="true"></span>
            <span class="av-tag <?php echo $live ? 'av-live' : ''; ?>"><?php echo $live ? 'Siaran Langsung' : 'Video'; ?></span>
          </a>
          <div class="av-body">
            <span class="meta"><?php echo esc_html(mbs_hub_date($p)); ?> · <?php echo esc_html($src); ?></span>
            <h3><a href="<?php echo esc_url(mbs_arkib_link($p)); ?>"><?php echo esc_html(get_the_title($p)); ?></a></h3>
          </div>
        </article>
      <?php endforeach; ?>
    </div>
    <p id="avnone" class="none" hidden>Tiada video sepadan dengan carian anda.</p>
    <p class="note">Ikuti saluran rasmi MBS: <a href="https://www.youtube.com/@beliaselangor" rel="noopener">YouTube @beliaselangor</a> · <a href="https://www.facebook.com/majlisbeliaselangor" rel="noopener">Facebook Majlis Belia Selangor</a></p>
  </div>
</section>

<dialog class="av-dlg" id="avdlg" aria-label="Pemain video">
  <div class="av-dlg-in">
    <div class="av-dlg-head"><h2 id="avdt"></h2><button type="button" class="av-x" id="avx" aria-label="Tutup">×</button></div>
    <div class="av-frame" id="avframe"></div>
    <a class="link" id="avlink" href="#">Buka halaman video →</a>
  </div>
</dialog>

<script>
{
  const cards = [...document.querySelectorAll('.av-card')], q = document.getElementById('avq'), y = document.getElementById('avy');
  const run = () => {
    const f = document.querySelector('[data-avf][aria-pressed="true"]').dataset.avf, s = q.value.trim().toLowerCase(), yr = y.value;
    let shown = 0;
    cards.forEach(c => { const ok = (f === 'semua' || c.dataset.kind === f) && (!yr || c.dataset.year === yr) && c.dataset.name.includes(s); c.hidden = !ok; shown += ok; });
    document.getElementById('avnone').hidden = shown > 0;
  };
  document.querySelectorAll('[data-avf]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('[data-avf]').forEach(x => x.setAttribute('aria-pressed', x === b)); run();
  }));
  q.addEventListener('input', run); y.addEventListener('change', run);

  const dlg = document.getElementById('avdlg'), fr = document.getElementById('avframe');
  if (dlg.showModal) {
    document.querySelectorAll('.av-thumb[data-embed]').forEach(a => a.addEventListener('click', e => {
      if (!a.dataset.embed || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      fr.className = 'av-frame av-' + a.dataset.shape;
      fr.innerHTML = '';
      const i = document.createElement('iframe');
      i.src = a.dataset.embed; i.title = a.dataset.title; i.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; i.allowFullscreen = true;
      fr.appendChild(i);
      document.getElementById('avdt').textContent = a.dataset.title;
      document.getElementById('avlink').href = a.href;
      dlg.showModal();
    }));
    const close = () => { dlg.close(); };
    document.getElementById('avx').addEventListener('click', close);
    dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
    dlg.addEventListener('close', () => { fr.innerHTML = ''; });
  }
}
</script>
