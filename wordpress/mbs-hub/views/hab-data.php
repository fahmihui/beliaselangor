<?php
if (!defined('ABSPATH')) {
    exit;
}

/*
 * Hab Digitalisasi MBS: pautan terkini aliran kerja digitalisasi MBS (ikut "Aliran Kerja Digitalisasi MBS" v12).
 * Kemas kini senarai ini apabila ciri baharu dilancarkan.
 *
 * Tahap akses (dari akaun Portal Ahli, melalui log masuk ahli.beliaselangor.com/sso):
 *   awam      = semua orang (tidak log masuk)
 *   ahli      = ahli yang log masuk
 *   pimpinan  = ahli berjawatan dalam MBS negeri atau MBS Daerah (sama seperti program "Pimpinan Sahaja")
 *   pentadbir = Mediator MBS Daerah dan Pentadbir Negeri
 *   admin     = Admin (Urus Setia MBS)
 *
 * Kad: [nombor/ikon, tajuk, sub-tajuk, keterangan, pautan[], tahap kad, sulit]
 * Pautan: [label, url, tahap]. Pautan di atas tahap pengguna tidak dihantar ke pelayar langsung.
 * sulit = true: kad tidak dipaparkan langsung (bukan sekadar berkunci) kepada pengguna di bawah tahap kad.
 */
define('MBS_HAB_UPDATED', '21 Disember 2026');

function mbs_hab_tiers()
{
    return array('awam' => 0, 'ahli' => 1, 'pimpinan' => 2, 'pentadbir' => 3, 'admin' => 4);
}

function mbs_hab_tier_label($tier)
{
    $labels = array('awam' => 'Umum', 'ahli' => 'Ahli', 'pimpinan' => 'Pimpinan MBS', 'pentadbir' => 'Mediator / Pentadbir', 'admin' => 'Admin');
    return isset($labels[$tier]) ? $labels[$tier] : 'Umum';
}

/** Fail dalaman (disimpan di luar akses awam, dihantar oleh plugin selepas semakan tahap). [nama fail, jenis, tahap] */
function mbs_hab_files()
{
    return array(
        'aliran-kerja' => array('aliran-kerja-digitalisasi-mbs-v12.png', 'image/png', 'admin'),
        'ciri-platform' => array('ciri-ciri-platform-digital-mbs.pdf', 'application/pdf', 'admin'),
    );
}

