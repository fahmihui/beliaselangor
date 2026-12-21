<?php
/**
 * Hab Digitalisasi MBS (/hab-digitalisasi-mbs/): one page of links to every part of the MBS digital platform,
 * shown according to the visitor's access in the Portal Ahli.
 *
 * Sign-in: the page sends the visitor to ahli.beliaselangor.com/sso, which returns here with a short one-use
 * ticket. WordPress does not hold the SSO secret; it posts the ticket back to ahli /sso/semak (server to server)
 * and gets the member's name and tier. The tier is then kept for 8 hours in a cookie signed with the WordPress
 * salts. Links above the visitor's tier are never sent to the browser, and internal files are served by PHP
 * only after the same check.
 */
if (!defined('ABSPATH')) {
    exit;
}

define('MBS_HAB_PATH', '/hab-digitalisasi-mbs/');
define('MBS_HAB_AHLI', 'https://ahli.beliaselangor.com');
define('MBS_HAB_COOKIE', 'mbs_hab');
define('MBS_HAB_HOURS', 8);
/* Internal files live here, outside public reach (.htaccess denies direct access). */
define('MBS_HAB_FILE_DIR', WP_CONTENT_DIR . '/uploads/mbs-hab-dalaman/');

require_once MBS_HUB_DIR . 'views/hab-data.php';

function mbs_hab_is_request()
{
    $path = (string) wp_parse_url(isset($_SERVER['REQUEST_URI']) ? wp_unslash($_SERVER['REQUEST_URI']) : '', PHP_URL_PATH);
    return untrailingslashit($path) === untrailingslashit(MBS_HAB_PATH);
}

/** Page URL; keeps the preview key while previewing. */
function mbs_hab_url()
{
    if (!empty($GLOBALS['mbs_hub_is_preview'])) {
        return add_query_arg(array('mbs_preview' => MBS_HUB_PREVIEW_KEY, 'view' => 'hab-digitalisasi'), home_url('/'));
    }
    return home_url(MBS_HAB_PATH);
}

function mbs_hab_sign($body)
{
    return hash_hmac('sha256', $body, wp_salt('auth') . '|mbs-hab');
}

/** The signed-in visitor: array('name' => .., 'tier' => ..), or null. */
function mbs_hab_user()
{
    if (array_key_exists('mbs_hab_user', $GLOBALS)) {
        return $GLOBALS['mbs_hab_user'];
    }
    $GLOBALS['mbs_hab_user'] = null;
    $raw = isset($_COOKIE[MBS_HAB_COOKIE]) ? (string) wp_unslash($_COOKIE[MBS_HAB_COOKIE]) : '';
    $parts = explode('.', $raw);
    if (count($parts) === 2 && hash_equals(mbs_hab_sign($parts[0]), $parts[1])) {
        $data = json_decode(base64_decode(strtr($parts[0], '-_', '+/')), true);
        $tiers = mbs_hab_tiers();
        if (is_array($data) && isset($data['e'], $data['t'], $data['n']) && $data['e'] > time() && isset($tiers[$data['t']])) {
            $GLOBALS['mbs_hab_user'] = array('name' => (string) $data['n'], 'tier' => $data['t']);
        }
    }
    return $GLOBALS['mbs_hab_user'];
}

function mbs_hab_tier()
{
    $u = mbs_hab_user();
    return $u ? $u['tier'] : 'awam';
}

/** May the current visitor open something that needs $need? */
function mbs_hab_can($need)
{
    $t = mbs_hab_tiers();
    return $t[mbs_hab_tier()] >= (isset($t[$need]) ? $t[$need] : 99);
}

