<?php
/**
 * Plugin Name: MBS Hub
 * Description: Reka bentuk baharu laman utama Majlis Belia Negeri Selangor (warna MBS) dan halaman pautan Badan Gabungan. Pratonton dahulu; hidupkan di Tetapan > MBS Hub.
 * Version: 1.4.0
 * Author: Majlis Belia Negeri Selangor
 * Requires at least: 6.4
 * Requires PHP: 7.4
 */

if (!defined('ABSPATH')) {
    exit;
}

define('MBS_HUB_VER', '1.4.0');
define('MBS_HUB_DIR', plugin_dir_path(__FILE__));
define('MBS_HUB_URL', plugin_dir_url(__FILE__));
define('MBS_HUB_PREVIEW_KEY', 'teguh-mara-2026');

/** Which view (home / badan-gabungan / ahli-jawatankuasa) should render this request, or null to leave WordPress alone. */
function mbs_hub_route()
{
    $preview = isset($_GET['mbs_preview']) && hash_equals(MBS_HUB_PREVIEW_KEY, (string) wp_unslash($_GET['mbs_preview']));
    if ($preview) {
        $view = isset($_GET['view']) ? sanitize_key(wp_unslash($_GET['view'])) : 'home';
        return in_array($view, array('home', 'badan-gabungan', 'ahli-jawatankuasa', 'hab-digitalisasi'), true) ? $view : 'home';
    }
    if (get_option('mbs_hub_hab_live') && mbs_hab_is_request()) {
        return 'hab-digitalisasi';
    }
    if (get_option('mbs_hub_home_live') && is_front_page()) {
        return 'home';
    }
    if (get_option('mbs_hub_bg_live') && is_page('badan-gabungan')) {
        return 'badan-gabungan';
    }
    if (get_option('mbs_hub_ajk_live') && is_page('ahli-jawatankuasa')) {
        return 'ahli-jawatankuasa';
    }
    return null;
}

add_action('template_redirect', function () {
    $view = mbs_hub_route();
    if (!$view) {
        return;
    }
    $GLOBALS['mbs_hub_is_preview'] = isset($_GET['mbs_preview']);
    if ($view === 'hab-digitalisasi') {
        mbs_hab_handle_request(); // log masuk / keluar / fail dalaman; may exit
    }
    status_header(200);
    nocache_headers();
    require MBS_HUB_DIR . 'views/layout.php';
    exit;
}, 1);

require_once MBS_HUB_DIR . 'hab.php';

/** Link to a hub view that keeps the preview key while previewing. */
function mbs_hub_link($view)
{
    if (!empty($GLOBALS['mbs_hub_is_preview'])) {
        $args = array('mbs_preview' => MBS_HUB_PREVIEW_KEY);
        if ($view !== 'home') {
            $args['view'] = $view;
        }
        return add_query_arg($args, home_url('/'));
    }
    return $view === 'home' ? home_url('/') : home_url('/' . $view . '/');
}

function mbs_hub_posts($category_slug, $count)
{
    $args = array(
        'post_type' => 'post',
        'post_status' => 'publish',
        'posts_per_page' => $count,
        'ignore_sticky_posts' => true,
    );
    if ($category_slug) {
        $args['category_name'] = $category_slug;
    }
    return get_posts($args);
}

function mbs_hub_thumb($post, $size = 'large')
{
    $url = get_the_post_thumbnail_url($post, $size);
    return $url ? $url : content_url('/uploads/2026/01/LOGO-MBNS.png');
}

function mbs_hub_date($post)
{
    $bulan = array('', 'Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember');
    $t = get_post_timestamp($post);
    return $t ? wp_date('j', $t) . ' ' . $bulan[(int) wp_date('n', $t)] . ' ' . wp_date('Y', $t) : '';
}

function mbs_hub_excerpt($post, $words = 22)
{
    $text = has_excerpt($post) ? get_the_excerpt($post) : $post->post_content;
    return wp_trim_words(wp_strip_all_tags(strip_shortcodes($text)), $words, '…');
}

/** Settings page: two switches, so going live and rolling back are one click each. */
add_action('admin_menu', function () {
    add_options_page('MBS Hub', 'MBS Hub', 'manage_options', 'mbs-hub', 'mbs_hub_settings_page');
});

