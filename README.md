# Digitalization of MBS

Platform for Majlis Belia Negeri Selangor (beliaselangor.com): program registration, QR check-in at events, and a points ledger that rewards will draw from.

## What's here (v0.1)

- **Programs** (`/program`): public list and detail pages. Members register or cancel; capacity is enforced.
- **Member accounts** (`/daftar-akaun`, `/log-masuk`, `/akaun`): minimal sign-up/sign-in, "my programs" and points history. Meant to be extended by the fuller membership work.
- **QR check-in**: an organiser opens *Buka skrin QR daftar masuk* on a laptop/tablet at the venue. The QR changes every 30 seconds, so a photo forwarded on WhatsApp stops working within about a minute. Members scan it with their phone camera and get points straight away. Members who scan while signed out get 15 minutes to sign in or sign up.
- **Points ledger**: append-only `points_ledger` table; balance = sum of rows. Each check-in can award points only once (database unique key).
- **Admin** (`/admin`): create programs, see registrations and attendance, mark someone present by hand, download the list as CSV (opens in Excel).

## Run locally

Needs Node.js 22.13 or newer (uses the built-in `node:sqlite`).

```sh
npm install
npm run seed     # demo admin + member + 2 programs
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

## Assumptions to confirm

- Times are entered and shown in Malaysia time (UTC+8).
- Check-in opens 60 minutes before a program starts and closes 60 minutes after it ends (`src/checkin.js`).
- Walk-ins (no prior registration) are off by default and can be switched on per program.
- Members need an account to register; e-mail is the login. IC number, daerah and affiliate body are not collected yet.
- UI is in Bahasa Melayu to match the current site.
