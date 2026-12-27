// Past editions, from MBS and JBSN Selangor's own announcements.
// Text is [BM, EN]. A plain string is the same in both languages.
// Rows an organiser has edited are never overwritten by this file.

const jbsn = 'JBSN Selangor';
const mbs = 'Majlis Belia Negeri Selangor';
const pics = (year, n, credit) => Array.from({ length: n }, (_, i) => ({ src: `/img/${year}-${i + 1}.jpg`, credit }));
const posters = (year, n, credit) => Array.from({ length: n }, (_, i) => ({ src: `/img/${year}-p${i + 1}.jpg`, credit }));

const EDITIONS = {
  2026: {
    start: '2026-06-13', end: '2026-06-14',
    venue: 'Kolej Matrikulasi Selangor, Banting',
    theme: 'Menggerak Belia MADANI',
    intro: ['Dua hari di Kuala Langat dengan lebih 5,000 pengunjung.', 'Two days in Kuala Langat with more than 5,000 visitors.'],
    facts: [
      [['Perasmian', 'Officiated by'], ['YB Tuan Mohd Najwan bin Halimi, EXCO Belia, Sukan dan Keusahawanan', 'YB Tuan Mohd Najwan bin Halimi, State EXCO for Youth, Sports and Entrepreneurship']],
      [['Pengunjung', 'Visitors'], ['Lebih 5,000 orang (JBSN Selangor)', 'More than 5,000 (JBSN Selangor)']],
    ],
    groups: [
      { title: ['Penciptaan dan peluang pekerjaan', 'Job creation and opportunities'], items: [['Food truck', 'Food trucks'], ['Perkongsian usahawan', 'Talks by entrepreneurs'], ['Jualan Ehsan Rahmah', 'Ehsan Rahmah sale'], 'Todak Academy'] },
      { title: ['Kepimpinan dan kesukarelawanan', 'Leadership and volunteering'], items: [['Subuh Macam Jumaat', 'Subuh Macam Jumaat dawn prayers'], ['Konvoi misi sukarelawan', 'Volunteer mission convoy'], ['Anugerah Perdana Belia Negara', 'National Youth Awards (APBN)']] },
      { title: ['Malaysia Aktif', 'Active Malaysia'], items: ['Zumba', ['Bola sepak 7 sebelah', '7-a-side football'], 'Sepak takraw', ['Sukaneka Ria', 'Sukaneka Ria fun games']] },
      { title: ['Inovasi dan digital', 'Innovation and digital'], items: ['MLBB Selangor Youth Championship 2026', 'Gaming Zone', ['Perlumbaan diecast', 'Diecast race'], ['Pameran kereta', 'Car show']] },
      { title: ['Kebudayaan, kesenian dan muzik', 'Culture, arts and music'], items: [['Konsert Malam Anak Muda', 'Malam Anak Muda concert'], ['Mewarna batik', 'Batik colouring'], 'Selangor Pipe Band'] },
    ],
    districts: [
      ['Petaling', ['8 dan 16 Mei', '8 and 16 May'], 'SMJK Katholik Petaling Jaya, Mini Stadium Paya Jaras'],
      ['Kuala Langat', ['9 Mei', '9 May'], 'SK Permatang Pasir'],
      ['Sepang', ['9 Mei', '9 May'], 'Kolej Vokasional Sepang'],
      ['Gombak', ['10 Mei', '10 May'], 'Dewan Kampung Kemensah, Hulu Klang'],
      ['Kuala Selangor', ['13 Mei', '13 May'], 'Kolej Vokasional Kuala Selangor'],
      ['Hulu Selangor', ['13 Mei', '13 May'], 'SMK Sungai Choh, Serendah'],
      ['Hulu Langat', ['14 Mei', '14 May'], 'Kajang High School'],
      ['Sabak Bernam', ['15 Mei', '15 May'], 'SMK Munshi Abdullah'],
      ['Klang', ['17 Mei', '17 May'], 'Balai Raya Kampung Haji Syarif Meru'],
    ],
    photos: pics(2026, 8, jbsn),
    posters: posters(2026, 5, mbs),
    links: [
      [['Album penuh jurugambar MBS', 'Full album by the MBS photographer'], 'https://drive.google.com/drive/folders/1-vS-jonbPT5pOvzFUGuzktzuYOnGh_1J'],
      [['Album JBSN Selangor, 13 Jun (1)', 'JBSN Selangor album, 13 June (1)'], 'https://drive.google.com/drive/folders/1_4R7hhuIZ76x9vhOtkdqpuwSyrkDDl2X'],
      [['Album JBSN Selangor, 13 Jun (2)', 'JBSN Selangor album, 13 June (2)'], 'https://drive.google.com/drive/folders/1RfoF_kCA2r2PAY8nZXbv57Oj78eXvIyT'],
      [['Album JBSN Selangor, 14 Jun', 'JBSN Selangor album, 14 June'], 'https://drive.google.com/drive/folders/1Vfpiz7A3hEc0uDnIVBftft1AiKD4GbaB'],
    ],
  },
  2025: {
    start: '2025-05-17', end: '2025-05-18',
    venue: 'KSL Esplanade Mall, Klang',
    theme: 'Yakin Boleh',
    intro: ['Festival port dan pavilion di dalam pusat beli-belah, didahului Semarak HBN di sembilan daerah pada 15 Mei.', 'A festival of ports and pavilions inside a shopping mall, preceded by Semarak HBN in nine districts on 15 May.'],
    facts: [
      [['Perasmian', 'Officiated by'], ['YB Puan Jamaliah binti Jamaluddin, EXCO Kesihatan Awam dan Alam Sekitar, mewakili YAB Dato’ Menteri Besar', 'YB Puan Jamaliah binti Jamaluddin, State EXCO for Public Health and Environment, representing the Menteri Besar']],
      [['Waktu', 'Hours'], ['10.00 pagi hingga 10.00 malam', '10.00 am to 10.00 pm']],
    ],
    groups: [
      { title: ['Port', 'Ports'], items: [['Port Makan-Makan: hidangan dan jualan usahawan belia', 'Port Makan-Makan: food and stalls by young entrepreneurs'], ['Port Gaya & Trend: gaya hidup sihat dan Muay Thai', 'Port Gaya & Trend: healthy living and Muay Thai'], ['Port Jentera: kereta dan motosikal', 'Port Jentera: cars and motorcycles'], ['Port Jana Duit: TVET, kerjaya dan temu duga terbuka', 'Port Jana Duit: TVET, careers and open interviews'], ['Port Seni: muzik dan tarian tradisional', 'Port Seni: music and traditional dance'], ['Port Healing: kesihatan mental dan derma darah', 'Port Healing: mental health and blood donation'], ['Port Gaming: MLBB Selangor Youth Championship', 'Port Gaming: MLBB Selangor Youth Championship'], ['Port Transisi: kepimpinan belia', 'Port Transisi: youth leadership'], ['Port Santai: podcast dan suara anak muda', 'Port Santai: podcasts and young voices'], ['Port FYP: cabaran video pendek', 'Port FYP: short video challenge'], ['Port Fit: senamrobik', 'Port Fit: aerobics']] },
      { title: ['Pavilion', 'Pavilions'], items: ['Pavilion ASEAN', 'Pavilion Rakan Muda', ['Pavilion MBS: 20 reruai badan gabungan', 'Pavilion MBS: 20 booths by member bodies']] },
    ],
    programme: [
      [1, '09:30', ['Pendaftaran MLBB Selangor Youth Championship', 'MLBB Selangor Youth Championship registration'], 'Pentas Belia'],
      [1, '11:30', ['Klinik guaman', 'Legal clinic'], 'Pentas Belia'],
      [1, '13:00', ['Slot Membangun Belia MADANI', 'Membangun Belia MADANI talk'], 'Pentas Belia'],
      [1, '14:00', ['Slot Akademi Kemahiran Belia Golf', 'Youth Golf Skills Academy talk'], 'Pentas Belia'],
      [1, '15:00', 'Talking ASEAN 2025', 'Pentas Belia'],
      [1, '20:00', ['Malam kebudayaan: Surprising Selangor Cultural Assemble', 'Culture night: Surprising Selangor Cultural Assemble'], 'Pentas Belia'],
      [2, '11:00', ['Slot Advokasi Kesihatan Mental', 'Mental health advocacy talk'], 'Pentas Belia'],
      [2, '13:00', 'Influence with Confidence', 'Pentas Belia'],
      [2, '14:00', ['Pameran Muay Thai', 'Muay Thai exhibition'], 'Pentas Belia'],
      [2, '14:30', 'Meet & Greet SRG.OG', 'Pentas Belia'],
      [2, '17:00', ['Senamrobik', 'Aerobic dance'], 'Pentas Belia'],
    ],
    programmeNote: ['Slot 18 Mei diambil daripada poster segmen, jadi mungkin tidak lengkap.', 'The 18 May slots come from the segment posters, so the list may be incomplete.'],
    districts: [
      ['Gombak', ['15 Mei', '15 May'], 'Kolej Teknikal Azmida dan UIAM Gombak'],
      ['Hulu Langat', ['15 Mei', '15 May'], 'SMK Sultan Abdul Aziz Shah, Kajang'],
      ['Hulu Selangor', ['15 Mei', '15 May'], 'SMK Syed Mashor'],
      ['Klang', ['15 Mei', '15 May'], 'Dewan MBDK Bandar Bukit Raja'],
      ['Kuala Langat', ['15 Mei', '15 May'], 'ILP Kuala Langat'],
      ['Kuala Selangor', ['15 Mei', '15 May'], 'UNISEL Kampus Bestari Jaya'],
      ['Petaling', ['15 Mei', '15 May'], 'Dewan Platinum Melati, UiTM Shah Alam'],
      ['Sabak Bernam', ['15 Mei', '15 May'], 'SAM Pasir Panjang'],
      ['Sepang', ['15 Mei', '15 May'], 'Sekolah Kiblah, Jenderam Hulu'],
    ],
    photos: pics(2025, 15, mbs),
    posters: posters(2025, 20, mbs),
    maps: [
      ['Aras G: Jualan Rahmah MADANI', 'Level G: Rahmah MADANI sale'],
      ['Aras UG: Pentas Utama, Pentas Belia, reruai dan pavilion', 'Level UG: main stage, youth stage, booths and pavilions'],
      ['Aras 1: Karnival Kerjaya dan klinik guaman', 'Level 1: career carnival and legal clinic'],
      ['Aras 2: Port Jentera Anak Muda', 'Level 2: Port Jentera Anak Muda'],
    ].map((title, i) => ({ src: `/img/2025-m${i + 1}.jpg`, title })),
    links: [[['Video majlis perasmian', 'Opening ceremony video'], 'https://beliaselangor.com/arkib-video/majlis-perasmian-hari-belia-negara-2025-peringkat-negeri-selangor/']],
  },
  2024: {
    start: '2024-05-18', end: '2024-05-19',
    venue: 'IKBN Peretak, Kuala Kubu Bharu',
    theme: 'Yakin Boleh',
    intro: ['Dibuka dengan Selawat Perdana pada malam 17 Mei, dengan aktiviti mengikut 10 kluster Rakan Muda.', 'Opened with Selawat Perdana on the night of 17 May, with activities in 10 Rakan Muda clusters.'],
    facts: [[['Perasmian', 'Officiated by'], ['YAB Dato’ Seri Amirudin bin Shari, Menteri Besar Selangor, pada 19 Mei', 'YAB Dato’ Seri Amirudin bin Shari, Menteri Besar of Selangor, on 19 May']]],
    groups: [
      { title: 'Rakan Aktif', items: ['BK Night Run', ['Kayuhan Berinformasi AADK', 'AADK awareness ride'], 'Aero dance batik', ['Sepak penalti', 'Penalty shoot-out'], 'Paragliding', ['Memanah dan menyumpit', 'Archery and blowpipe']] },
      { title: 'Rakan Ekspresi', items: ['Selawat Perdana', ['Demonstrasi pencak silat', 'Pencak silat demonstration'], ['Busana tradisional Melayu', 'Traditional Malay costume'], ['Gendang urumi dan tarian singa', 'Urumi drums and lion dance'], ['Persembahan Orang Asal', 'Orang Asal performance']] },
      { title: 'Rakan Mahir', items: [['Bengkel dan pameran dron', 'Drone workshop and exhibition'], ['Bengkel pereka grafik AI', 'AI graphic design workshop'], ['Bengkel kitar semula jean', 'Jeans upcycling workshop'], ['Bengkel kandungan media sosial', 'Social media content workshop']] },
      { title: 'Rakan Litar', items: [['Motocross dan aksi lasak', 'Motocross and stunts'], ['Klinik Cub Prix', 'Cub Prix clinic'], ['Pertandingan pushbike', 'Pushbike race']] },
      { title: 'Rakan Demokrasi', items: [['Rapat Muda Selangor', 'Rapat Muda Selangor youth rally'], ['Anugerah Perdana Belia Negara', 'National Youth Awards (APBN)'], ['Ikrar Belia', 'Youth pledge']] },
      { title: 'Rakan Prihatin', items: [['Karnival Kerjaya MYFutureJobs', 'MYFutureJobs career fair'], ['Pameran kesihatan', 'Health exhibition']] },
      { title: 'Rakan Niaga', items: ['Car boot sale', ['Jualan Agro Madani', 'Agro Madani sale'], ['Jualan usahawan belia', 'Young entrepreneurs’ stalls']] },
      { title: 'Rakan Bumi, Muzik, Digital', items: [['Tanam pokok dan plogging', 'Tree planting and plogging'], ['Busking dan persembahan artis', 'Busking and artist performances'], ['Pertandingan video TikTok', 'TikTok video contest']] },
    ],
    photos: [],
    posters: posters(2024, 4, mbs),
    galleryNote: ['Gambar hari acara 2024 belum dikumpulkan. Hubungi MBS jika anda menyimpannya.', 'Event photos from 2024 have not been collected yet. Contact MBS if you have any.'],
    links: [[['Video sorotan', 'Highlight video'], 'https://beliaselangor.com/arkib-video/sorotan-hari-belia-negara-peringkat-negeri-selangor-2024-ikbn-peretak-kuala-kubu-bharu/']],
  },
};

const BLANK = { start: '', end: '', venue: '', theme: '', intro: ['', ''], facts: [], groups: [], programme: [], districts: [], photos: [], posters: [], links: [] };
module.exports = { EDITIONS, BLANK, FIRST_ACTIVE: 2027 };
