<?php
if (!defined('ABSPATH')) {
    exit;
}

/* Ahli Jawatankuasa Kerja sesi 2024-2027, dari Penyata Tahunan PAT ke-41 (Canva, ms 14-16, disemak 11 Dis 2026).
   Foto: wp-content/uploads/mbs-ajk/<foto>.jpg, dipotong dari ms 14. */
function mbs_hub_ajk()
{
    return array(
        'penaung' => array('Penaung', 'Duli Yang Teramat Mulia Raja Muda Selangor', 'penaung'),
        'presiden' => array('Presiden', "Dato' Mohamad Imran bin Tamrin", 'presiden'),
        'tertinggi' => array(
            array('Pengerusi Tetap', 'Mohd Al-Hafizi bin Abu Bakar', 'pengerusi-tetap'),
            array('Timb. Pengerusi Tetap', 'Abdul Basid bin Mohammad Khosim', 'timb-pengerusi-tetap'),
            array('Timbalan Presiden', 'Mohd Hidayat bin Mohd Sauffi', 'timb-presiden'),
            array('Naib Presiden', 'Gobi Kumaran', 'naib-presiden-1'),
            array('Naib Presiden', 'Soo King Hee', 'naib-presiden-2'),
            array('Naib Presiden', 'Normahanim binti Sardan', 'naib-presiden-3'),
            array('Setiausaha Agung', 'Ts. Ahmad Fahmi Adzha bin Mohd Nasarudin', 'setiausaha-agung'),
            array('Pen. Setiausaha Agung', 'Mohd Akmal Nizam bin Mohd Hamdan', 'pen-setiausaha-agung'),
            array('Bendahari Agung', 'Muhammad Firdaus bin Rahmat', 'bendahari-agung'),
            array('Pen. Bendahari Agung', 'Joanne Soo Joo Wen', 'pen-bendahari-agung'),
            array('Ketua Penerangan', 'Irmadiana binti Sahalan', 'ketua-penerangan'),
            array('Pen. Ketua Penerangan', 'Muhamad Tassim bin Zainal', 'pen-ketua-penerangan'),
            array('Setiausaha Eksekutif', 'Ahmad Safwan bin Mohammad Mokhtar', 'setiausaha-eksekutif'),
        ),
        'ahli_majlis' => array(
            'Sdra. Mohamad Syahir bin Mohd Yusof',
            'Sdra. Darwish Ashraf bin Abdul Samad',
            'Sdri. Vickneswari Periasamy',
            'Sdra. Hanyzam bin Selamat',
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
            'Tc. Sivanesan Tamil a/l Selvam',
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
            array('MAYC Negeri', 'Mohd. Radzi bin Razali'),
            array('Gerakan Belia 4B', 'Omar Al-Khattab bin Kasim'),
            array('Gabungan Pelajar Melayu Semenanjung (GPMS)', 'Mohamad Ariff bin Jamaluddin'),
            array('Angkatan Belia Islam Malaysia (ABIM)', 'Shamsul Ariff bin Ridzwan'),
            array('Persatuan Pelajar Islam Selangor Darul Ehsan (PEPIAS)', 'Muhammad Amirul Aiman'),
            array('Gerakan Belia Bersatu Malaysia (GBBM)', 'Lim Jia Hooi'),
            array('Majlis Belia Hindu (HYO)', 'Novin Kumar a/l Ranganathan'),
            array('Persatuan Pemuda Malaysia (YMM)', 'Ngam Lee Liang'),
            array('Persatuan Belia Xiang Lian', 'Lee Vinky'),
            array('Persatuan Belia Buddhist', ''),
            array('Majlis Kelab Bell Belia Tamil (MKBBT)', 'Logarajan Vassu'),
            array('St. John Ambulans', 'Yew Chun Wee'),
            array('Pergerakan Puteri Islam Malaysia (PPIM)', 'Nur Syahirah Mohd Salleh'),
            array('MIYC', 'Ts. Sivabalan a/l Mugunthan'),
            array('Persatuan Pandu Puteri', 'Mirsha Naresh Kumar'),
            array('Majlis Pengakap Negeri Selangor', 'Muhammad Husaini Mohdyunos'),
            array('JCI Petaling', 'Chong Hui Yan'),
            array('Briged Putera', 'Vincent Loh'),
            array('Briged Puteri', ''),
            array('KPPMS', ''),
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