function mbs_hab_sections()
{
    $ahli = 'https://ahli.beliaselangor.com';
    $lap = 'https://laporan.beliaselangor.com';
    $mes = 'https://mesyuarat.beliaselangor.com';
    $fail = function ($key) {
        return add_query_arg('fail', $key, mbs_hab_url());
    };

    return array(
        array(
            'id' => 'aliran',
            'title' => 'Aliran kerja ahli',
            'lead' => 'Enam langkah perjalanan belia dalam platform digital MBS, dari laman utama hingga papan pendahulu.',
            'steps' => true,
            'cards' => array(
                array('1', 'beliaselangor.com', 'Laman Utama', 'Berita, liputan media, MBS Daerah dan Badan Gabungan.', array(
                    array('Laman Utama', home_url('/'), 'awam'),
                    array('Berita MBS', home_url('/category/berita/'), 'awam'),
                    array('Badan Gabungan', home_url('/badan-gabungan/'), 'awam'),
                ), 'awam', false),
                array('2', 'Aplikasi Ahli', 'Daftar / log masuk', 'Belia mendaftar atau log masuk di ahli.beliaselangor.com.', array(
                    array('Daftar akaun', $ahli . '/daftar-akaun', 'awam'),
                    array('Log masuk', $ahli . '/log-masuk', 'awam'),
                ), 'awam', false),
                array('3', 'Program', 'Lihat & sertai', 'Program umum, pimpinan atau jemputan; daftar dalam satu klik.', array(
                    array('Senarai program', $ahli . '/program', 'awam'),
                ), 'awam', false),
                array('4', 'Daftar Masuk QR', 'Di lokasi program', 'Imbas kod QR di skrin lokasi untuk sahkan kehadiran. Program yang anda daftar ada di Akaun.', array(
                    array('Program saya', $ahli . '/akaun', 'ahli'),
                ), 'ahli', false),
                array('5', 'Mata Belia', 'Kumpul mata', 'Mata dari kehadiran, idea di Forum Belia dan memperkenalkan ahli baharu.', array(
                    array('Baki & sejarah mata', $ahli . '/akaun', 'ahli'),
                    array('Inisiatif', $ahli . '/inisiatif', 'ahli'),
                ), 'ahli', false),
                array('6', 'Papan Pendahulu', '20 teratas', 'Kedudukan 20 ahli dan badan gabungan teratas.', array(
                    array('Papan pendahulu', $ahli . '/papan-pendahulu', 'ahli'),
                ), 'ahli', false),
            ),
        ),
        array(
            'id' => 'sokongan',
            'title' => 'Ciri sokongan',
            'lead' => 'Profil, forum dan panel pentadbiran yang menyokong langkah di atas.',
            'steps' => false,
            'cards' => array(
                array('profil', 'Profil Keahlian', 'Menyokong langkah 2', 'No. IC, daerah, badan gabungan, jantina, pendidikan, minat, jawatan dan avatar.', array(
                    array('Profil saya', $ahli . '/profil', 'ahli'),
                    array('Tukar kata laluan', $ahli . '/akaun/kata-laluan', 'ahli'),
                ), 'ahli', false),
                array('forum', 'Forum Belia', 'Menyokong langkah 5', 'Kongsi idea; idea terbaik menjadi inisiatif dan program.', array(
                    array('Forum Belia', $ahli . '/forum', 'awam'),
                    array('Hantar topik baharu', $ahli . '/forum/baru', 'ahli'),
                ), 'awam', false),
                array('admin', 'Panel Admin MBS', 'Menyokong langkah 3 & 4', 'Cipta program, papar QR lokasi, tanda hadir dan walk-in, eksport peserta.', array(
                    array('Urus program', $ahli . '/admin', 'pentadbir'),
                    array('Program baharu', $ahli . '/admin/program/baru', 'pentadbir'),
                    array('Senarai ahli', $ahli . '/admin/ahli', 'admin'),
                    array('Mediator daerah', $ahli . '/admin/mediator', 'admin'),
                    array('Moderasi forum', $ahli . '/admin/moderasi', 'admin'),
                    array('Inisiatif', $ahli . '/admin/inisiatif', 'admin'),
                    array('Pengenal ahli baharu', $ahli . '/admin/perkenalan', 'admin'),
                ), 'pentadbir', false),
            ),
        ),
        array(
            'id' => 'portal',
            'title' => 'Portal MBS',
            'lead' => 'Portal khusus yang menggunakan akaun Portal Ahli yang sama.',
            'steps' => false,
            'cards' => array(
                array('laporan', 'Portal Laporan PAT', 'laporan.beliaselangor.com', 'Flipbook laporan PAT, papan pemuka program, Imbas Semula dan galeri.', array(
                    array('Laman portal', $lap . '/', 'awam'),
                    array('Papan pemuka', $lap . '/dashboard', 'awam'),
                    array('Imbas Semula', $lap . '/imbas', 'awam'),
                    array('Galeri', $lap . '/galeri', 'awam'),
                    array('Dokumen PAT', $lap . '/dokumen', 'ahli'),
                    array('Admin laporan', $lap . '/admin', 'admin'),
                ), 'awam', false),
                array('mesyuarat', 'eMesyuarat', 'mesyuarat.beliaselangor.com', 'Kehadiran QR, korum, minit dan tindakan biro. Anda hanya nampak mesyuarat yang anda dijemput.', array(
                    array('Mesyuarat saya', $mes . '/', 'ahli'),
                    array('Tindakan', $mes . '/tindakan', 'ahli'),
                    array('Minit', $mes . '/minit', 'ahli'),
                    array('Pengguna eMesyuarat', $mes . '/admin/pengguna', 'admin'),
                ), 'ahli', false),
                array('pemilihan', 'Portal Pemilihan MBS', 'SULIT · Sesi 2027-2028', 'Taklimat, borang pencalonan, calon dan kempen. Untuk kegunaan dalaman sahaja.', array(
                    array('Portal Pemilihan', 'https://pemilihan.beliaselangor.com/', 'admin'),
                    array('Panel JK Pemilihan', 'https://pemilihan.beliaselangor.com/admin', 'admin'),
                ), 'admin', true),
            ),
        ),
        array(
            'id' => 'dokumen',
            'title' => 'Dokumen Pelan Transformasi Digital MBS',
            'lead' => 'Rajah aliran kerja, slaid ciri-ciri dan dokumentasi platform (edisi terkini).',
            'steps' => false,
            'cards' => array(
                array('rajah', 'Aliran Kerja Digitalisasi MBS', 'Rajah v12', 'Gambaran satu halaman keseluruhan platform digital MBS.', array(
                    array('Buka rajah (PNG)', $fail('aliran-kerja'), 'admin'),
                ), 'admin', false),
                array('slaid', 'Ciri-ciri Platform Digital MBS', 'Slaid pembentangan (PDF)', 'Slaid ciri-ciri platform untuk taklimat dan pembentangan.', array(
                    array('Buka slaid (PDF)', $fail('ciri-platform'), 'admin'),
                ), 'admin', false),
                array('doku', 'Dokumentasi Ciri-ciri', 'Google Docs, boleh disunting', 'Penerangan penuh setiap ciri Fasa 1, dalam Bahasa Melayu dan Bahasa Inggeris.', array(
                    array('Bahasa Melayu', 'https://docs.google.com/document/d/1ORBVUnnrXsKJwPhO4GQ9Ky-wOdacBabdDvgSylGs-t4/edit', 'admin'),
                    array('English', 'https://docs.google.com/document/d/1mfmBdKqpWL6ys24VIl-DkpQ2wk1KxuMMNOXpEJJMEDg/edit', 'admin'),
                ), 'admin', false),
            ),
        ),
    );
}
