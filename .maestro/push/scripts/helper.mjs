// Hilfsserver für die Push-Abläufe auf Port 4020 (Maestro-Skripte können nur HTTP):
//   GET /push    schickt dem Simulator eine Ergebnis-Benachrichtigung im Format von push-send-queued
//   GET /verify  markiert alle Nutzer der Test-Datenbank als verifiziert
// Umgebung: SIM (UDID), DB_URL, MONGOSH (Standard: mongosh aus dem PATH)
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { SIM, DB_URL, MONGOSH = 'mongosh' } = process.env;
const APP_ID = 'de.democracy-deutschland.clientapp.internal';
const payload = join(mkdtempSync(join(tmpdir(), 'democracy-push-')), 'outcome.apns');
writeFileSync(
  payload,
  JSON.stringify({
    'Simulator Target Bundle': APP_ID,
    aps: { alert: { title: 'Offizielles Ergebnis zur Abstimmung', body: 'Push-Testvorgang zum Öffnen' }, sound: 'default' },
    body: { category: 'outcome', procedureId: 'push-test-1' },
  }),
);

const reply = (res) => (error, stdout, stderr) =>
  res.writeHead(error ? 500 : 200).end(error ? String(stderr || error) : String(stdout || 'ok'));

createServer((req, res) => {
  if (req.url === '/push') {
    execFile('xcrun', ['simctl', 'push', SIM, APP_ID, payload], reply(res));
  } else if (req.url === '/verify') {
    execFile(MONGOSH, [DB_URL, '--quiet', '--eval', 'db.users.updateMany({}, { $set: { verified: true } }).modifiedCount'], reply(res));
  } else {
    res.writeHead(404).end();
  }
}).listen(4020, () => console.log('push helper ready'));
