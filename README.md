# Digitalization of MBS

Platform for Majlis Belia Negeri Selangor (beliaselangor.com): program registration, QR check-in at events, and a points ledger that rewards will draw from.

## What's here (v0.1)

- **Programs** (`/program`): public list and detail pages. Members register or cancel; capacity is enforced.
- **Member accounts** (`/daftar-akaun`, `/log-masuk`, `/akaun`, `/profil`): sign-up collects No. MyKad, jantina, kaum (optional), telefon, daerah (9 MBS Daerah), badan gabungan or bersekutu (22 bodies, or "Lain-lain"), maklumat pendidikan and minat & kecenderungan. Members must complete their profile before registering for a program.
- **Jawatan, avatar, username** (`/profil`): "Ada jawatan?" Ya/Tidak, then up to 3 jawatan, each in a badan gabungan/bersekutu, an MBS Daerah or another body (list in `src/reference.js` `POSITIONS`). Members pick one of 9 avatars (`src/avatars.js`: Melayu, Cina, India; lelaki, perempuan bertudung, perempuan) shown in the header instead of initials. They can set a username and log in with it or their e-mail; sign-up itself is by e-mail. Admins can filter the member list by "Ada jawatan" and the CSV has a Jawatan column.
- **Peringkat**: Antarabangsa, Kebangsaan, Negeri (semua daerah) or one daerah. Antarabangsa and Kebangsaan programs are open to every daerah like a negeri program; the level shows on the program page.
- **Matching**: programs can be tagged with interests and limited to one daerah. Members see *Disyorkan untuk anda*; admins see how many members match a program.
- **Forum** (`/forum`): categories, topics and replies for members with a complete profile. Every post is checked by Claude before it is public (see below). Members can report posts; 3 reports hide a post until an admin reviews it. Admins work through `/admin/moderasi` (approve or remove).
- **Rewards for topics and initiatives** (`src/rewards.js`, `/inisiatif`, `/admin/inisiatif`): Mata Belia for starting a topic (max 3 a month) and for an active topic (5 other members reply). The author can turn a topic into an initiative proposal; MBS shortlists, approves (founder and each team member paid) and marks it done once a programme carried it out with at least 10 QR check-ins. Rates per year are in `src/points-rules.js`. Admins can't decide on an initiative they're part of. A removed topic loses its points.
- **Papan pendahulu** (`/papan-pendahulu`, `src/leaderboard.js`): members only. Top 20 members by Mata Belia earned in the current points year, with avatar, daerah and badan; the signed-in member's own row is shown below the cut. Filter by daerah or badan. Also ranks Badan Gabungan by their members' total. Redemptions don't lower a member's rank; penalties do. Ties share a rank, and whoever reached the total first is listed first. Admin accounts and deleted accounts are left out. No prizes yet (to be planned). `/akaun` shows the member's rank.
- **Member directory** (`/admin/ahli`): filter by daerah, badan, minat, jantina; CSV export (no IC numbers). The dashboard above the list includes *Komposisi kaum* (Melayu, Cina, India, Lain-lain) as a percentage of members who answered. Kaum is optional and only ever shown to admins as totals: it is not in the list, the filters or the CSV. *Minat & kecenderungan* shows each interest as a percentage of members who picked any (several allowed).
- **QR check-in**: an organiser opens *Buka skrin QR daftar masuk* on a laptop/tablet at the venue. The QR changes every 30 seconds, so a photo forwarded on WhatsApp stops working within about a minute. Members scan it with their phone camera and get points straight away. Members who scan while signed out get 15 minutes to sign in or sign up.
- **Points rules by year** (`src/points-rules.js`): from 1 January 2027 (Malaysia time) a program's points come from its Kategori Mata and the forum rates change by themselves. Pages show the current year's points; earlier years stay in the ledger, on Akaun saya, and at `/papan-pendahulu?tahun=2026`.
- **E-sijil** (`src/certificates.js`, `/semak-sijil`, `/admin/tandatangan`): a PDF certificate for members marked present, for programs from 1 January 2027 with "Beri e-sijil" ticked, once the program has ended. Each has a random serial number and a QR code that opens a public check page. The Presiden's name and signature are kept in the database with a start date (Admin only); nothing is issued until one is added. Font: Lexend (OFL, `src/fonts`).
- **Buletin** (`/admin/buletin`, `src/newsletter.js`): the monthly e-mail, plus *Buletin khas* one-off e-mails beside it (keyed `YYYY-MM-kN`). Any draft can be limited to one jantina and/or members with a jawatan (same test as the *Ada jawatan* filter); the Pengumuman box can carry an https link button.
- **Points ledger**: append-only `points_ledger` table; balance = sum of rows. Each check-in can award points only once (database unique key).
- **Admin** (`/admin`): create programs, see registrations and attendance, mark someone present by hand, download the list as CSV (opens in Excel).

