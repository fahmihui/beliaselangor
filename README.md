# Digitalization of MBS

Platform for Majlis Belia Negeri Selangor (beliaselangor.com): program registration, QR check-in at events, and a points ledger that rewards will draw from.

## What's here (v0.1)

- **Programs** (`/program`): public list and detail pages. Members register or cancel; capacity is enforced.
- **Member accounts** (`/daftar-akaun`, `/log-masuk`, `/akaun`, `/profil`): sign-up collects No. MyKad, jantina, telefon, daerah (9 MBS Daerah), badan gabungan or bersekutu (21 bodies, or "Lain-lain"), maklumat pendidikan and minat & kecenderungan. Members must complete their profile before registering for a program.
- **Matching**: programs can be tagged with interests and limited to one daerah. Members see *Disyorkan untuk anda*; admins see how many members match a program.
- **Member directory** (`/admin/ahli`): filter by daerah, badan, minat, jantina; CSV export (no IC numbers).
- **QR check-in**: an organiser opens *Buka skrin QR daftar masuk* on a laptop/tablet at the venue. The QR changes every 30 seconds, so a photo forwarded on WhatsApp stops working within about a minute. Members scan it with their phone camera and get points straight away. Members who scan while signed out get 15 minutes to sign in or sign up.
- **Points ledger**: append-only `points_ledger` table; balance = sum of rows. Each check-in can award points only once (database unique key).
- **Admin** (`/admin`): create programs, see registrations and attendance, mark someone present by hand, download the list as CSV (opens in Excel).

## Personal data (PDPA 2010)

- **No. MyKad** is stored only encrypted (AES-256-GCM, `src/pii.js`). A keyed hash blocks duplicate accounts; staff see the last 4 digits only, and no CSV contains it. Birth date (for age) is derived from the IC at sign-up.
- Sign-up requires ticking the **Notis Privasi** (`/privasi`); the version and time agreed are stored.
- Members can **correct** their profile, **download** all their data as JSON, and **delete** their account (personal fields erased; attendance and points rows kept without a name so totals still add up).
- The privacy notice in `src/privacy.js` is a draft. MBS must review it before real members sign up.

## Run locally

Needs Node.js 22.13 or newer (uses the built-in `node:sqlite`).

```sh
npm install
npm run seed     # demo admin + 2 members + 3 programs
npm start        # http://localhost:3000
npm test
```

Demo logins after seeding: `admin@beliaselangor.com` / `katalaluan123`, `ahli@contoh.my` / `katalaluan123`.

## Settings (environment variables)

| Variable | Purpose |
|---|---|
| `PORT` | HTTP port (default 3000) |
| `DB_FILE` | SQLite file (default `data/mbs.db`) |
| `ADMIN_EMAIL` | Whoever signs up with this e-mail becomes admin |
| `BASE_URL` | Public URL put in the QR, e.g. `https://ahli.beliaselangor.com` |
| `PII_KEY` | **Required in production.** 64 hex chars (`openssl rand -hex 32`) used to encrypt IC numbers. Keep a copy somewhere safe outside the server: if it is lost, stored IC numbers cannot be read. Never commit it. |
| `NODE_ENV` | Set to `production` on the server (the app then refuses to start without `PII_KEY`). |

## Deploying on Hostinger

beliaselangor.com is on Hostinger. Its plans can run Node.js web apps (Node 18, 20, 22 or 24; pick **22.x or newer**).

1. In hPanel, create a subdomain as its own website, e.g. `ahli.beliaselangor.com`. Keep the WordPress site where it is.
2. **Websites → Create site → Web App**, choose that subdomain, and import this GitHub repository. Each push to the chosen branch then redeploys.
3. Start command: `npm start`. Set environment variables: `NODE_ENV=production`, `PII_KEY=<openssl rand -hex 32>`, `BASE_URL=https://ahli.beliaselangor.com`, `ADMIN_EMAIL=<your e-mail>`, and **`DB_FILE` pointing outside the deploy folder**, e.g. `/home/<user>/mbs-data/mbs.db`.
4. Sign up with the `ADMIN_EMAIL` address to become the first admin.

Why `DB_FILE` matters: Hostinger replaces everything under `hbuilds/` on each deploy, so the default `data/mbs.db` would be wiped. Back the file up regularly (hPanel backups or a cron copy). If MBS later needs several servers, move from SQLite to Hostinger's MySQL.

## Assumptions to confirm

- Times are entered and shown in Malaysia time (UTC+8).
- Check-in opens 60 minutes before a program starts and closes 60 minutes after it ends (`src/checkin.js`).
- Walk-ins (no prior registration) are off by default and can be switched on per program.
- Members need an account to register; e-mail is the login.
- Each member picks one badan (or none). Someone active in two bodies picks their main one.
- Interest list and education levels in `src/reference.js` are a first guess for MBS to edit.
- No age limit is enforced at sign-up; age is stored so a youth range (e.g. 15-30) can be applied per program later. Members under 18 sign up without parental consent for now.
- Members cannot change their own IC once saved; MBS corrects mistakes.
- UI is in Bahasa Melayu to match the current site.
