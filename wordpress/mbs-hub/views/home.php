<?php
if (!defined('ABSPATH')) {
    exit;
}
$up = content_url('/uploads/');
$news = mbs_hub_posts('berita', 6);
$press = mbs_hub_posts('akhbar', 3);
$media = mbs_hub_posts('kenyataan-media', 3);
$agenda = array(
    array('Pengukuhan Struktur Pentadbiran', 'MBS akan digerakkan secara lebih sistematik berdasarkan struktur pentadbiran yang telah dipersetujui.'),
    array('Pemerkasaan Kepimpinan Belia Masa Depan', 'Ruang seluasnya kepada belia berumur 30 tahun ke bawah untuk mengetuai program-program MBS serta memimpin biro-biro utama.'),
    array('Pendekatan Strategik dan Kerjasama Berimpak Tinggi', 'Sejajar dengan moto "Belia Selangor Teguh dan Mara Bersama", setiap inisiatif membawa manfaat nyata kepada masyarakat belia.'),
    array('Mengangkat Visi Malaysia Madani & Aspirasi Kita Selangor', 'Prinsip Malaysia Madani dan aspirasi Kita Selangor diangkat sebagai teras utama setiap program dan inisiatif MBS.'),
    array('Memberdaya Kepemimpinan Wanita dalam MBS', 'Sasaran 30% wanita berada dalam kepimpinan MBS.'),
);
$gallery = array();
foreach (mbs_hub_posts('', 12) as $p) {
    if (has_post_thumbnail($p)) {
        $gallery[] = array(get_the_post_thumbnail_url($p, 'large'), get_the_title($p), get_permalink($p));
    }
}
foreach (array('2026/01/IMG_8246-scaled.jpg', '2026/01/611622579_1265380592291810_1662474134587461968_n.jpg', '2026/01/WhatsApp-Image-2025-07-28-at-15.04.02-1.jpg', '2025/12/pkpimxx-scaled-1.jpg') as $f) {
    if (count($gallery) < 9) {
        $gallery[] = array($up . $f, 'Galeri MBS', '');
    }
}
$gallery = array_slice($gallery, 0, 9);
?>
<section class="hero" style="--hero:url('<?php echo esc_url($up . '2025/12/8971B4D5-757A-4ED0-B9BD-B49EB4DEF70E-scaled.jpg'); ?>')">
  <div class="wrap hero-in">
    <div class="hero-copy">
      <p class="kicker">Majlis Belia Negeri Selangor</p>
      <h1>Belia Selangor Teguh &amp; Mara Bersama</h1>
      <p class="lead">Suara dan wadah belia Selangor sejak 2008. Kini satu hab digital untuk menjadi ahli, menyertai program, daftar masuk dengan QR dan mengumpul mata ganjaran.</p>
      <div class="cta">
        <a class="btn btn-y" href="https://ahli.beliaselangor.com">Daftar sebagai Ahli</a>
        <a class="btn btn-o" href="<?php echo esc_url(mbs_hub_link('badan-gabungan')); ?>">Badan Gabungan</a>
      </div>
    </div>
  </div>
</section>

<style>.portals{grid-template-columns:1.25fr 1fr}@media(max-width:1080px){.portals{grid-template-columns:1fr 1fr}.portal-ahli{grid-column:auto}}@media(max-width:600px){.portals{grid-template-columns:1fr}}</style>
<section class="portals wrap" aria-label="Platform digital MBS">
  <a class="portal portal-ahli" href="https://ahli.beliaselangor.com">
    <span class="p-host">ahli.beliaselangor.com</span>
    <h2>Portal Ahli MBS</h2>
    <p>Satu akaun untuk semua perkara keahlian.</p>
    <ul>
      <li>Daftar program dan acara MBS</li>
      <li>Daftar masuk di lokasi dengan kod QR</li>
      <li>Kumpul mata, tebus ganjaran di PAT tahunan</li>
      <li>Forum ahli dan inisiatif belia</li>
    </ul>
    <span class="p-go">Masuk Portal Ahli →</span>
  </a>
  <a class="portal portal-bg" href="<?php echo esc_url(mbs_hub_link('badan-gabungan')); ?>">
    <span class="p-host">Rangkaian MBS</span>
    <h2>Badan Gabungan &amp; MBS Daerah</h2>
    <p>Hubungi 9 MBS Daerah dan 21 badan gabungan dan bersekutu di seluruh Selangor.</p>
    <span class="p-go">Lihat direktori →</span>
  </a>
</section>

<section class="stats" aria-label="MBS dalam angka">
  <div class="wrap stats-in">
    <div><b>9</b><span>MBS Daerah</span></div>
    <div><b>12</b><span>Ahli Gabungan</span></div>
    <div><b>9</b><span>Badan Bersekutu</span></div>
    <div><b>2008</b><span>Tahun ditubuhkan</span></div>
  </div>