## Personal data (PDPA 2010)

- **No. MyKad** is stored only encrypted (AES-256-GCM, `src/pii.js`). A keyed hash blocks duplicate accounts; staff see the last 4 digits only, and no CSV contains it. Birth date (for age) is derived from the IC at sign-up.
- Sign-up requires ticking the **Notis Privasi** (`/privasi`); the version and time agreed are stored.
- Members can **correct** their profile, **download** all their data as JSON, and **delete** their account (personal fields erased, with their forum topics, newsletter addresses and poll answers, password reset records and name in the introducer's points history; attendance and points rows kept without a name so totals still add up).
- MBS has approved the privacy notice in `src/privacy.js` (version 2026-12-v5). MBS must approve any later change to the text.

## Forum moderation (Claude)

- `src/moderation.js` sends each new post (and a new topic's title) to Claude with a moderation prompt written for a Malaysian youth forum (BM/English/slang, kerja kosong and ah long scams, 3R issues). Claude returns `approve` or `flag` with labels (spam, scam, explicit, hate, harassment, violence, personal_data, other) and a one-line reason in Malay, using structured output.
- Approved posts go public at once. Flagged posts are hidden and wait in the admin queue. The author sees their own post marked "Ditahan untuk semakan".
- It fails closed: with no API key, or if the API errors or times out, the post stays hidden as "Menunggu semakan". The server retries those every 2 minutes, and admins can decide by hand.
- Simple rules run first without an API call: more than 3 links, or the same text posted again within a day, is flagged as spam. Members are limited to 5 posts per 10 minutes and 30 a day.
- Model: `claude-opus-5-5` by default (`MODERATION_MODEL` to change). The request opts into server-side refusal fallbacks, so if the model declines to read a post, the API retries on a fallback model; if that also declines, the post is flagged.
- Cost estimate (not measured): about 1,000 tokens in and a few hundred out (including thinking) per post, so roughly 1 US cent (about RM0.05) per post at Claude Opus 5.5 prices. A cheaper model can be set with `MODERATION_MODEL`.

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
| `ADMIN_EMAIL` | Admin e-mail. With `ADMIN_PASSWORD` set, the account is created at startup (name from `ADMIN_NAME`); otherwise whoever signs up with it becomes admin |
| `ADMIN_PASSWORD` | Password for that first admin account (change it after the first login) |
| `BASE_URL` | Public URL put in the QR, e.g. `https://ahli.beliaselangor.com` |
| `PII_KEY` | **Required in production.** 64 hex chars (`openssl rand -hex 32`) used to encrypt IC numbers. Keep a copy somewhere safe outside the server: if it is lost, stored IC numbers cannot be read. Never commit it. |
| `ANTHROPIC_API_KEY` | Claude API key for forum moderation (from platform.claude.com). Without it, every forum post waits for an admin. |
| `MODERATION_MODEL` | Optional. Claude model for moderation (default `claude-opus-5-5`). |
| `POINTS_YEAR_START` | Optional. First day of the points year for the leaderboard and the points shown to members, `YYYY-MM-DD` in Malaysia time (e.g. the day after the AGM). Default: 1 January of the current year. |
| `NODE_ENV` | Set to `production` on the server (the app then refuses to start without `PII_KEY`). |

## Deploying on Hostinger

beliaselangor.com is on Hostinger. Its plans can run Node.js web apps (Node 18, 20, 22 or 24; pick **22.x or newer**).

1. In hPanel, create a subdomain as its own website, e.g. `ahli.beliaselangor.com`. Keep the WordPress site where it is.
2. **Websites → Create site → Web App**, choose that subdomain, and import this GitHub repository. Each push to the chosen branch then redeploys.
3. Start command: `npm start`. Set environment variables: `NODE_ENV=production`, `PII_KEY=<openssl rand -hex 32>`, `ANTHROPIC_API_KEY=<key>`, `BASE_URL=https://ahli.beliaselangor.com`, `ADMIN_EMAIL=<your e-mail>`, and **`DB_FILE` pointing outside the deploy folder**, e.g. `/home/<user>/mbs-data/mbs.db`.
4. Set `ADMIN_PASSWORD` too, so the admin account exists from the first start, then log in with `ADMIN_EMAIL`.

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
- Forum: posting needs a complete profile; posts show the author's name and daerah; deleting an account takes down that member's posts. Forum categories in `src/reference.js` are a first guess.
- UI is in Bahasa Melayu to match the current site.
