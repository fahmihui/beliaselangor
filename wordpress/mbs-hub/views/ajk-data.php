<?php
if (!defined('ABSPATH')) {
    exit;
}

/* Ahli Jawatankuasa Kerja sesi 2024-2027, ikut Laporan Tahunan 2025 MBS (PAT ke-42), dikemas kini 14 Dis 2026.
   Sebelum ini dari Penyata Tahunan PAT ke-41 (Canva, ms 14-16).
   Foto: wp-content/uploads/mbs-ajk/<foto>.jpg, dipotong dari ms 14. */
function mbs_hub_ajk()
{
    return array(
        'penaung' => array('Penaung', 'Duli Yang Teramat Mulia Raja Muda Selangor', 'penaung'),
        'presiden' => array('Presiden', "Dato' Mohd Imran bin Tamrin", 'presiden'),
        'tertinggi' => array(
            array('Pengerusi Tetap', 'Sdra. Mohd Al-Hafizi bin Hj. Abu Bakar', 'pengerusi-tetap'),
            array('Timb. Pengerusi Tetap', 'Sdra. Abdul Basid bin Mohammad Khosim', 'timb-pengerusi-tetap'),
            array('Naib Presiden', 'Sdra. Gobi Kumaran', 'naib-presiden-1'),
            array('Naib Presiden', 'Sdra. Soo King Hee', 'naib-presiden-2'),
            array('Naib Presiden', 'Puan Normahanim binti Sardan', 'naib-presiden-3'),
            array('Setiausaha Agung', 'Ts. Ahmad Fahmi Adzha bin Mohd Nasarudin', 'setiausaha-agung'),
            array('Pen. Setiausaha Agung', 'Sdra. Mohd Akmal Nizam bin Mohd Hamdan', 'pen-setiausaha-agung'),
            array('Bendahari Agung', 'Sdra. Muhammad Firdaus bin Rahmat', 'bendahari-agung'),
            array('Pen. Bendahari Agung', 'Sdri. Joanne Soo Joo Wen', 'pen-bendahari-agung'),
            array('Ketua Penerangan', 'Puan Irmadiana binti Sahalan', 'ketua-penerangan'),
            array('Pen. Ketua Penerangan', 'Sdra. Muhamad Tassim bin Zainal', 'pen-ketua-penerangan'),
        ),
        'ahli_majlis' => array(
            'Sdra. Mohamad Syahir bin Mohd Yusof',
            'Sdra. Darwish Ashraf bin Abdul Samad',
            'Sdri. Vickneswari Periasamy',
            'Tc. Hanyzam bin Selamat',
            'Sdra. Muhammad Firdaus bin Mohd Nasir',
            'Sdri. Alyaa Amirah binti Mohd Zambri',
            'Sdra. Muhammad Syaril bin Showkat Ali',
            'Sdra. Sashitharan a/l Paramasivam',
            'Sdra. Muhammad Hafiz bin Saroni',
            'Sdra. Mohd Faiz bin Shuhaimi',
            'Sdra. Muhammad Zakir bin Abdul Razak',
            'Sdra. Tam Jen Pin',
        ),
        'ex_officio' => array(
            'Pengarah Belia, Jabatan Belia dan Sukan Negeri Selangor',
            'Wakil Pengarah Pelajaran Negeri Selangor',
            'Wakil Ketua Polis Negeri Selangor',
            'Wakil Pengarah Majlis Sukan Negeri Selangor',
        ),
        'juru_audit' => array(
            'Tc. Sivanesan Tamil Selvam',
            'Sdra. Muhammad Zarif Zahirin Baharin',
        ),
        'daerah' => array(
            array('Gombak', 'Sdra. Muhamad Farid bin Kamaruddin'),
            array('Hulu Langat', 'Sdra. Mohammad Syafiq Ridzwan bin Jamaluddin'),
            array('Hulu Selangor', 'Sdra. Mohamad Firdaus bin Shir Mohd'),
            array('Kuala Langat', 'Sdra. Muhammad Muslim bin Hashim'),
            array('Kuala Selangor', 'Sdra. Sahrol Haizan bin Mohamad Judi'),
            array('Klang', 'Puan Nor Zakiah binti Azmi'),
            array('Petaling', 'Sdra. Jamaluddin bin Alias'),
            array('Sabak Bernam', 'Puan Nur Fadilah Sofia binti Razak'),
            array('Sepang', 'Sdra. Muhamad Syukur bin Sabari'),
        ),
        'gabungan' => array(
            array('Persatuan Kelab-Kelab Belia Malaysia Negeri Selangor (MAYC)', 'Mohd. Radzi bin Razali'),
            array('Gerakan Belia 4B Negeri Selangor (4B)', 'Mohd Najib bin Abu Samah'),
            array('Gabungan Pelajar Melayu Semenanjung Negeri Selangor (GPMS)', 'Mohd Hayee Zailani'),
            array('Angkatan Belia Islam Malaysia Cawangan Negeri Selangor (ABIM)', 'Shamsul Ariff bin Ridzwan'),
            array('Persatuan Pelajar Islam Selangor Darul Ehsan (PEPIAS)', 'Haqime Shaharuddin'),
            array('Pertubuhan Gerakan Belia Bersatu Malaysia Negeri Selangor (GBBM)', 'Lim Jia Hooi'),
            array('Majlis Belia Hindu Negeri Selangor (HYO)', 'Novin Kumar a/l Ranganathan'),
            array('Pergerakan Pemuda Malaysia Negeri Selangor (YMM)', 'Ngam Lee Liang'),
            array('Majlis Belia Xiang Lian Selangor', 'Lee Vinky'),
            array('Persatuan Belia Buddhist', ''),
            array('Majlis Kelab Belia-Belia Tamil Malaysia Negeri Selangor (MKBBT)', 'Logarajan Vassu'),
            array('Majlis Belia India Malaysia Negeri Selangor (MIYC)', 'Ts. Sivabalan a/l Mugunthan'),
        ),
        'bersekutu' => array(
            array('St. John Ambulans Malaysia Negeri Selangor', 'Yew Chun Wee'),
            array('Pergerakan Puteri Islam Malaysia Perhubungan Negeri Selangor (PPIM)', 'Nur Syahirah binti Mohd Salleh'),
            array('Persatuan Pandu Puteri Malaysia Negeri Selangor', 'Mirsha Naresh Kumar'),
            array('Majlis Pengakap Malaysia Negeri Selangor', 'Muhammad Husaini bin Mohd Yunos'),
            array('Junior Chamber International Petaling (JCI Petaling)', 'Chong Hui Yan'),
            array('Briged Putera', 'Vincent Loh'),
            array('Briged Puteri', ''),
            array('Kesatuan Pelajar-Pelajar Melayu Selangor (KPPMS)', ''),
            array('Perkumpulan Wanita (WI)', ''),
        ),
    );
}

/** Foto AJK jika ada di uploads/mbs-ajk, jika tiada pulangkan string kosong (paparan guna inisial). */
function mbs_hub_ajk_photo($slug)
{
    $rel = '/uploads/mbs-ajk/' . $slug . '.jpg';
    return file_exists(WP_CONTENT_DIR . $rel) ? content_url($rel) . '?v=' . filemtime(WP_CONTENT_DIR . $rel) : '';
}

function mbs_hub_initials($name)
{
    $name = preg_replace("/^(Ts\.|Dato'|Sdra\.|Sdri\.|Puan|Tc\.)\s+/i", '', $name);
    $parts = preg_split('/\s+/', $name);
    $out = '';
    foreach ($parts as $p) {
        if (in_array(strtolower($p), array('bin', 'binti', 'a/l', 'a/p'), true)) break;
        $out .= mb_substr($p, 0, 1);
        if (mb_strlen($out) >= 2) break;
    }
    return mb_strtoupper($out);
}
