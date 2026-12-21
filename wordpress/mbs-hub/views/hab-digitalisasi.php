<?php
if (!defined('ABSPATH')) {
    exit;
}
$hab_user = mbs_hab_user();
$hab_tier = mbs_hab_tier();
$hab_page = mbs_hab_url();
$hab_login = add_query_arg('masuk', '1', $hab_page);
?>
<link rel="stylesheet" href="<?php echo esc_url(MBS_HUB_URL . 'assets/hab.css?v=' . filemtime(MBS_HUB_DIR . 'assets/hab.css')); ?>">
<script>document.title = 'Hab Digitalisasi MBS – Majlis Belia Negeri Selangor';</script>

<section class="phero hab-hero">
  <div class="wrap">
    <p class="kicker">Tentang Kami · Pelan Transformasi Digital MBS</p>
    <h1>Hab Digitalisasi MBS</h1>
    <p class="lead">Semua pautan terkini platform digital Majlis Belia Negeri Selangor di satu tempat, disusun ikut aliran kerja digitalisasi MBS. Pautan yang dipaparkan mengikut akses akaun Portal Ahli anda.</p>
  </div>
</section>

<section class="hab-access">
  <div class="wrap hab-access-in">
    <?php if ($hab_user) : ?>
      <div>
        <p class="hab-who">Log masuk sebagai <b><?php echo esc_html($hab_user['name']); ?></b></p>
        <p class="hab-tier">Akses anda: <span class="tier tier-<?php echo esc_attr($hab_tier); ?>"><?php echo esc_html(mbs_hab_tier_label($hab_tier)); ?></span></p>
      </div>
      <a class="btn hab-btn-line" href="<?php echo esc_url(add_query_arg('keluar', '1', $hab_page)); ?>">Log keluar</a>
    <?php else : ?>
      <div>
        <p class="hab-who"><b>Anda belum log masuk.</b> Hanya pautan umum dipaparkan.</p>
        <p class="hab-tier">Log masuk dengan akaun Portal Ahli untuk lihat pautan ahli, pimpinan dan pentadbir.</p>
      </div>
      <a class="btn btn-y" href="<?php echo esc_url($hab_login); ?>">Log masuk akaun ahli</a>
    <?php endif; ?>
  </div>
  <?php if (isset($_GET['ralat'])) : ?>
    <div class="wrap"><p class="hab-note hab-note-err">Log masuk tidak berjaya. Sila cuba lagi.</p></div>
  <?php elseif (isset($_GET['terhad'])) : ?>
    <div class="wrap"><p class="hab-note hab-note-err">Fail itu terhad kepada tahap akses yang lebih tinggi.</p></div>
  <?php endif; ?>
</section>

<?php foreach (mbs_hab_sections() as $sec) :
    $cards = array_filter($sec['cards'], function ($c) {
        return !$c[6] || mbs_hab_can($c[5]);
    });
    if (!$cards) {
        continue;
    }
    ?>
<section class="band hab-sec" id="<?php echo esc_attr($sec['id']); ?>">
  <div class="wrap">
    <div class="hab-sec-head">
      <h2><?php echo esc_html($sec['title']); ?></h2>
      <p><?php echo esc_html($sec['lead']); ?></p>
    </div>
    <div class="hab-grid<?php echo $sec['steps'] ? ' hab-steps' : ''; ?>">
      <?php foreach ($cards as $c) :
          list($num, $title, $sub, $desc, $links, $need, $secret) = $c;
          $open = array_values(array_filter($links, function ($l) {
              return mbs_hab_can($l[2]);
          }));
          $locked = count($links) - count($open);
          $is_locked = !$open;
          ?>
        <article class="hab-card<?php echo $is_locked ? ' is-locked' : ''; ?><?php echo $secret ? ' is-sulit' : ''; ?>">
          <div class="hab-card-top">
            <?php if ($sec['steps']) : ?>
              <span class="hab-num" aria-hidden="true"><?php echo esc_html($num); ?></span>
            <?php endif; ?>
            <span class="tier tier-<?php echo esc_attr($need); ?>"><?php echo $secret ? 'SULIT · ' : ''; ?><?php echo esc_html(mbs_hab_tier_label($need)); ?></span>
          </div>
          <h3><?php echo $sec['steps'] ? '<span class="sr">Langkah ' . esc_html($num) . ': </span>' : ''; ?><?php echo esc_html($title); ?></h3>
          <p class="hab-sub"><?php echo esc_html($sub); ?></p>
          <p class="hab-desc"><?php echo esc_html($desc); ?></p>
          <?php if ($open) : ?>
            <ul class="hab-links">
              <?php foreach ($open as $l) : ?>
                <li><a href="<?php echo esc_url($l[1]); ?>"><?php echo esc_html($l[0]); ?><span aria-hidden="true">→</span></a></li>
              <?php endforeach; ?>
            </ul>
            <?php if ($locked) : ?>
              <p class="hab-more"><span class="lock" aria-hidden="true"></span><?php echo esc_html($locked . ' pautan lagi untuk tahap akses lebih tinggi'); ?></p>
            <?php endif; ?>
          <?php else : ?>
            <p class="hab-lockmsg"><span class="lock" aria-hidden="true"></span>
              <?php echo esc_html($hab_user ? 'Untuk ' . mbs_hab_tier_label($need) . ' sahaja.' : 'Log masuk untuk buka.'); ?></p>
            <?php if (!$hab_user) : ?>
              <a class="hab-login-link" href="<?php echo esc_url($hab_login); ?>">Log masuk akaun ahli</a>
            <?php endif; ?>
          <?php endif; ?>
        </article>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php endforeach; ?>

<section class="hab-foot">
  <div class="wrap">
    <h2 class="sr">Tahap akses</h2>
    <ul class="hab-legend">
      <li><span class="tier tier-awam">Umum</span> semua orang</li>
      <li><span class="tier tier-ahli">Ahli</span> ahli yang log masuk</li>
      <li><span class="tier tier-pimpinan">Pimpinan MBS</span> berjawatan dalam MBS negeri atau MBS Daerah</li>
      <li><span class="tier tier-pentadbir">Mediator / Pentadbir</span> Mediator MBS Daerah dan Pentadbir Negeri</li>
      <li><span class="tier tier-admin">Admin</span> Urus Setia MBS</li>
    </ul>
    <p class="hab-updated">Pautan dikemas kini <?php echo esc_html(MBS_HAB_UPDATED); ?>. Akses ditentukan oleh profil dan jawatan dalam Portal Ahli.</p>
  </div>
</section>
