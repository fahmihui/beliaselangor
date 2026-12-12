<?php
/**
 * Plugin Name: MBS Hub – Arkib Video
 * Description: Halaman baharu /arkib-video/ (video YouTube dan Facebook MBS, siaran langsung dan video) dalam reka bentuk MBS Hub. Video dibenamkan, tidak dimuat naik semula. Perlu plugin MBS Hub aktif. Hidupkan atau matikan di Tetapan > Arkib Video.
 * Version: 1.0.0
 * Author: Majlis Belia Negeri Selangor
 * Requires at least: 6.4
 * Requires PHP: 7.4
 */

if (!defined('ABSPATH')) {
    exit;
}

define('MBS_ARKIB_VER', '1.0.0');
define('MBS_ARKIB_DIR', plugin_dir_path(__FILE__));
define('MBS_ARKIB_URL', plugin_dir_url(__FILE__));

/*
 * Each arkib-video post keeps its video link in post meta:
 *   _mbs_video_url  YouTube or Facebook URL (the only field an editor needs)
 *   _mbs_video_ref  "yt:<id>" or "fb:<post id>", used to avoid importing a video twice
 *   _mbs_berita_id  the Berita post the video came from, if any
 * Category "siaran-langsung" (live) or "video" decides the filter chip.
 */

/** YouTube video id from a URL, or ''. */
function mbs_arkib_youtube_id($url)
{
    if (preg_match('#(?:youtube(?:-nocookie)?\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/|live/)|youtu\.be/)([A-Za-z0-9_-]{11})#', (string) $url, $m)) {
        return $m[1];
    }
    return '';
}

function mbs_arkib_source($url)
{
    return mbs_arkib_youtube_id($url) ? 'YouTube' : (strpos((string) $url, 'facebook.com') !== false ? 'Facebook' : '');
}

/** iframe src for the player. Facebook videos and reels use the video plugin; other Facebook posts use the post plugin. */
function mbs_arkib_embed_src($url)
{
    $yt = mbs_arkib_youtube_id($url);
    if ($yt) {
        return 'https://www.youtube-nocookie.com/embed/' . $yt . '?rel=0&autoplay=1';
    }
    if (strpos($url, 'facebook.com') === false) {
        return '';
    }
    if (preg_match('#/(videos|reel|watch)/#', $url)) {
        return 'https://www.facebook.com/plugins/video.php?show_text=false&autoplay=true&width=1280&href=' . rawurlencode($url);
    }
    return 'https://www.facebook.com/plugins/post.php?show_text=true&width=500&href=' . rawurlencode($url);
}

/** Shape of the player box: wide (16:9), tall (Facebook reels) or post (Facebook post embed). */
function mbs_arkib_shape($url)
{
    if (mbs_arkib_youtube_id($url)) {
        return 'wide';
    }
    if (strpos($url, '/reel/') !== false) {
        return 'tall';
    }
    return preg_match('#/(videos|watch)/#', $url) ? 'wide' : 'post';
}

function mbs_arkib_url($post)
{
    return (string) get_post_meta(is_object($post) ? $post->ID : $post, '_mbs_video_url', true);
}

function mbs_arkib_thumb($post)
{
    $img = get_the_post_thumbnail_url($post, 'medium_large');
    if ($img) {
        return $img;
    }
    $yt = mbs_arkib_youtube_id(mbs_arkib_url($post));
    return $yt ? 'https://i.ytimg.com/vi/' . $yt . '/hqdefault.jpg' : content_url('/uploads/2026/01/LOGO-MBNS.png');
}

function mbs_arkib_is_live($post)
{
    return has_category('siaran-langsung', $post);
}

/** Published videos that have a video link, newest first. */
function mbs_arkib_videos()
{
    return get_posts(array(
        'post_type' => 'arkib-video',
        'post_status' => 'publish',
        'posts_per_page' => -1,
        'orderby' => 'date',
        'order' => 'DESC',
        'meta_key' => '_mbs_video_url',
        'meta_compare' => '!=',
        'meta_value' => '',
    ));
}

/** Link to the archive or to one video, keeping the preview key while previewing. */
function mbs_arkib_link($post = null)
{
    if (!empty($GLOBALS['mbs_hub_is_preview']) && defined('MBS_HUB_PREVIEW_KEY')) {
        $args = array('mbs_preview' => MBS_HUB_PREVIEW_KEY, 'view' => 'arkib-video');
        if ($post) {
            $args['video'] = $post->ID;
        }
        return add_query_arg($args, home_url('/'));
    }
    return $post ? get_permalink($post) : home_url('/arkib-video/');
}

/** 'list', a post object (one video), or null to leave WordPress alone. */
function mbs_arkib_route()
{
    if (!defined('MBS_HUB_DIR') || !defined('MBS_HUB_PREVIEW_KEY')) {
        return null;
    }
    $preview = isset($_GET['mbs_preview'], $_GET['view'])
        && hash_equals(MBS_HUB_PREVIEW_KEY, (string) wp_unslash($_GET['mbs_preview']))
        && sanitize_key(wp_unslash($_GET['view'])) === 'arkib-video';
    if ($preview) {
        $id = isset($_GET['video']) ? absint($_GET['video']) : 0;
        $p = $id ? get_post($id) : null;
        return ($p && $p->post_type === 'arkib-video') ? $p : 'list';
    }
    if (!get_option('mbs_arkib_live')) {
        return null;
    }
    if (is_page('arkib-video')) {
        return 'list';
    }
    if (is_singular('arkib-video')) {
        $p = get_queried_object();
        return ($p && mbs_arkib_url($p)) ? $p : null;
    }
    return null;
}