function mbs_hab_set_cookie($name, $tier)
{
    $exp = time() + MBS_HAB_HOURS * HOUR_IN_SECONDS;
    $body = rtrim(strtr(base64_encode(wp_json_encode(array('n' => $name, 't' => $tier, 'e' => $exp))), '+/', '-_'), '=');
    setcookie(MBS_HAB_COOKIE, $body . '.' . mbs_hab_sign($body), array(
        'expires' => $exp, 'path' => '/', 'secure' => is_ssl(), 'httponly' => true, 'samesite' => 'Lax',
    ));
}

function mbs_hab_clear_cookie()
{
    setcookie(MBS_HAB_COOKIE, '', array('expires' => time() - 3600, 'path' => '/', 'secure' => is_ssl(), 'httponly' => true, 'samesite' => 'Lax'));
}

/** Never let a page cache keep one visitor's version of this page. */
function mbs_hab_no_cache()
{
    nocache_headers();
    header('Cache-Control: no-store, private');
    header('X-LiteSpeed-Cache-Control: no-cache');
    if (!defined('DONOTCACHEPAGE')) {
        define('DONOTCACHEPAGE', true);
    }
}

/** Sign-in, sign-out and internal files. Exits when it answers the request itself. */
function mbs_hab_handle_request()
{
    mbs_hab_no_cache();
    $page = mbs_hab_url();

    if (isset($_GET['masuk'])) {
        $back = add_query_arg('sso', '1', $page);
        wp_redirect(MBS_HAB_AHLI . '/sso?return=' . rawurlencode($back));
        exit;
    }

    if (isset($_GET['ticket'])) {
        $res = wp_remote_post(MBS_HAB_AHLI . '/sso/semak', array(
            'timeout' => 10,
            'body' => array('ticket' => substr((string) wp_unslash($_GET['ticket']), 0, 4096)),
        ));
        $data = is_wp_error($res) ? null : json_decode(wp_remote_retrieve_body($res), true);
        $tiers = mbs_hab_tiers();
        if (is_array($data) && !empty($data['ok']) && isset($data['tier'], $tiers[$data['tier']]) && $data['tier'] !== 'awam') {
            mbs_hab_set_cookie(sanitize_text_field((string) $data['name']), $data['tier']);
            wp_redirect($page);
        } else {
            wp_redirect(add_query_arg('ralat', '1', $page));
        }
        exit;
    }

    if (isset($_GET['keluar'])) {
        mbs_hab_clear_cookie();
        wp_redirect($page);
        exit;
    }

    if (isset($_GET['fail'])) {
        $files = mbs_hab_files();
        $key = sanitize_key(wp_unslash($_GET['fail']));
        if (!isset($files[$key])) {
            status_header(404);
            exit('Fail tidak dijumpai.');
        }
        list($name, $type, $need) = $files[$key];
        if (!mbs_hab_can($need)) {
            wp_redirect(mbs_hab_user() ? add_query_arg('terhad', '1', $page) : add_query_arg('masuk', '1', $page));
            exit;
        }
        $path = MBS_HAB_FILE_DIR . $name;
        if (!is_readable($path)) {
            status_header(404);
            exit('Fail belum dimuat naik.');
        }
        header('Content-Type: ' . $type);
        header('Content-Length: ' . filesize($path));
        header('Content-Disposition: inline; filename="' . $name . '"');
        header('X-Content-Type-Options: nosniff');
        readfile($path);
        exit;
    }
}

/** Keep the internal file folder closed to direct web access. */
function mbs_hab_protect_dir()
{
    if (!is_dir(MBS_HAB_FILE_DIR)) {
        wp_mkdir_p(MBS_HAB_FILE_DIR);
    }
    if (!file_exists(MBS_HAB_FILE_DIR . '.htaccess')) {
        file_put_contents(MBS_HAB_FILE_DIR . '.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    }
    if (!file_exists(MBS_HAB_FILE_DIR . 'index.php')) {
        file_put_contents(MBS_HAB_FILE_DIR . 'index.php', "<?php\n// Silence.\n");
    }
}
add_action('admin_init', 'mbs_hab_protect_dir');
