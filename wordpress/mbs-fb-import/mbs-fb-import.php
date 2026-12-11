<?php
/**
 * Plugin Name: MBS FB Import (sementara)
 * Description: Import sekali sahaja hantaran Facebook MBS ke Berita. Nyahaktif dan padam selepas selesai.
 * Version: 1.1.0
 */

if (!defined('ABSPATH')) {
    exit;
}

define('MBS_FBI_KEY', 'CHANGE-ME-ON-SERVER');
define('MBS_FBI_SOURCE', 'https://raw.githubusercontent.com/fahmihui/beliaselangor/claude/project-thread-08ykh4/wp-import/fb-posts.json');

add_action('rest_api_init', function () {
    register_rest_route('mbs-fbi/v1', '/run', array(
        'methods' => 'POST',
        'permission_callback' => function () {
            return current_user_can('manage_options');
        },
        'callback' => 'mbs_fbi_run',
    ));
});

/** Temporary key-protected trigger: /?mbs_fbi=KEY&do=run|publish|report|attach&offset=N&limit=N */
add_action('init', function () {
    if (!isset($_GET['mbs_fbi']) || !hash_equals(MBS_FBI_KEY, (string) $_GET['mbs_fbi'])) {
        return;
    }
    if (!defined('DONOTCACHEPAGE')) {
        define('DONOTCACHEPAGE', true);
    }
    do_action('litespeed_control_set_nocache', 'mbs-fbi');
    nocache_headers();
    header('X-LiteSpeed-Cache-Control: no-cache');
    @set_time_limit(300);
    $do = isset($_GET['do']) ? sanitize_key($_GET['do']) : 'report';
    $req = new WP_REST_Request('GET');
    foreach (array('offset', 'limit', 'status', 'dry') as $k) {
        if (isset($_GET[$k])) {
            $req->set_param($k, sanitize_text_field(wp_unslash($_GET[$k])));
        }
    }
    if ($do === 'run') {
        $out = mbs_fbi_run($req);
    } elseif ($do === 'publish') {
        $out = mbs_fbi_publish();
    } elseif ($do === 'fixdates') {
        $out = mbs_fbi_fixdates();
    } elseif ($do === 'attach') {
        $out = mbs_fbi_attach($req);
    } else {
        $out = mbs_fbi_report();
    }
    if (is_wp_error($out)) {
        $out = array('error' => $out->get_error_message());
    }
    wp_send_json($out);
}, 1);

function mbs_fbi_imported($status = 'any')
{
    return get_posts(array('post_type' => 'post', 'post_status' => $status, 'meta_key' => '_mbs_fb_id', 'posts_per_page' => -1, 'orderby' => 'date', 'order' => 'ASC'));
}

function mbs_fbi_report()
{
    $rows = array();
    $counts = array('publish' => 0, 'draft' => 0, 'with_img' => 0);
    foreach (mbs_fbi_imported() as $p) {
        $counts[$p->post_status] = isset($counts[$p->post_status]) ? $counts[$p->post_status] + 1 : 1;
        $th = get_the_post_thumbnail_url($p, 'medium');
        if ($th) {
            $counts['with_img']++;
        }
        $rows[] = array($p->ID, $p->post_status, $p->post_date, mb_substr($p->post_title, 0, 70), $th ? 1 : 0);
    }
    return array('counts' => $counts, 'total' => count($rows), 'first' => array_slice($rows, 0, 3), 'last' => array_slice($rows, -3));
}

/** Restore each imported post's original Facebook date (wp_update_post resets draft dates). */
function mbs_fbi_fixdates()
{
    $items = mbs_fbi_items();
    if (is_wp_error($items)) {
        return $items;
    }
    $n = 0;
    foreach ($items as $it) {
        $pid = mbs_fbi_existing(preg_replace('/\D/', '', $it['fb_id']));
        if (!$pid) {
            continue;
        }
        $d = str_replace('T', ' ', $it['date']);
        wp_update_post(array('ID' => $pid, 'post_date' => $d, 'post_date_gmt' => get_gmt_from_date($d), 'edit_date' => true));
        $n++;
    }
    return array('fixed' => $n);
}

function mbs_fbi_publish()
{
    $n = 0;
    foreach (mbs_fbi_imported('draft') as $p) {
        if (!empty($_GET['img_only']) && !has_post_thumbnail($p)) {
            continue;
        }
        wp_update_post(array('ID' => $p->ID, 'post_status' => 'publish', 'post_date' => $p->post_date, 'post_date_gmt' => get_gmt_from_date($p->post_date), 'edit_date' => true));
        $n++;
    }
    return array('published' => $n);
}

/** Add images to imported posts that have none yet, from the img field in the source JSON. */
function mbs_fbi_attach(WP_REST_Request $req)
{
    require_once ABSPATH . 'wp-admin/includes/media.php';
    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/image.php';
    $items = mbs_fbi_items();
    if (is_wp_error($items)) {
        return $items;
    }
    $limit = min(10, max(1, (int) $req->get_param('limit')));
    $done = array();
    foreach ($items as $it) {
        if (count($done) >= $limit) {
            break;
        }
        if (empty($it['img'])) {
            continue;
        }
        $pid = mbs_fbi_existing(preg_replace('/\D/', '', $it['fb_id']));
        if (!$pid || has_post_thumbnail($pid) || get_post_meta($pid, '_mbs_fb_img_err', true)) {
            continue;
        }
        $att = media_sideload_image($it['img'], $pid, wp_strip_all_tags($it['title']), 'id');
        if (is_wp_error($att)) {
            $done[] = array($pid, 'err');
            update_post_meta($pid, '_mbs_fb_img_err', 1);
            continue;
        }
        set_post_thumbnail($pid, $att);
        $src = wp_get_attachment_image_url($att, 'large');
        $fig = '<figure class="wp-block-image size-large"><img src="' . esc_url($src) . '" alt="' . esc_attr(wp_strip_all_tags($it['title'])) . '"/></figure>';
        wp_update_post(array('ID' => $pid, 'post_content' => $fig . "\n" . get_post_field('post_content', $pid)));
        $done[] = array($pid, 'ok');
    }
    return array('attached' => $done);
}