add_action('template_redirect', function () {
    $route = mbs_arkib_route();
    if (!$route) {
        return;
    }
    $GLOBALS['mbs_hub_is_preview'] = isset($_GET['mbs_preview']);
    $GLOBALS['mbs_arkib_post'] = is_object($route) ? $route : null;
    $view = '../../' . basename(MBS_ARKIB_DIR) . '/views/' . (is_object($route) ? 'single' : 'arkib');
    if (is_object($route)) {
        $title = get_the_title($route) . ' – Arkib Video MBS';
        $desc = wp_trim_words(wp_strip_all_tags($route->post_content), 30, '…');
    } else {
        $title = 'Arkib Video – Majlis Belia Negeri Selangor';
        $desc = 'Siaran langsung dan video Majlis Belia Negeri Selangor dari YouTube dan Facebook: Perhimpunan Agung Tahunan, Hari Belia Negara, forum dan program belia Selangor.';
    }
    status_header(200);
    nocache_headers();
    ob_start();
    require MBS_HUB_DIR . 'views/layout.php';
    $html = ob_get_clean();
    $html = preg_replace('#<title>.*?</title>#s', '<title>' . esc_html($title) . '</title>', $html, 1);
    $html = preg_replace('#<meta name="description" content="[^"]*">#', '<meta name="description" content="' . esc_attr($desc) . '">', $html, 1);
    echo $html; // phpcs:ignore WordPress.Security.EscapeOutput -- built from escaped templates.
    exit;
}, 0);

/* Editor: one field for the video link on each Arkib Video. */
add_action('add_meta_boxes_arkib-video', function () {
    add_meta_box('mbs_arkib_url', 'Pautan Video (YouTube atau Facebook)', function ($post) {
        wp_nonce_field('mbs_arkib_save', 'mbs_arkib_nonce');
        $url = mbs_arkib_url($post);
        echo '<p><input type="url" name="mbs_video_url" value="' . esc_attr($url) . '" style="width:100%" placeholder="https://www.youtube.com/watch?v=... atau https://www.facebook.com/.../videos/..."></p>';
        echo '<p class="description">Tampal pautan video. Video dibenamkan dari YouTube atau Facebook, tidak perlu muat naik. Pilih kategori <b>Siaran Langsung</b> atau <b>Video</b>. Tarikh terbit = tarikh asal video.</p>';
    }, 'arkib-video', 'normal', 'high');
});

add_action('save_post_arkib-video', function ($post_id) {
    if (!isset($_POST['mbs_arkib_nonce']) || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['mbs_arkib_nonce'])), 'mbs_arkib_save')) {
        return;
    }
    if (!current_user_can('edit_post', $post_id) || wp_is_post_revision($post_id)) {
        return;
    }
    $url = isset($_POST['mbs_video_url']) ? esc_url_raw(trim(wp_unslash($_POST['mbs_video_url']))) : '';
    if ($url) {
        update_post_meta($post_id, '_mbs_video_url', $url);
        $yt = mbs_arkib_youtube_id($url);
        if ($yt && !get_post_meta($post_id, '_mbs_video_ref', true)) {
            update_post_meta($post_id, '_mbs_video_ref', 'yt:' . $yt);
        }
    } else {
        delete_post_meta($post_id, '_mbs_video_url');
    }
});

/* Settings: one switch, so going live and rolling back are one click each. */
add_action('admin_menu', function () {
    add_options_page('Arkib Video', 'Arkib Video', 'manage_options', 'mbs-arkib', 'mbs_arkib_settings_page');
});

add_action('admin_init', function () {
    register_setting('mbs_arkib', 'mbs_arkib_live', array('type' => 'boolean', 'sanitize_callback' => 'rest_sanitize_boolean', 'default' => false));
});

function mbs_arkib_settings_page()
{
    $preview = defined('MBS_HUB_PREVIEW_KEY') ? add_query_arg(array('mbs_preview' => MBS_HUB_PREVIEW_KEY, 'view' => 'arkib-video'), home_url('/')) : '';
    ?>
    <div class="wrap">
        <h1>Arkib Video</h1>
        <?php if (!defined('MBS_HUB_DIR')) : ?>
            <div class="notice notice-error"><p>Plugin MBS Hub perlu aktif.</p></div>
        <?php endif; ?>
        <?php if ($preview) : ?><p>Pratonton: <a href="<?php echo esc_url($preview); ?>" target="_blank">Halaman Arkib Video baharu</a></p><?php endif; ?>
        <form method="post" action="options.php">
            <?php settings_fields('mbs_arkib'); ?>
            <table class="form-table">
                <tr><th>Arkib Video baharu</th><td><label><input type="checkbox" name="mbs_arkib_live" value="1" <?php checked(get_option('mbs_arkib_live')); ?>> Paparkan halaman baharu di /arkib-video/ dan halaman setiap video</label></td></tr>
            </table>
            <p>Nyahtanda untuk kembali kepada halaman asal (Breakdance). Kandungan asal tidak dipadam.</p>
            <?php submit_button(); ?>
        </form>
    </div>
    <?php
}
