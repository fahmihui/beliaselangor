<?php
if (!defined('ABSPATH')) {
    exit;
}
$p = $GLOBALS['mbs_arkib_post'];
$url = mbs_arkib_url($p);
$live = mbs_arkib_is_live($p);
$src = mbs_arkib_source($url);
$embed = str_replace(array('&autoplay=1', '&autoplay=true'), '', mbs_arkib_embed_src($url));
$berita = (int) get_post_meta($p->ID, '_mbs_berita_id', true);
$berita = $berita && get_post_status($berita) === 'publish' ? $berita : 0;
$more = array_slice(array_filter(mbs_arkib_videos(), function ($o) use ($p) { return $o->ID !== $p->ID; }), 0, 3);
?>
<link rel="stylesheet" href="<?php echo esc_url(MBS_ARKIB_URL . 'assets/arkib.css?v=' . MBS_ARKIB_VER); ?>">

<section class="band av av-one">
  <div class="wrap av-one-in">
    <p class="av-back"><a class="link" href="<?php echo esc_url(mbs_arkib_link()); ?>">← Arkib Video</a></p>
    <span class="av-tag av-tag-inline <?php echo $live ? 'av-live' : ''; ?>"><?php echo $live ? 'Siaran Langsung' : 'Video'; ?></span>
    <h1><?php echo esc_html(get_the_title($p)); ?></h1>
    <span class="meta"><?php echo esc_html(mbs_hub_date($p)); ?> · <?php echo esc_html($src); ?></span>
    <?php if ($embed) : ?>
      <div class="av-frame av-<?php echo esc_attr(mbs_arkib_shape($url)); ?>">
        <iframe src="<?php echo esc_url($embed); ?>" title="<?php echo esc_attr(get_the_title($p)); ?>" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe>
      </div>
    <?php endif; ?>
    <p class="av-actions">
      <a class="link" href="<?php echo esc_url($url); ?>" rel="noopener">Tonton di <?php echo esc_html($src); ?> →</a>
      <?php if ($berita) : ?><a class="link" href="<?php echo esc_url(get_permalink($berita)); ?>">Baca berita →</a><?php endif; ?>
    </p>
    <?php if (trim($p->post_content)) : ?>
      <div class="av-desc"><?php echo wp_kses_post(wpautop($p->post_content)); ?></div>
    <?php endif; ?>
  </div>
</section>

<?php if ($more) : ?>
<section class="band av av-more">
  <div class="wrap">
    <h2>Video lain</h2>
    <div class="av-grid">
      <?php foreach ($more as $o) : $l = mbs_arkib_is_live($o); ?>
        <article class="av-card">
          <a class="av-thumb" href="<?php echo esc_url(mbs_arkib_link($o)); ?>">
            <img src="<?php echo esc_url(mbs_arkib_thumb($o)); ?>" alt="" loading="lazy">
            <span class="av-play" aria-hidden="true"></span>
            <span class="av-tag <?php echo $l ? 'av-live' : ''; ?>"><?php echo $l ? 'Siaran Langsung' : 'Video'; ?></span>
          </a>
          <div class="av-body">
            <span class="meta"><?php echo esc_html(mbs_hub_date($o)); ?> · <?php echo esc_html(mbs_arkib_source(mbs_arkib_url($o))); ?></span>
            <h3><a href="<?php echo esc_url(mbs_arkib_link($o)); ?>"><?php echo esc_html(get_the_title($o)); ?></a></h3>
          </div>
        </article>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php endif; ?>