add_action('admin_init', function () {
    register_setting('mbs_hub', 'mbs_hub_home_live', array('type' => 'boolean', 'sanitize_callback' => 'rest_sanitize_boolean', 'default' => false));
    register_setting('mbs_hub', 'mbs_hub_bg_live', array('type' => 'boolean', 'sanitize_callback' => 'rest_sanitize_boolean', 'default' => false));
    register_setting('mbs_hub', 'mbs_hub_ajk_live', array('type' => 'boolean', 'sanitize_callback' => 'rest_sanitize_boolean', 'default' => false));
    register_setting('mbs_hub', 'mbs_hub_hab_live', array('type' => 'boolean', 'sanitize_callback' => 'rest_sanitize_boolean', 'default' => false));
});

function mbs_hub_settings_page()
{
    $preview = add_query_arg('mbs_preview', MBS_HUB_PREVIEW_KEY, home_url('/'));
    ?>
    <div class="wrap">
        <h1>MBS Hub</h1>
        <p>Pratonton: <a href="<?php echo esc_url($preview); ?>" target="_blank">Laman Utama</a> ·
            <a href="<?php echo esc_url(add_query_arg('view', 'badan-gabungan', $preview)); ?>" target="_blank">Badan Gabungan</a> ·
            <a href="<?php echo esc_url(add_query_arg('view', 'ahli-jawatankuasa', $preview)); ?>" target="_blank">Ahli Jawatankuasa</a> ·
            <a href="<?php echo esc_url(add_query_arg('view', 'hab-digitalisasi', $preview)); ?>" target="_blank">Hab Digitalisasi MBS</a></p>
        <form method="post" action="options.php">
            <?php settings_fields('mbs_hub'); ?>
            <table class="form-table">
                <tr><th>Laman Utama baharu</th><td><label><input type="checkbox" name="mbs_hub_home_live" value="1" <?php checked(get_option('mbs_hub_home_live')); ?>> Paparkan reka bentuk baharu di beliaselangor.com</label></td></tr>
                <tr><th>Halaman Badan Gabungan baharu</th><td><label><input type="checkbox" name="mbs_hub_bg_live" value="1" <?php checked(get_option('mbs_hub_bg_live')); ?>> Paparkan halaman pautan baharu di /badan-gabungan/</label></td></tr>
                <tr><th>Hab Digitalisasi MBS</th><td><label><input type="checkbox" name="mbs_hub_hab_live" value="1" <?php checked(get_option('mbs_hub_hab_live')); ?>> Buka halaman /hab-digitalisasi-mbs/ dan sub-menu "Hab Digitalisasi MBS" di bawah Tentang Kami</label></td></tr>
                <tr><th>Halaman Ahli Jawatankuasa baharu</th><td><label><input type="checkbox" name="mbs_hub_ajk_live" value="1" <?php checked(get_option('mbs_hub_ajk_live')); ?>> Paparkan senarai AJK sesi 2024-2027 baharu di /ahli-jawatankuasa/</label></td></tr>
            </table>
            <p>Nyahtanda untuk kembali kepada reka bentuk Breakdance asal. Tiada kandungan dipadam.</p>
            <?php submit_button(); ?>
        </form>
    </div>
    <?php
}

/**
 * Article typography for single posts in Berita, Kenyataan Media / Artikel and Akhbar:
 * justified paragraphs on tablet and desktop, left-aligned on narrow phones, comfortable spacing.
 */
define('MBS_HUB_ARTICLE_CATS', array('berita', 'kenyataan-media', 'akhbar'));

function mbs_hub_is_article()
{
    return is_singular('post') && has_category(MBS_HUB_ARTICLE_CATS, get_queried_object_id());
}

add_filter('body_class', function ($classes) {
    if (mbs_hub_is_article()) {
        $classes[] = 'mbs-artikel';
        $post = get_queried_object();
        // The featured image is a listing thumbnail. When the post body already shows the photo,
        // or the featured image is only the MBS logo placeholder, leave it out of the post page.
        if (($post && stripos($post->post_content, '<img') !== false) || (int) get_post_thumbnail_id($post) === 15) {
            $classes[] = 'mbs-tanpa-gambar-utama';
        }
    }
    return $classes;
});

add_action('wp_enqueue_scripts', function () {
    if (mbs_hub_is_article()) {
        wp_enqueue_style('mbs-hub-artikel', MBS_HUB_URL . 'assets/artikel.css', array(), MBS_HUB_VER);
    }
}, 99);

/** The site's language is en-US, but articles are in Malay: tell browsers so hyphenation and screen readers use Malay. */
add_filter('language_attributes', function ($output) {
    if (!is_admin() && mbs_hub_is_article()) {
        return preg_replace('/lang="[^"]*"/', 'lang="ms-MY"', $output);
    }
    return $output;
});
