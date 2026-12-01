import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const DB_ID = process.argv[2];
const SQL_FILE = process.argv[3];
if (!DB_ID || !SQL_FILE) {
  console.error('Usage: node scripts/d1-upload.mjs <db-uuid> <sql-file>');
  process.exit(1);
}

const content = readFileSync(SQL_FILE);
const etag = createHash('md5').update(content).digest('hex');

function cfJson(args) {
  const cmd = process.platform === 'win32' ? 'cf.cmd' : 'cf';
  const out = execFileSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32' });
  return JSON.parse(out);
}

console.log(`Importing ${SQL_FILE} (etag=${etag}, bytes=${content.length}) into D1 ${DB_ID}...`);
const initRes = cfJson(['d1', 'import', DB_ID, '--action', 'init', '--etag', etag]);
if (!initRes.upload_url) {
  console.log('Init response:', initRes);
} else {
  const putRes = await fetch(initRes.upload_url, { method: 'PUT', body: content });
  if (!putRes.ok) {
    throw new Error(`Upload failed: HTTP ${putRes.status}`);
  }
  let ingest = cfJson([
    'd1',
    'import',
    DB_ID,
    '--action',
    'ingest',
    '--etag',
    etag,
    '--filename',
    initRes.filename,
  ]);
  while (ingest.status === 'active' || ingest.status === 'pending') {
    await new Promise((r) => setTimeout(r, 1000));
    ingest = cfJson([
      'd1',
      'import',
      DB_ID,
      '--action',
      'poll',
      '--current-bookmark',
      ingest.at_bookmark,
    ]);
  }
  console.log('Import complete:', ingest);
}
