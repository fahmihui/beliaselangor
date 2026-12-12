# Portal Laporan PAT (laporan.beliaselangor.com)

Portal rasmi dokumen Perhimpunan Agung Tahunan (PAT) Majlis Belia Negeri Selangor.

- Cara utama (tanpa kunci Google, pilihan tuan 2026-12-12): Urusetia **muat naik PDF** atau **tampal pautan fail Google Drive**
  (dikongsi "Sesiapa yang ada pautan") di /admin, di bawah PAT berkenaan. Flipbook disediakan dalam seminit.
- Pilihan: jika kunci Google ditetapkan, portal juga boleh membaca folder Google Drive bagi setiap PAT. Nombor di depan nama fail menentukan seksyen
  (`06 Notis PAT.pdf`, `11 Laporan Kewangan.pdf`, `00 Penyata Tahunan Penuh.pdf`); lihat `src/sections.js`.
- Portal menyegerak setiap 15 minit (atau butang di /admin), memaparkan setiap PDF sebagai flipbook
  (imej muka surat dijana di pelayan, `src/render-worker.mjs`).
- Log masuk dengan akaun ahli.beliaselangor.com (`/sso` di aplikasi ahli, tiket HMAC 2 minit, sekali guna).
- Semua ahli boleh baca; Laporan Kewangan (11) dan Peringatan/minit (09) untuk Para Perwakilan dalam senarai Urusetia.
  Laporan Kewangan tidak boleh dimuat turun.
- Laman Utama dan Dashboard terbuka kepada umum. Data dashboard 2024 dari Penyata Tahunan 2024 (`seed/program-2024.json`);
  tahun lain diimport dari CSV/Google Sheet di /admin/program.

## Hostinger (Node.js web app)

root_directory `laporan`, entry `src/server.js`, Node 22.

| Pembolehubah | Nilai |
|---|---|
| `NODE_ENV` | production |
| `BASE_URL` | https://laporan.beliaselangor.com |
| `AHLI_URL` | https://ahli.beliaselangor.com |
| `SSO_SECRET` | rahsia rawak, sama dengan `SSO_SECRET` di laman ahli |
| `ADMIN_EMAILS` | e-mel Urusetia (pilihan; admin ahli. sudah menjadi admin) |
| `DB_FILE` | di luar folder deploy, cth. /home/<user>/laporan-data/laporan.db |
| `CACHE_DIR` | di luar folder deploy, cth. /home/<user>/laporan-data/cache |
| `GOOGLE_SERVICE_ACCOUNT` | (pilihan) JSON kunci service account (atau base64), folder dikongsi kepadanya sebagai Viewer |
| `GOOGLE_API_KEY` | (pilihan) alternatif: kunci API, folder mesti "Sesiapa yang ada pautan boleh lihat" |

Laman ahli memerlukan `SSO_SECRET` yang sama (dan `SSO_RETURN_ORIGINS` jika bukan https://laporan.beliaselangor.com).

## Ujian

    npm install && npm test