function mbs_fbi_items()
{
    $items = get_transient('mbs_fbi_items2');
    if (is_array($items)) {
        return $items;
    }
    $res = wp_remote_get(MBS_FBI_SOURCE, array('timeout' => 30));
    if (is_wp_error($res) || wp_remote_retrieve_response_code($res) !== 200) {
        return new WP_Error('mbs_fbi_source', 'Cannot fetch source JSON');
    }
    $items = json_decode(wp_remote_retrieve_body($res), true);
    set_transient('mbs_fbi_items2', $items, HOUR_IN_SECONDS);
    return $items;
}

function mbs_fbi_author()
{
    $u = get_users(array('role' => 'administrator', 'number' => 1, 'orderby' => 'ID', 'fields' => 'ID'));
    return $u ? (int) $u[0] : 1;
}

function mbs_fbi_existing($fb_id)
{
    $q = get_posts(array('post_type' => 'post', 'post_status' => 'any', 'meta_key' => '_mbs_fb_id', 'meta_value' => $fb_id, 'fields' => 'ids', 'posts_per_page' => 1));
    return $q ? (int) $q[0] : 0;
}

/** Main image of a public Facebook post, from its Open Graph tags. */
function mbs_fbi_og_image($url)
{
    $res = wp_remote_get($url, array(
        'timeout' => 20,
        'redirection' => 5,
        'user-agent' => 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    ));
    if (is_wp_error($res)) {
        return '';
    }
    $body = wp_remote_retrieve_body($res);
    if (preg_match('/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i', $body, $m) || preg_match('/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i', $body, $m)) {
        return html_entity_decode($m[1], ENT_QUOTES);
    }
    return '';
}

function mbs_fbi_run(WP_REST_Request $req)
{
    require_once ABSPATH . 'wp-admin/includes/media.php';
    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/image.php';

    $items = mbs_fbi_items();
    if (is_wp_error($items)) {
        return $items;
    }
    $offset = max(0, (int) $req->get_param('offset'));
    $limit = min(10, max(1, (int) $req->get_param('limit')));
    $status = $req->get_param('status') === 'publish' ? 'publish' : 'draft';
    $dry = (bool) $req->get_param('dry');
    $log = array();

    foreach (array_slice($items, $offset, $limit) as $it) {
        $fb_id = preg_replace('/\D/', '', $it['fb_id']);
        $found = mbs_fbi_existing($fb_id);
        if ($found) {
            $log[] = array('fb' => $fb_id, 'post' => $found, 'skip' => 'exists');
            continue;
        }
        $img = isset($it['img']) ? $it['img'] : '';
        if ($dry) {
            $log[] = array('fb' => $fb_id, 'title' => $it['title'], 'img' => $img);
            continue;
        }
        $cat_ids = array();
        foreach ((array) $it['cats'] as $slug) {
            $term = get_category_by_slug($slug);
            if ($term) {
                $cat_ids[] = $term->term_id;
            }
        }
        $source = '<p><em>Sumber: <a href="' . esc_url($it['url']) . '" rel="noopener">Facebook Majlis Belia Selangor</a></em></p>';
        $post_id = wp_insert_post(array(
            'post_type' => 'post',
            'post_status' => 'draft',
            'post_author' => mbs_fbi_author(),
            'post_title' => wp_strip_all_tags($it['title']),
            'post_content' => wp_kses_post($it['content']) . "\n" . $source,
            'post_date' => str_replace('T', ' ', $it['date']),
            'post_category' => $cat_ids,
            'meta_input' => array('_mbs_fb_id' => $fb_id, '_mbs_fb_url' => esc_url_raw($it['url'])),
        ), true);
        if (is_wp_error($post_id)) {
            $log[] = array('fb' => $fb_id, 'error' => $post_id->get_error_message());
            continue;
        }
        $att = 0;
        if ($img) {
            $att = media_sideload_image($img, $post_id, wp_strip_all_tags($it['title']), 'id');
            if (!is_wp_error($att)) {
                set_post_thumbnail($post_id, $att);
                $src = wp_get_attachment_image_url($att, 'large');
                $fig = '<figure class="wp-block-image size-large"><img src="' . esc_url($src) . '" alt="' . esc_attr(wp_strip_all_tags($it['title'])) . '"/></figure>';
                wp_update_post(array('ID' => $post_id, 'post_content' => $fig . "\n" . get_post_field('post_content', $post_id)));
            } else {
                $att = 0;
            }
        }
        if ($status === 'publish') {
            wp_update_post(array('ID' => $post_id, 'post_status' => 'publish', 'post_date' => str_replace('T', ' ', $it['date']), 'edit_date' => true));
        }
        $log[] = array('fb' => $fb_id, 'post' => $post_id, 'img' => $att ? 1 : 0);
    }
    return array('total' => count($items), 'offset' => $offset, 'next' => $offset + $limit, 'log' => $log);
}
