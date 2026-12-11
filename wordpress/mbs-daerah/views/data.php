<?php
if (!defined('ABSPATH')) {
    exit;
}

/*
 * Sumber utama: Penyata Tahunan Majlis Belia Negeri Selangor 2024 (laporan setiap MBS Daerah,
 * senarai Wakil Tetap MBS Daerah dan kalendar Mesyuarat Agung Tahunan 2024).
 * Pautan media sosial: linktr.ee/beliaselangor (diperiksa 11 Dis 2026).
 * Medan kosong ('') = belum ada maklumat bersumber; halaman memaparkan "akan dikemas kini".
 */
function mbs_daerah_list()
{
    return array(
        array(
            'slug' => 'gombak',
            'name' => 'Gombak',
            'code' => 'GMK',
            'est' => '14 April 2009',
            'reg' => 'PPBM 024-2536/09',
            'chair' => 'Sdr. Muhamad Farid bin Kamaruddin',
            'wakil' => 'Sdr. Muhamad Farid bin Kamaruddin',
            'agm' => '6 September 2024',
            'address' => '',
            'email' => 'mbdaerahgombak@gmail.com',
            'links' => array(
                'https://www.instagram.com/mbd_gombak',
                'https://www.facebook.com/p/Majlis-Belia-Selangor-Daerah-Gombak-100064604984940/',
            ),
            'highlight' => 'Kejohanan Bowling Perpaduan MBD Gombak (27 Disember 2024, 150 peserta).',
            'members' => array(
                'MAYC Selayang', 'Gerakan Belia 4B Gombak', 'Gerakan Belia 4B Selayang', 'Majlis Pengakap Gombak',
                'Persatuan Pemuda Malaysia (YMM) Gombak', 'PEPIAS Daerah Gombak', 'Majlis Kelab Bell Belia Tamil (MKBBT)',
                'St. John Ambulans Gombak', 'Angkatan Belia Islam (ABIM) Gombak', 'Majlis Belia Hindu Batu Caves',
                'GPMS Gombak', 'GPMS Selayang',
            ),
        ),
        array(
            'slug' => 'hulu-langat',
            'name' => 'Hulu Langat',
            'code' => 'HLT',
            'est' => '22 April 2009',
            'reg' => 'PPBM 0024-2955/09',
            'chair' => 'Sdr. Muhamad Tassim bin Zainal',
            'wakil' => 'Sdr. Mohammad Syafiq Ridzwan bin Jamaluddin',
            'agm' => '16 November 2025 (RHR Hotel, Kajang)',
            'address' => '',
            'email' => 'mbsdhululangat@gmail.com',
            'links' => array('https://www.instagram.com/mbd_hululangat/'),
            'highlight' => 'Program Semarak Hari Belia Negara Peringkat Daerah Hulu Langat (15 Mei 2024, SMK Abdul Jalil) dan Majlis Perundingan Belia Negara Peringkat Daerah (24 Julai 2024).',
            'members' => array(
                'Persekutuan Pengakap (M) Hulu Langat', 'Persekutuan Pengakap (M) Kajang', 'Persatuan Pandu Puteri Daerah Hulu Langat',
                'Pergerakan Puteri Islam (M) Daerah Hulu Langat', 'St. John Ambulance (M) Daerah Hulu Langat',
                'Gerakan Belia 4B Kawasan Hulu Langat', 'Gerakan Belia 4B Kawasan Bangi', 'Gerakan Belia 4B Kawasan Ampang',
                'ABIM Bangi', 'ABIM Ampang', 'GPMS Bangi', 'GPMS Hulu Langat', 'GPMS Ampang', 'GPMS Pandan',
                'MIYC Serdang', 'MIYC Kajang', 'MIYC Bangi', 'PEPIAS Ampang', 'PEPIAS Bangi',
                'Pertubuhan Belia Sg Makau Hulu Langat', 'Kelab Belia Harapan Islam Bandar Baru Bangi (HABIB)',
                'Persatuan Belia Masjid Selangor', 'Persatuan Belia Bandar Ampang Jaya', 'Anak Jati Sg Semungkis (AJASS)',
                'Kelab Belia Ampang Tasik (KBAT)', 'Persatuan Belia Bakti Hulu Langat', 'Kelab Belia Batu 26 PKNS Beranang',
                'JCI Bandar Kajang', 'JCI Mines',
            ),
        ),
        array(
            'slug' => 'hulu-selangor',
            'name' => 'Hulu Selangor',
            'code' => 'HSL',
            'est' => '',
            'reg' => '',
            'chair' => 'Sdr. Mohamad Firdaus bin Shir Mohd',
            'wakil' => 'Sdr. Mohamad Firdaus bin Shir Mohd',
            'agm' => '21 September 2024',
            'address' => '',
            'email' => '',
            'links' => array('https://www.facebook.com/mbsdhs/'),
            'highlight' => 'Pengerusi dipilih semula bagi penggal ketiga (sesi 2024–2027), dengan kira-kira 90% ahli jawatankuasa berumur bawah 25 tahun. Turut menerajui Persidangan Majlis Perundingan Belia Negara Peringkat Daerah Hulu Selangor 2024.',
            'members' => array(),
        ),
        array(
            'slug' => 'klang',
            'name' => 'Klang',
            'code' => 'KLG',
            'est' => '2 Julai 2009',
            'reg' => 'PPBM 0024-4021/09',
            'chair' => 'Sdri. Nor Zakiah binti Azmi',
            'wakil' => 'Puan Nor Zakiah binti Azmi',
            'agm' => '1 September 2024',
            'address' => 'Kompleks Rakan Muda Daerah Klang, Lot 43204, Jalan Klang Perdana, Sementa, 42100 Klang',
            'email' => 'sekretariatmbsklang@gmail.com',
            'links' => array('https://www.facebook.com/mbsdklang'),
            'highlight' => 'Konvensyen Semarak Hari Belia Negara Peringkat Daerah Klang (15 Mei 2024, Dewan Hamzah) dan Majlis Perundingan Belia Negara Peringkat Daerah (31 Julai 2024).',
            'members' => array(
                'GPMS Klang', 'MAYC Kawasan Klang', 'Gerakan Belia 4B Kawasan Kapar', 'Gerakan Belia 4B Kawasan Kota Raja',
                'Persatuan Pandu Puteri Daerah Klang', 'PPIM Daerah Klang', 'Persatuan Belia Xiang Lian Klang', 'GBBM Klang',
                'Persekutuan Pengakap Malaysia Daerah Klang', 'KBBT Klang', 'HYO Pelabuhan Klang', 'St. John Ambulans (M) Pantai Selangor',
                'ABIM Klang', 'JCI Bandar Klang', 'MIYC Kawasan Sentosa',
            ),
        ),
        array(
            'slug' => 'kuala-langat',
            'name' => 'Kuala Langat',
            'code' => 'KLT',
            'est' => '22 April 2009',
            'reg' => 'PPBM 0024-2960',
            'chair' => 'Sdr. Mohd Al-Hafizi bin Haji Abu Bakar',
            'wakil' => 'Sdr. Muhammad Muslim bin Hashim',
            'agm' => '13 September 2024',
            'address' => 'No. 1, Jalan Cemerlang 4, Pusat Perdagangan Banting, 42700 Banting',
            'email' => 'mbsdkualalangat220409@gmail.com',
            'links' => array('https://www.facebook.com/share/QfmoQ4fLZEsbZv29/'),
            'highlight' => 'Kejohanan Carrom Raya (22 April 2024, kira-kira 500 peserta).',
            'members' => array(
                'Gerakan Belia 4B Kawasan Kuala Langat', 'Kelab Bell Belia Tamil (KBBT) Kuala Langat', 'Hindu Youth Organisation (HYO) Kuala Langat',
                'Persatuan Pemuda Malaysia (YMM) Kuala Langat', 'Persekutuan Pengakap Malaysia Daerah Kuala Langat', 'Malaysian Indian Youth Council (MIYC)',
                'Angkatan Belia Islam Malaysia (ABIM)', 'St. John Ambulans Malaysia', 'PEPIAS Kuala Langat',
            ),
        ),
        array(
            'slug' => 'kuala-selangor',
            'name' => 'Kuala Selangor',
            'code' => 'KSL',
            'est' => '',
            'reg' => '',
            'chair' => 'Sdri. Irmadiana binti Sahalan',
            'wakil' => 'Sdr. Sahrol Haizan bin Mohamad Judi',
            'agm' => '29 September 2024',
            'address' => '',
            'email' => '',
            'links' => array('https://www.facebook.com/profile.php?id=100078982137200'),
            'highlight' => 'Kusel Mega Folk Fest x 5KM Bukit Melawati Night Walk (30 Ogos 2024) dan Majlis Perundingan Belia Negara Peringkat Daerah (23 Julai 2024).',
            'members' => array(),
        ),
        array(
            'slug' => 'petaling',
            'name' => 'Petaling',
            'code' => 'PTG',
            'est' => '',
            'reg' => 'PPBM 0024-3401/09',
            'chair' => 'Sdr. Jamaluddin bin Hj. Alias',
            'wakil' => 'Sdr. Jamaluddin bin Alias',
            'agm' => '10 Ogos 2024',
            'address' => '',
            'email' => '',
            'links' => array('https://www.instagram.com/mbd_petaling'),
            'highlight' => 'Pertandingan Futsal Belia Daerah Petaling 2024.',
            'members' => array(
                'Angkatan Belia Islam Malaysia (ABIM)', 'Gerakan Belia 4B', 'GPMS', 'Malaysian Hindu Youth Council (HYO)',
                'Junior Chamber International (JCI)', 'Kelab Bell Belia Tamil (KBBT)', 'Kelab Rakan Muda (KRM)', 'MAYC',
                'Angkatan Belia MFLS', 'Majlis Belia India Malaysia (MIYC)', 'PEPIAS', 'Persatuan Pemuda Malaysia (YMM)',
                'Gerakan Belia Bersatu Malaysia (GBBM)', 'Pergerakan Puteri Islam Malaysia (PPIM)', 'St. John Ambulance of Malaysia',
                'Perkumpulan Wanita (WI)', 'Majlis Belia Tahfiz Malaysia Negeri Selangor',
            ),
        ),
        array(
            'slug' => 'sabak-bernam',
            'name' => 'Sabak Bernam',
            'code' => 'SBN',
            'est' => '17 April 2009',
            'reg' => 'PPBM 0024-2895/09',
            'chair' => "Dato' Mohd Imran bin Tamrin",
            'wakil' => 'Puan Nur Fadilah Sofia binti Razak',
            'agm' => '27 September 2024',
            'address' => '45300 Sungai Besar, Selangor',
            'email' => 'majlisbeliadaerahsabakbernam@gmail.com',
            'links' => array('https://www.facebook.com/groups/mbdsb'),
            'highlight' => 'Belia OutReach Daerah Sabak Bernam (Disember 2024, 300 peserta) dan Konvoi Iftar Belia ke Lumut (April 2024, 100 peserta).',
            'members' => array(
                'Gerakan Belia 4B Sungai Besar', 'Gerakan Belia 4B Sabak Bernam', 'MAYC Sungai Besar', 'MAYC Sabak Bernam',
                'Kelab Bell Belia Tamil (KBBT)', 'Gerakan Belia Bersatu Malaysia (GBBM)', 'Pengakap Sabak Bernam',
                'Kelab Belia Komuniti Sungai Haji Dorani', 'Kelab Belia Ehsan Sungai Besar',
            ),
        ),
        array(
            'slug' => 'sepang',
            'name' => 'Sepang',
            'code' => 'SPG',
            'est' => '',
            'reg' => '',
            'chair' => 'Sdr. Muhamad Syukur bin Sabari',
            'wakil' => 'Sdr. Muhamad Syukur bin Sabari',
            'agm' => '28 September 2024',
            'address' => '',
            'email' => '',
            'links' => array('https://www.facebook.com/profile.php?id=100085740151323'),
            'highlight' => '',
            'members' => array(),
        ),
    );
}

function mbs_daerah_platform($url)
{
    $host = (string) wp_parse_url($url, PHP_URL_HOST);
    foreach (array('facebook' => 'Facebook', 'instagram' => 'Instagram', 'tiktok' => 'TikTok', 'linktr.ee' => 'Linktree') as $needle => $label) {
        if (strpos($host, $needle) !== false) {
            return $label;
        }
    }
    return 'Laman web';
}
