// Reads PAT folders from Google Drive with the Drive API v3.
// Credentials (env), first one set wins:
//  - GOOGLE_SERVICE_ACCOUNT: the service account JSON key (raw JSON or base64).
//    Share the Drive folder with the service account e-mail as Viewer.
//  - GOOGLE_API_KEY: an API key. Works only for folders shared as
//    "Anyone with the link can view".
//  - LOCAL_DOCS_DIR: a local folder with one sub-folder per folder id
//    (tests and local preview only).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const API = 'https://www.googleapis.com/drive/v3';
const EXPORTS = {
  'application/vnd.google-apps.document': 'application/pdf',
  'application/vnd.google-apps.presentation': 'application/pdf',
  'application/vnd.google-apps.spreadsheet': 'application/pdf',
};

function serviceAccount(env) {
  const raw = env.GOOGLE_SERVICE_ACCOUNT;
  if (!raw) return null;
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  const key = JSON.parse(text);
  if (!key.client_email || !key.private_key) throw new Error('GOOGLE_SERVICE_ACCOUNT tiada client_email/private_key.');
  return key;
}

function createDrive(env = process.env, fetchImpl = globalThis.fetch) {
  if (env.LOCAL_DOCS_DIR) return localDrive(env.LOCAL_DOCS_DIR);
  const sa = serviceAccount(env);
  const apiKey = env.GOOGLE_API_KEY;
  if (!sa && !apiKey) return null;
  let token = null;

  async function accessToken() {
    if (token && token.exp > Date.now() + 60e3) return token.value;
    const now = Math.floor(Date.now() / 1000);
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
      iss: sa.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly',
      aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    })}`;
    const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key).toString('base64url');
    const r = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
    });
    if (!r.ok) throw new Error(`Google token: ${r.status} ${await r.text()}`);
    const j = await r.json();
    token = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
    return token.value;
  }

  async function call(url) {
    const u = new URL(url);
    const headers = {};
    if (sa) headers.authorization = `Bearer ${await accessToken()}`;
    else u.searchParams.set('key', apiKey);
    const r = await fetchImpl(u, { headers });
    if (!r.ok) throw new Error(`Google Drive ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return r;
  }

  return {
    mode: sa ? 'service-account' : 'api-key',
    account: sa ? sa.client_email : null,
    async list(folderId) {
      const files = [];
      let pageToken = '';
      do {
        const u = new URL(`${API}/files`);
        u.searchParams.set('q', `'${folderId.replace(/'/g, '')}' in parents and trashed = false`);
        u.searchParams.set('fields', 'nextPageToken, files(id, name, mimeType, modifiedTime, size, md5Checksum)');
        u.searchParams.set('pageSize', '200');
        u.searchParams.set('supportsAllDrives', 'true');
        u.searchParams.set('includeItemsFromAllDrives', 'true');
        if (pageToken) u.searchParams.set('pageToken', pageToken);
        const j = await (await call(u)).json();
        files.push(...j.files);
        pageToken = j.nextPageToken || '';
      } while (pageToken);
      return files.map((f) => ({ ...f, version: f.md5Checksum || f.modifiedTime, size: f.size ? Number(f.size) : null }));
    },
    // Writes the file (as PDF) to dest.
    async download(file, dest) {
      const u = EXPORTS[file.mimeType]
        ? `${API}/files/${file.id}/export?mimeType=${encodeURIComponent(EXPORTS[file.mimeType])}`
        : `${API}/files/${file.id}?alt=media&supportsAllDrives=true`;
      const r = await call(u);
      fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
    },
    // A Google Sheet as CSV text (first tab), for the dashboard import.
    async sheetCsv(fileId) {
      const r = await call(`${API}/files/${encodeURIComponent(fileId)}/export?mimeType=text%2Fcsv`);
      return r.text();
    },
  };
}

function localDrive(dir) {
  return {
    mode: 'local',
    account: null,
    async list(folderId) {
      const d = path.join(dir, folderId);
      if (!fs.existsSync(d)) throw new Error(`Folder ${folderId} tiada.`);
      return fs.readdirSync(d).filter((n) => !n.startsWith('.')).map((name) => {
        const st = fs.statSync(path.join(d, name));
        return {
          id: `${folderId}:${name}`, name, size: st.size, modifiedTime: st.mtime.toISOString(), version: String(st.mtimeMs),
          mimeType: name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream',
        };
      });
    },
    async download(file, dest) {
      const [folderId, name] = file.id.split(/:(.*)/s);
      fs.copyFileSync(path.join(dir, folderId, name), dest);
    },
  };
}

const canRender = (mime) => mime === 'application/pdf' || mime in EXPORTS;

module.exports = { createDrive, canRender };
