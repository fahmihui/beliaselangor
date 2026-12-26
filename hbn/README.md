# HBN Selangor (beliaselangor.org)

Laman Hari Belia Negara Peringkat Negeri Selangor: edisi aktif di laman utama, setiap edisi lepas kekal di arkib.

- `/` edisi aktif. Berubah sendiri mengikut tarikh (sebelum, semasa, selepas acara, waktu Malaysia).
- `/2026`, `/2025`, `/2024` arkib setiap edisi; `/arkib` semua edisi; `/atur-cara` atur cara edisi aktif.
- Bahasa Inggeris di alamat yang sama dengan awalan `/en`. Teks Inggeris yang kosong memaparkan BM.
- Alamat laman 2025 yang lama (`/aktiviti`, `/semarak-hbn-daerah`, ...) dimajukan ke `/2025`.
- `/urus` skrin penganjur: butiran, atur cara, gambar, pengumuman, dan **Tutup edisi** (arkibkan tahun ini, buka tahun depan).
- Kandungan 2024 hingga 2026 ada di `src/seed.js`. Edisi yang disunting di `/urus` tidak lagi ditimpa oleh fail itu.
- Akses HBN (pasport cop pengunjung dan cabutan bertuah) belum dibina di sini; `/akses` dikhaskan untuknya.

## Hostinger (Node.js web app)

root_directory `hbn`, entry `src/server.js`, Node 22.

| Pembolehubah | Nilai |
|---|---|
| `NODE_ENV` | production |
| `BASE_URL` | https://beliaselangor.org |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | akaun penganjur pertama (kata laluan sekurang-kurangnya 10 aksara) |
| `DB_FILE` | di luar folder deploy, cth. /home/<user>/hbn-data/hbn.db |
| `UPLOAD_DIR` | di luar folder deploy, cth. /home/<user>/hbn-data/uploads |

## Ujian

    npm install && npm test
