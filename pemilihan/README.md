# Portal Pemilihan MBS (pemilihan.beliaselangor.com)

Election portal for the Majlis Belia Negeri Selangor leadership election, Sesi 2027-2028.
It is a separate app from the member platform (ahli.beliaselangor.com) and uses the same stack:
Node 22.13+, Express 5, built-in `node:sqlite`, server-rendered Malay HTML, no build step.

## Pages

| Path | What it does |
|---|---|
| `/` | Election date, the four stages with status, schedule, posts contested |
| `/taklimat` | 1. Taklimat & borang: briefing details, nomination rules, eligibility check, downloadable documents |
| `/hantar` | 2. Online nomination form (open only between the submission dates). Required uploads: profile photo, IC copies (candidate, pencadang, penyokong), insolvency statement, stamped borang, signed syarat |
| `/calon` | 3. Candidates. Hidden until the JK publishes the list, and each candidate is shown only after a JK member approves their display |
| `/kempen` | 4. Campaign rules, approved manifestos (until the campaign ends), complaint form, voting-day info |
| `/ruang-calon` | Candidate area: status, appeal (within 24h of rejection), withdraw (until the deadline), manifesto editor |
| `/admin` | Panel JK: nomination review, publishing, manifesto review, complaints, settings, public documents, JK accounts, audit log |

## Election rules built in

Taken from the 2024 Syarat-Syarat Pencalonan, Tatacara Pemilihan and Perlembagaan MBS, with the
changes MBS confirmed for 2027 (see `src/rules.js`):

- Born in 1997 or later (setting), at least 18 on voting day, Malaysian citizen, not bankrupt. No permanent job needed.
- Candidate represents an MBS Daerah or Ahli Gabungan. Badan Bersekutu cannot stand or be pencadang, but may be penyokong.
- Pencadang from the candidate's organisation, penyokong from another one. Each pencadang/penyokong backs one candidate per post.
- One post per candidate. Juru Audit candidates declare they are not MBS officers.
- A nomination is accepted once 3 different JK members accept it (setting). One JK member can reject with a reason.
- Nominations are confirmed before the AGM under the Majlis Tertinggi ruling (Fasal 24.1). Voting is at the AGM (not in this app).

## Privacy (PDPA)

- IC numbers are stored encrypted (AES-256-GCM, `PII_KEY`); staff see the last 4 digits only.
- Uploaded files live in `UPLOAD_DIR`, outside `public/`, and only JK members can open them (each opening is logged).
- Public pages show name, photo, post, ballot number, organisation and the approved manifesto only, and only with the candidate's consent.

## Run locally

```bash
cd pemilihan
npm install
ADMIN_EMAIL=jk@example.com ADMIN_PASSWORD=change-me-please npm start   # http://localhost:3000
npm test
```

Then log in at `/admin/log-masuk`, set the dates in **Tetapan**, upload the Perlembagaan and forms in
**Dokumen awam**, and add the other JK members in **Akaun JK**.

## Environment variables

| Name | Purpose |
|---|---|
| `PII_KEY` | 64 hex chars. Required in production. Back it up: losing it loses the stored IC numbers. Using the same key as the member app lets IC hashes match across both apps. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | First JK account, created on start if missing |
| `DB_FILE` | SQLite file. Put it outside the deploy folder so redeploys keep it |
| `UPLOAD_DIR` | Uploaded files. Also outside the deploy folder |
| `PORT` | Set by the host |
| `NODE_ENV` | `production` on the host |
| `PUBLIC_ACCESS` | Leave unset to keep the portal **locked**: only logged-in JK admins can open any page, everyone else is sent to `/admin/log-masuk`, and search engines are told not to index it (`robots.txt`, `X-Robots-Tag`, meta robots). Set to `1` when MBS opens the portal to the public. |

## Hosting (not done yet)

Planned: a Hostinger Node.js web app on `pemilihan.beliaselangor.com`, deployed from this repo with
root directory `pemilihan`, start command `npm start`.

## Not in v0.1

- E-mail or WhatsApp notifications (the candidate checks Ruang Calon; the JK announces as before).
- Password reset (the JK resets it on request).
- Voting itself (done at the AGM).
