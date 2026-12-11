<?php
/**
 * Plugin Name: MBS Hub – MBS Daerah
 * Description: Halaman baharu /mbs-daerah/ (9 Majlis Belia Selangor Daerah) dalam reka bentuk MBS Hub. Perlu plugin MBS Hub aktif. Hidupkan atau matikan di Tetapan > MBS Daerah; halaman asal tidak diubah.
 * Version: 1.0.0
 * Author: Majlis Belia Negeri Selangor
 * Requires at least: 6.4
 * Requires PHP: 7.4
 */

if (!defined('ABSPATH')) {
    exit;
}

define('MBS_DAERAH_VER', '1.0.0');
define('MBS_DAERAH_DIR', plugin_dir_path(__FILE__));
define('MBS_DAERAH_URL', plugin_dir_url(__FILE__));

/** True when this request should get the new MBS Daerah page. */
function mbs_daerah_should_render()
{
    if (!defined('MBS_HUB_DIR') || !defined('MBS_HUB_PREVIEW_KEY')) {
        return false; // MBS Hub not active: leave WordPress alone.
    }
    $preview = isset($_GET['mbs_preview'], $_GET['view'])
        && hash_equals(MBS_HUB_PREVIEW_KEY, (string) wp_unslash($_GET['mbs_preview']))
        && sanitize_key(wp_unslash($_GET['view'])) === 'mbs-daerah';
    if ($preview) {
        return true;
    }
    return get_option('mbs_daerah_live') && is_page('mbs-daerah');
}

/* Runs before MBS Hub's own handler (priority 1) so the preview URL is ours. */
add_action('template_redirect', function () {
    if (!mbs_daerah_should_render()) {
        return;
    }
    $GLOBALS['mbs_hub_is_preview'] = isset($_GET['mbs_preview']);
    // MBS Hub's layout loads views/{$view}.php from its own folder; point it at ours.
    $view = '../../' . basename(MBS_DAERAH_DIR) . '/views/daerah';
    status_header(200);
    nocache_headers();
    ob_start();
    require MBS_HUB_DIR . 'views/layout.php';
    $html = ob_get_clean();
    $html = preg_replace('#<title>.*?</title>#s', '<title>MBS Daerah – Majlis Belia Negeri Selangor</title>', $html, 1);
    $html = preg_replace(
        '#<meta name="description" content="[^"]*">#',
        '<meta name="description" content="Sembilan Majlis Belia Selangor Daerah: Gombak, Hulu Langat, Hulu Selangor, Klang, Kuala Langat, Kuala Selangor, Petaling, Sabak Bernam dan Sepang. Pengerusi, hubungan dan badan gabungan setiap daerah.">',
        $html,
        1
    );
    echo $html; // phpcs:ignore WordPress.Security.EscapeOutput -- built from escaped templates.
    exit;
}, 0);

add_action('admin_menu', function () {
    add_options_page('MBS Daerah', 'MBS Daerah', 'manage_options', 'mbs-daerah', 'mbs_daerah_settings_page');
});

add_action('admin_init', function () {
    register_setting('mbs_daerah', 'mbs_daerah_live', array('type' => 'boolean', 'sanitize_callback' => 'rest_sanitize_boolean', 'default' => false));
});

function mbs_daerah_settings_page()
{
    $preview = defined('MBS_HUB_PREVIEW_KEY') ? add_query_arg(array('mbs_preview' => MBS_HUB_PREVIEW_KEY, 'view' => 'mbs-daerah'), home_url('/')) : '';
    ?>
    <div class="wrap">
        <h1>MBS Daerah</h1>
        <?php if (!defined('MBS_HUB_DIR')) : ?>
            <div class="notice notice-error"><p>Plugin MBS Hub perlu aktif.</p></div>
        <?php endif; ?>
        <?php if ($preview) : ?><p>Pratonton: <a href="<?php echo esc_url($preview); ?>" target="_blank">Halaman MBS Daerah baharu</a></p><?php endif; ?>
        <form method="post" action="options.php">
            <?php settings_fields('mbs_daerah'); ?>
            <table class="form-table">
                <tr><th>Halaman MBS Daerah baharu</th><td><label><input type="checkbox" name="mbs_daerah_live" value="1" <?php checked(get_option('mbs_daerah_live')); ?>> Paparkan halaman baharu di /mbs-daerah/</label></td></tr>
            </table>
            <p>Nyahtanda untuk kembali kepada halaman asal (Breakdance). Kandungan asal tidak dipadam.</p>
            <?php submit_button(); ?>
        </form>
    </div>
    <?php
}
