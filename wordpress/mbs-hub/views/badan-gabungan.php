<?php
if (!defined('ABSPATH')) {
    exit;
}
$orgs = mbs_hub_orgs();
$labels = array('daerah' => 'MBS Daerah', 'gabungan' => 'Ahli Gabungan', 'bersekutu' => 'Badan Bersekutu');
?>
<section class="phero">
  <div class="wrap">
    <p class="kicker">Rangkaian MBS</p>
    <h1>Badan Gabungan &amp; MBS Daerah</h1>
    <p class="lead">Semua pertubuhan di bawah payung Majlis Belia Negeri Selangor dalam satu halaman. Cari badan anda, ikuti media sosialnya, atau sertai program mereka.</p>
  </div>
</section>

<section class="wrap quick" aria-label="Pautan utama">
  <?php foreach (mbs_hub_quick_links() as $q) : ?>
    <a class="qcard" href="<?php echo esc_url($q[2]); ?>">
      <b><?php echo esc_html($q[0]); ?></b>
      <span><?php echo esc_html($q[1]); ?></span>
    </a>
  <?php endforeach; ?>
</section>

<section class="band dir">
  <div class="wrap">
    <div class="tools">
      <div class="chips" role="group" aria-label="Tapis kategori">
        <button data-filter="semua" aria-pressed="true">Semua (<?php echo count($orgs); ?>)</button>
        <?php foreach ($labels as $k => $l) : ?>
          <button data-filter="<?php echo esc_attr($k); ?>" aria-pressed="false"><?php echo esc_html($l); ?> (<?php echo count(array_filter($orgs, function ($o) use ($k) { return $o[2] === $k; })); ?>)</button>
        <?php endforeach; ?>
      </div>
      <label class="search"><span class="sr">Cari pertubuhan</span><input id="q" type="search" placeholder="Cari nama, contoh: Klang, GPMS"></label>
    </div>

    <div class="orgs">
      <?php foreach ($orgs as $o) :
          $name = strtolower($o[0] . ' ' . $o[1]); ?>
        <article class="org org-<?php echo esc_attr($o[2]); ?>" data-cat="<?php echo esc_attr($o[2]); ?>" data-name="<?php echo esc_attr($name); ?>">
          <span class="badge"><?php echo esc_html($o[1]); ?></span>
          <div class="org-body">
            <span class="cat"><?php echo esc_html($labels[$o[2]]); ?></span>
            <h3><?php echo esc_html($o[0]); ?></h3>
            <?php if ($o[3]) : ?>
              <a class="org-link" href="<?php echo esc_url($o[3]); ?>" rel="noopener">Lawati <?php echo esc_html(mbs_hub_platform($o[3])); ?> →</a>
            <?php else : ?>
              <span class="org-none">Pautan akan dikemas kini</span>
            <?php endif; ?>
          </div>
        </article>
      <?php endforeach; ?>
    </div>
    <p id="none" class="none" hidden>Tiada pertubuhan sepadan dengan carian anda.</p>
    <p class="note">Badan anda tiada pautan atau pautan sudah berubah? E-mel <a href="mailto:majlisbeliaselangor@gmail.com">majlisbeliaselangor@gmail.com</a>.</p>
  </div>
</section>
