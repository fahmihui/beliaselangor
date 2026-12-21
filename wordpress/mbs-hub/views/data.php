<?php
if (!defined('ABSPATH')) {
    exit;
}

/* Pautan dari linktr.ee/beliaselangor (diperiksa 11 Dis 2026). Kategori ikut Penyata Tahunan 2024. */
function mbs_hub_menu()
{
    return array(
        array('Utama', home_url('/'), array()),
        array('Tentang Kami', home_url('/agenda-pergerakan/'), array_merge(array(
            array('Agenda Pergerakan', home_url('/agenda-pergerakan/')),
            array('Ahli Jawatankuasa Kerja', home_url('/ahli-jawatankuasa/')),
            array('Ahli Dewan Tertinggi', home_url('/ahli-dewan-tertinggi/')),
            array('Exco', home_url('/exco/')),
        ), get_option('mbs_hub_hab_live') || !empty($GLOBALS['mbs_hub_is_preview']) ? array(
            array('Hab Digitalisasi MBS', mbs_hab_url()),
        ) : array())),
        array('MBS Daerah', home_url('/mbs-daerah/'), array()),
        array('Badan Gabungan', mbs_hub_link('badan-gabungan'), array(
            array('Direktori & Pautan', mbs_hub_link('badan-gabungan')),
        )),
        array('Berita', home_url('/category/berita/'), array(
            array('Berita MBS', home_url('/category/berita/')),
            array('Akhbar', home_url('/category/akhbar/')),
            array('Kenyataan Media', home_url('/category/kenyataan-media/')),
        )),
        array('Arkib', home_url('/arkib-video/'), array()),
    );
}

function mbs_hub_quick_links()
{
    return array(
        array('Daftar Sukarelawan MBS', 'Sertai pasukan sukarelawan untuk program MBS.', 'https://forms.gle/gLRGSKyVFihfjpPf8'),
        array('e-Brochure MBS', 'Kenali MBS, struktur dan program dalam satu risalah.', 'https://www.canva.com/design/DAF__2CYov0/bC37M8Ezdt7fOhtgXpNq0Q/view'),
        array('Majlis Belia Malaysia', 'Badan induk belia peringkat kebangsaan.', 'https://belia.org.my/wp/badan-gabungan-mbm-2022/'),
    );
}

