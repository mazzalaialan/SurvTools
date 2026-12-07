// Guarda borradores en la carpeta Borradores de contacto.vikarg@gmail.com por IMAP (APPEND), con la contraseña de aplicación de
// SMTP_URL del .env del servidor. NO envía nada: los manda el dueño a mano.
//
// Uso (lo corre el dueño, por ejemplo con «!» en Claude Code; la sesión no tiene permiso de usar la clave):
//   node tools/mail/drafts.mjs ~/vikarg/deploy/.env borradores.json
// borradores.json: [{ "to"?: "...", "subject": "...", "body": "..." }]
import tls from 'node:tls';
import { readFileSync } from 'node:fs';

const env = readFileSync(process.argv[2], 'utf8');
const url = new URL(env.match(/^SMTP_URL=(.*)$/m)[1].trim().replace(/^["']|["']$/g, ''));
const user = decodeURIComponent(url.username), pass = decodeURIComponent(url.password);
const drafts = JSON.parse(readFileSync(process.argv[3], 'utf8'));

const sock = tls.connect(993, 'imap.gmail.com', { servername: 'imap.gmail.com' });
let buf = '';
const waiters = [];
sock.on('data', (d) => { buf += d.toString('utf8'); for (const w of [...waiters]) w(); });
const until = (re) => new Promise((res, rej) => {
  const check = () => { const m = buf.match(re); if (m) { waiters.splice(waiters.indexOf(check), 1); const out = buf; buf = ''; res(out); } };
  waiters.push(check); check();
  setTimeout(() => rej(new Error('timeout: ' + buf.slice(-300))), 30000);
});
const q = (s) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
const enc = (s) => `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;

await until(/^\* OK/m);
sock.write(`a1 LOGIN ${q(user)} ${q(pass)}\r\n`);
const login = await until(/^a1 (OK|NO|BAD)/m);
if (!/^a1 OK/m.test(login)) throw new Error('login falló');
sock.write('a2 LIST "" "*"\r\n');
const list = await until(/^a2 (OK|NO|BAD)/m);
const box = list.match(/\\Drafts[^\r\n]*?"([^"]+)"\r?$/m)?.[1];
if (!box) throw new Error('no encontré la carpeta de borradores');
console.log('Carpeta:', box);
let n = 3;
for (const d of drafts) {
  const msg = [
    `From: Herramientas de Supervivencia por VikArg <${user}>`,
    ...(d.to ? [`To: ${d.to}`] : []),
    `Subject: ${enc(d.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(d.body.replace(/\r?\n/g, '\r\n')),
    '',
  ].join('\r\n');
  const tag = `a${n++}`;
  sock.write(`${tag} APPEND ${q(box)} (\\Draft \\Seen) {${Buffer.byteLength(msg)}}\r\n`);
  await until(/^\+/m);
  sock.write(msg + '\r\n');
  const r = await until(new RegExp(`^${tag} (OK|NO|BAD)`, 'm'));
  console.log(d.subject, '→', r.match(new RegExp(`^${tag} \\S+`, 'm'))[0]);
}
sock.write('z LOGOUT\r\n');
sock.end();
