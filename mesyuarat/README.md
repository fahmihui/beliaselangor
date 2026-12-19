# eMesyuarat MBS (mesyuarat.beliaselangor.com)

Meeting portal for Majlis Belia Negeri Selangor. Node 22 + Express 5 + MySQL
(Hostinger). Members sign in with their Portal Ahli account (ahli.beliaselangor.com).

## Phase 1 (this folder)
- Sign-in through Portal Ahli `/sso` (signed 2-minute, one-use ticket; shared `SSO_SECRET`).
- Roles: Admin (every Portal Ahli admin), Urus Setia, Pengesah, Ahli Mesyuarat (default).
  Matrix in `src/roles.js`. Admin assigns roles at `/admin/pengguna`, also before a person's first sign-in.
- MySQL schema migrations run at startup (`src/db.js`); audit log of sign-ins and role changes.
- `/sihat` health check (app + database).

## Hostinger setup
- Node.js web app, root directory `mesyuarat`, entry `src/server.js`, Node 22.
- Environment variables:
  - `NODE_ENV=production`
  - `BASE_URL=https://mesyuarat.beliaselangor.com`
  - `AHLI_URL=https://ahli.beliaselangor.com`
  - `SSO_SECRET` = same value as on ahli (and laporan)
  - `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- On the **ahli** site, add this site to `SSO_RETURN_ORIGINS`:
  `https://laporan.beliaselangor.com,https://mesyuarat.beliaselangor.com`

## Develop
```
npm install
DB_NAME=mesyuarat_dev DB_USER=... DB_PASSWORD=... SSO_SECRET=dev BASE_URL=http://localhost:3000 npm start
TEST_DB_NAME=mesyuarat_test TEST_DB_USER=... TEST_DB_PASSWORD=... npm test
```