</section>

<section class="band about">
  <div class="wrap about-in">
    <div class="about-copy">
      <h2>Mewakili golongan belia Selangor</h2>
      <p>Majlis Belia Negeri Selangor (MBS) ialah pertubuhan bukan kerajaan yang berdaftar di bawah Pendaftar Pertubuhan Belia (ROY), Kementerian Belia dan Sukan Malaysia, bagi mewakili golongan belia di Selangor serta menjalankan aktiviti pembangunan belia.</p>
      <a class="link" href="<?php echo esc_url(home_url('/agenda-pergerakan/')); ?>">Baca selanjutnya →</a>
      <div class="logos">
        <img src="<?php echo esc_url($up . '2026/01/JATA-SELANGOR.png'); ?>" alt="Jata Negeri Selangor" height="64">
        <img src="<?php echo esc_url($up . '2026/01/MALAYSIA-MADANI-e1767841974805.webp'); ?>" alt="Malaysia Madani" height="40">
        <img src="<?php echo esc_url($up . '2026/01/KITASELANGOR-LOGO-FULL-COLOUR-scaled.png'); ?>" alt="Kita Selangor" height="22">
      </div>
    </div>
    <div class="agenda">
      <h3>Agenda Pergerakan</h3>
      <ol>
        <?php foreach ($agenda as $a) : ?>
          <li><b><?php echo esc_html($a[0]); ?></b><span><?php echo esc_html($a[1]); ?></span></li>
        <?php endforeach; ?>
      </ol>
    </div>
  </div>
</section>

<section class="band news">
  <div class="wrap">
    <div class="sec-head">
      <h2>Berita terkini</h2>
      <a class="link" href="<?php echo esc_url(home_url('/category/berita/')); ?>">Semua berita →</a>
    </div>
    <div class="cards">
      <?php foreach ($news as $i => $p) : ?>
        <a class="card <?php echo $i === 0 ? 'card-lead' : ''; ?>" href="<?php echo esc_url(get_permalink($p)); ?>">
          <span class="ph"><img src="<?php echo esc_url(mbs_hub_thumb($p)); ?>" alt="" loading="lazy"></span>
          <span class="meta"><?php echo esc_html(mbs_hub_date($p)); ?></span>
          <h3><?php echo esc_html(get_the_title($p)); ?></h3>
          <p><?php echo esc_html(mbs_hub_excerpt($p, $i === 0 ? 34 : 18)); ?></p>
        </a>
      <?php endforeach; ?>
    </div>
  </div>
</section>

<section class="band press">
  <div class="wrap press-in">
    <?php foreach (array(array('MBS di Akhbar', $press, 'akhbar'), array('Kenyataan Media', $media, 'kenyataan-media')) as $col) : ?>
      <div class="press-col">
        <div class="sec-head"><h2><?php echo esc_html($col[0]); ?></h2><a class="link" href="<?php echo esc_url(home_url('/category/' . $col[2] . '/')); ?>">Lihat semua →</a></div>
        <?php foreach ($col[1] as $p) : ?>
          <a class="row" href="<?php echo esc_url(get_permalink($p)); ?>">
            <img src="<?php echo esc_url(mbs_hub_thumb($p, 'medium')); ?>" alt="" loading="lazy">
            <span><span class="meta"><?php echo esc_html(mbs_hub_date($p)); ?></span><b><?php echo esc_html(get_the_title($p)); ?></b></span>
          </a>
        <?php endforeach; ?>
      </div>
    <?php endforeach; ?>
  </div>
</section>

<section class="band gallery">
  <div class="wrap">
    <div class="sec-head"><h2>Galeri MBS</h2><a class="link" href="https://www.facebook.com/majlisbeliaselangor/photos">Lagi di Facebook →</a></div>
    <div class="gal">
      <?php foreach ($gallery as $g) : ?>
        <figure><img src="<?php echo esc_url($g[0]); ?>" alt="<?php echo esc_attr($g[1]); ?>" loading="lazy"></figure>
      <?php endforeach; ?>
    </div>
  </div>
</section>

<section class="join">
  <div class="wrap join-in">
    <div>
      <h2>Sertai gerakan belia Selangor</h2>
      <p>Daftar akaun ahli, pilih program yang anda minati dan mula kumpul mata dari program pertama.</p>
    </div>
    <div class="cta">
      <a class="btn btn-y" href="https://ahli.beliaselangor.com">Daftar Ahli Sekarang</a>
      <a class="btn btn-o" href="https://forms.gle/gLRGSKyVFihfjpPf8">Jadi Sukarelawan</a>
    </div>
  </div>
</section>