/* [nama, singkatan, kategori daerah|gabungan|bersekutu, url atau '' jika belum ada] */
function mbs_hub_orgs()
{
    return array(
        array('MBS Daerah Gombak', 'GMK', 'daerah', 'https://www.instagram.com/mbd_gombak'),
        array('MBS Daerah Hulu Langat', 'HLT', 'daerah', 'https://www.instagram.com/mbd_hululangat/'),
        array('MBS Daerah Hulu Selangor', 'HSL', 'daerah', 'https://www.facebook.com/mbsdhs/'),
        array('MBS Daerah Klang', 'KLG', 'daerah', 'https://www.facebook.com/mbsdklang'),
        array('MBS Daerah Kuala Langat', 'KLT', 'daerah', 'https://www.facebook.com/share/QfmoQ4fLZEsbZv29/'),
        array('MBS Daerah Kuala Selangor', 'KSL', 'daerah', 'https://www.facebook.com/profile.php?id=100078982137200'),
        array('MBS Daerah Petaling', 'PTG', 'daerah', 'https://www.instagram.com/mbd_petaling'),
        array('MBS Daerah Sabak Bernam', 'SBN', 'daerah', 'https://www.facebook.com/groups/mbdsb'),
        array('MBS Daerah Sepang', 'SPG', 'daerah', 'https://www.facebook.com/profile.php?id=100085740151323'),

        array('Angkatan Belia Islam Malaysia (ABIM) Selangor', 'ABIM', 'gabungan', 'https://linktr.ee/abimselangor'),
        array('Gerakan Belia 4B Negeri Selangor', '4B', 'gabungan', 'https://www.tiktok.com/@belia_4b_selangor'),
        array('Gerakan Belia Bersatu Malaysia (GBBM) Selangor', 'GBBM', 'gabungan', 'https://www.facebook.com/gbbmselangor'),
        array('Gabungan Pelajar Melayu Semenanjung (GPMS) Selangor', 'GPMS', 'gabungan', 'https://www.instagram.com/gpms.selangor'),
        array('Majlis Belia Hindu (HYO) Selangor', 'HYO', 'gabungan', 'https://www.facebook.com/profile.php?id=100084703862337'),
        array('Majlis Kelab Bell Belia Tamil (MKBBT)', 'MKBBT', 'gabungan', 'https://www.instagram.com/kbbtpj_official/'),
        array('MIYC Negeri Selangor', 'MIYC', 'gabungan', 'https://www.instagram.com/miycselangor'),
        array('MAYC Negeri Selangor', 'MAYC', 'gabungan', 'https://www.facebook.com/maycselangor'),
        array('Persatuan Pelajar Islam Selangor (PEPIAS)', 'PEPIAS', 'gabungan', 'https://linktr.ee/PEPIASOfficial'),
        array('Persatuan Pemuda Malaysia (YMM) Selangor', 'YMM', 'gabungan', 'https://www.facebook.com/YMM.Selangor'),
        array('Persatuan Belia Xiang Lian', 'XL', 'gabungan', 'https://www.facebook.com/zxqsel'),
        array('Persatuan Belia Buddhist', 'PBB', 'gabungan', 'https://www.facebook.com/YBAMKLSELSLC'),

        array('Pergerakan Puteri Islam Malaysia (PPIM) Selangor', 'PPIM', 'bersekutu', 'https://www.facebook.com/ppim.pnselangor'),
        array('Majlis Pengakap Negeri Selangor', 'PPM', 'bersekutu', 'https://www.instagram.com/ppmnegeriselangor'),
        array('St John Ambulans Malaysia Negeri Selangor', 'SJAM', 'bersekutu', 'https://www.facebook.com/sjamsde'),
        array('JCI Petaling Jaya', 'JCI', 'bersekutu', 'https://www.facebook.com/jcipetalingjaya'),
        array('Persatuan Pandu Puteri', 'PPP', 'bersekutu', 'https://www.facebook.com/panduputerimalaysia'),
        array('Briged Putera', 'BP', 'bersekutu', 'https://www.facebook.com/bbmalaysia'),
        array('Briged Puteri', 'BPi', 'bersekutu', 'https://www.facebook.com/gbmalaysia'),
        array('KPPMS', 'KPPMS', 'bersekutu', 'https://www.facebook.com/kppms'),
        array('Perkumpulan Wanita (WI)', 'WI', 'bersekutu', 'https://www.facebook.com/profile.php?id=100080038800751'),
    );
}

/*
 * Logo rasmi setiap pertubuhan (gambar profil terkini Facebook/Instagram/TikTok, disalin 14 Dis 2026
 * ke Media WordPress sebagai logo-bg-<singkatan>.jpg). MBS Daerah guna logo MBS.
 * Tiada logo = lencana singkatan (fallback).
 */
function mbs_hub_org_logo($org)
{
    if ($org[2] === 'daerah') {
        return content_url('uploads/2026/01/LOGO-MBNS.png');
    }
    $have = array('ABIM', '4B', 'GBBM', 'GPMS', 'HYO', 'MKBBT', 'MIYC', 'MAYC', 'PEPIAS', 'YMM', 'XL', 'PBB',
        'PPIM', 'PPM', 'SJAM', 'JCI', 'PPP', 'BP', 'BPi', 'KPPMS', 'WI');
    if (!in_array($org[1], $have, true)) {
        return '';
    }
    return content_url('uploads/2026/12/logo-bg-' . strtolower($org[1]) . '.jpg');
}

function mbs_hub_platform($url)
{
    $host = (string) wp_parse_url($url, PHP_URL_HOST);
    $map = array('facebook' => 'Facebook', 'instagram' => 'Instagram', 'tiktok' => 'TikTok', 'linktr.ee' => 'Linktree');
    foreach ($map as $needle => $label) {
        if (strpos($host, $needle) !== false) {
            return $label;
        }
    }
    return 'Laman web';
}
