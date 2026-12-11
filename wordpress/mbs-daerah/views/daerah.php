<?php
if (!defined('ABSPATH')) {
    exit;
}
require_once __DIR__ . '/data.php';
$daerah = mbs_daerah_list();
$pending = '<span class="dz-tbc">Akan dikemas kini</span>';
?>
<link rel="stylesheet" href="<?php echo esc_url(MBS_DAERAH_URL . 'assets/daerah.css?v=' . MBS_DAERAH_VER); ?>">

<section class="phero">
  <div class="wrap">
    <p class="kicker">Rangkaian MBS</p>
    <h1>MBS Daerah</h1>
    <p class="lead">Sembilan Majlis Belia Selangor Daerah menggerakkan program belia di setiap pelosok negeri. Kenali pimpinan, badan gabungan dan saluran rasmi daerah anda.</p>
  </div>
</section>

<section class="wrap dz-jump" aria-label="Pilih daerah">
  <div class="dz-jump-in">
    <span class="dz-jump-lbl">Pilih daerah</span>
    <ul>
      <?php foreach ($daerah as $d) : ?>
        <li><a href="#<?php echo esc_attr($d['slug']); ?>"><?php echo esc_html($d['name']); ?></a></li>
      <?php endforeach; ?>
    </ul>
  </div>
</section>

<section class="band">
  <div class="wrap">
    <div class="dz-grid">
      <?php foreach ($daerah as $i => $d) : ?>
        <article class="dz dz-c<?php echo (int) ($i % 3); ?>" id="<?php echo esc_attr($d['slug']); ?>">
          <header class="dz-head">
            <span class="dz-logo"><img src="<?php echo esc_url(content_url('/uploads/2026/01/LOGO-MBNS.png')); ?>" alt="Logo MBS Daerah <?php echo esc_attr($d['name']); ?>" width="64" height="64" loading="lazy"></span>
            <div>
              <span class="cat">Majlis Belia Selangor Daerah</span>
              <h2><?php echo esc_html($d['name']); ?></h2>
            </div>
          </header>

          <dl class="dz-facts">
            <div><dt>Pengerusi</dt><dd><?php echo $d['chair'] ? esc_html($d['chair']) : $pending; // phpcs:ignore ?></dd></div>
            <div><dt>Wakil Tetap ke MBS</dt><dd><?php echo esc_html($d['wakil']); ?></dd></div>
            <?php if ($d['est']) : ?><div><dt>Ditubuhkan</dt><dd><?php echo esc_html($d['est']); ?></dd></div><?php endif; ?>
            <?php if ($d['reg']) : ?><div><dt>No. Pendaftaran</dt><dd><?php echo esc_html($d['reg']); ?></dd></div><?php endif; ?>
            <div><dt>Mesyuarat Agung Tahunan</dt><dd><?php echo esc_html($d['agm']); ?></dd></div>
            <?php if ($d['members']) : ?><div><dt>Badan gabungan &amp; bersekutu</dt><dd><?php echo count($d['members']); ?> pertubuhan</dd></div><?php endif; ?>
          </dl>

          <?php if ($d['highlight']) : ?>
            <p class="dz-hl"><b>Sorotan 2024</b><?php echo esc_html($d['highlight']); ?></p>
          <?php endif; ?>

          <?php if ($d['members']) : ?>
            <details class="dz-mem">
              <summary>Lihat <?php echo count($d['members']); ?> badan gabungan &amp; bersekutu</summary>
              <ul>
                <?php foreach ($d['members'] as $m) : ?><li><?php echo esc_html($m); ?></li><?php endforeach; ?>
              </ul>
            </details>
          <?php endif; ?>

          <div class="dz-contact">
            <?php if ($d['address']) : ?><p class="dz-addr"><?php echo esc_html($d['address']); ?></p><?php endif; ?>
            <?php if ($d['email']) : ?><a class="dz-mail" href="mailto:<?php echo esc_attr($d['email']); ?>"><?php echo esc_html($d['email']); ?></a><?php endif; ?>
            <div class="dz-links">
              <?php foreach ($d['links'] as $u) : ?>
                <a class="org-link" href="<?php echo esc_url($u); ?>" rel="noopener"><?php echo esc_html(mbs_daerah_platform($u)); ?> →</a>
              <?php endforeach; ?>
            </div>
          </div>
        </article>
      <?php endforeach; ?>
    </div>

    <p class="note">Maklumat daripada Penyata Tahunan Majlis Belia Negeri Selangor 2024 dan saluran rasmi MBS. Ada maklumat daerah anda yang berubah atau belum lengkap? E-mel <a href="mailto:majlisbeliaselangor@gmail.com">majlisbeliaselangor@gmail.com</a>.</p>
  </div>
</section>

<section class="join">
  <div class="wrap join-in">
    <div>
      <h2>Sertai belia di daerah anda</h2>
      <p>Daftar sebagai ahli MBS untuk menyertai program daerah, mendaftar kehadiran dengan kod QR dan mengumpul mata ganjaran.</p>
    </div>
    <a class="btn btn-y" href="https://ahli.beliaselangor.com">Daftar Ahli</a>
  </div>
</section>
