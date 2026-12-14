<?php
if (!defined('ABSPATH')) {
    exit;
}
require_once MBS_HUB_DIR . 'views/ajk-data.php';
$ajk = mbs_hub_ajk();
?>
<link rel="stylesheet" href="<?php echo esc_url(MBS_HUB_URL . 'assets/ajk.css?v=' . filemtime(MBS_HUB_DIR . 'assets/ajk.css')); ?>">
<script>document.title = 'Ahli Jawatankuasa Kerja 2024–2027 – Majlis Belia Negeri Selangor';</script>
<?php
$mbs_ajk_card = function ($p, $class = '') {
    $foto = mbs_hub_ajk_photo($p[2]);
    ?>
    <article class="ajk <?php echo esc_attr($class); ?>">
      <div class="ajk-foto">
        <?php if ($foto) : ?>
          <img src="<?php echo esc_url($foto); ?>" alt="<?php echo esc_attr($p[1]); ?>" loading="lazy" width="260" height="260">
        <?php else : ?>
          <span aria-hidden="true"><?php echo esc_html(mbs_hub_initials($p[1])); ?></span>
        <?php endif; ?>
      </div>
      <p class="ajk-jaw"><?php echo esc_html($p[0]); ?></p>
      <h3><?php echo esc_html($p[1]); ?></h3>
    </article>
    <?php
};
?>
<section class="phero">
  <div class="wrap">
    <p class="kicker">Tentang Kami</p>
    <h1>Ahli Jawatankuasa Kerja</h1>
    <p class="lead">Barisan kepimpinan Majlis Belia Negeri Selangor bagi sesi 2024–2027, di bawah naungan Duli Yang Teramat Mulia Raja Muda Selangor.</p>
  </div>
</section>

<section class="band ajk-top">
  <div class="wrap">
    <div class="ajk-lead">
      <?php $mbs_ajk_card($ajk['penaung'], 'ajk-penaung'); ?>
      <?php $mbs_ajk_card($ajk['presiden'], 'ajk-presiden'); ?>
    </div>

    <h2 class="ajk-h">Ahli Majlis Tertinggi</h2>
    <div class="ajk-grid">
      <?php foreach ($ajk['tertinggi'] as $p) {
          $mbs_ajk_card($p);
      } ?>
    </div>
  </div>
</section>

<section class="band ajk-lists">
  <div class="wrap ajk-cols">
    <div class="ajk-box">
      <h2>Ahli Majlis</h2>
      <ol class="ajk-ol">
        <?php foreach ($ajk['ahli_majlis'] as $n) : ?><li><?php echo esc_html($n); ?></li><?php endforeach; ?>
      </ol>
    </div>
    <div>
      <div class="ajk-box">
        <h2>Ahli Kerana Tugas (Ex-Officio)</h2>
        <ul class="ajk-ul">
          <?php foreach ($ajk['ex_officio'] as $n) : ?><li><?php echo esc_html($n); ?></li><?php endforeach; ?>
        </ul>
      </div>
      <div class="ajk-box">
        <h2>Juru Audit Dalam</h2>
        <ul class="ajk-ul">
          <?php foreach ($ajk['juru_audit'] as $n) : ?><li><?php echo esc_html($n); ?></li><?php endforeach; ?>
        </ul>
      </div>
    </div>
  </div>
</section>

<section class="band ajk-wakil">
  <div class="wrap">
    <h2 class="ajk-h">Wakil Tetap Majlis Belia Daerah</h2>
    <div class="ajk-table" role="table" aria-label="Wakil tetap Majlis Belia Daerah">
      <?php foreach ($ajk['daerah'] as $r) : ?>
        <div class="ajk-row" role="row"><span role="cell" class="ajk-org"><?php echo esc_html($r[0]); ?></span><span role="cell"><?php echo esc_html($r[1]); ?></span></div>
      <?php endforeach; ?>
    </div>

    <h2 class="ajk-h">Wakil Tetap Badan Gabungan / Badan Bersekutu</h2>
    <?php foreach (array('gabungan' => 'Badan Gabungan', 'bersekutu' => 'Badan Bersekutu') as $k => $label) : ?>
      <h3 class="ajk-sub"><?php echo esc_html($label); ?></h3>
      <div class="ajk-table" role="table" aria-label="Wakil tetap <?php echo esc_attr($label); ?>">
        <?php foreach ($ajk[$k] as $r) : ?>
          <div class="ajk-row" role="row"><span role="cell" class="ajk-org"><?php echo esc_html($r[0]); ?></span><span role="cell" class="<?php echo $r[1] ? '' : 'ajk-kosong'; ?>"><?php echo esc_html($r[1] ? $r[1] : 'Tiada wakil'); ?></span></div>
        <?php endforeach; ?>
      </div>
    <?php endforeach; ?>
    <p class="note">Senarai daripada Laporan Tahunan 2025 Majlis Belia Negeri Selangor (Perhimpunan Agung Tahunan Kali Ke-42). Ada pembetulan? E-mel <a href="mailto:majlisbeliaselangor@gmail.com">majlisbeliaselangor@gmail.com</a>.</p>
  </div>
</section>
