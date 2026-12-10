// Baja (solo lectura) los correos de la bandeja de entrada de contacto.vikarg@gmail.com que vienen de una dirección, por IMAP
// con la contraseña de aplicación de SMTP_URL del .env del servidor. Usa BODY.PEEK: no los marca como leídos ni toca nada.
//
// Uso: node tools/mail/read.mjs ~/vikarg/deploy/.env remitente@dominio carpeta-de-salida
// Deja cada correo crudo (.eml) en la carpeta de salida; se leen con cualquier lector de correo o con el módulo email de Python.
import tls from 'node:tls';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const env = readFileSync(process.argv[2], 'utf8');
const url = new URL(env.match(/^SMTP_URL=(.*)$/m)[1].trim().replace(/^["']|["']$/g, ''));
const user = decodeURIComponent(url.username), pass = decodeURIComponent(url.password);
const from = process.argv[3];
const out = process.argv[4];
mkdirSync(out, { recursive: true });

const sock = tls.connect(993, 'imap.gmail.com', { servername: 'imap.gmail.com' });
let buf = Buffer.alloc(0);
const waiters = [];
sock.on('data', (d) => { buf = Buffer.concat([buf, d]); for (const w of [...waiters]) w(); });
const until = (re) => new Promise((res, rej) => {
  const check = () => { const s = buf.toString('latin1'); if (re.test(s)) { waiters.splice(waiters.indexOf(check), 1); const o = buf; buf = Buffer.alloc(0); res(o); } };
  waiters.push(check); check();
  setTimeout(() => rej(new Error('timeout')), 60000);
});
const q = (s) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

await until(/^\* OK/m);
sock.write(`a1 LOGIN ${q(user)} ${q(pass)}\r\n`);
if (!/^a1 OK/m.test((await until(/^a1 (OK|NO|BAD)/m)).toString('latin1'))) throw new Error('login falló');
sock.write('a2 EXAMINE INBOX\r\n'); // EXAMINE: solo lectura
await until(/^a2 (OK|NO|BAD)/m);
sock.write(`a3 UID SEARCH FROM ${q(from)}\r\n`);
const ids = ((await until(/^a3 (OK|NO|BAD)/m)).toString('latin1').match(/^\* SEARCH([^\r\n]*)/m)?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
console.log('Correos:', ids.length);
let n = 4;
for (const id of ids) {
  const tag = `a${n++}`;
  sock.write(`${tag} UID FETCH ${id} BODY.PEEK[]\r\n`);
  const raw = await until(new RegExp(`^${tag} (OK|NO|BAD)`, 'm'));
  const s = raw.toString('latin1');
  const m = s.match(/\{(\d+)\}\r\n/);
  if (!m) continue;
  const start = Buffer.byteLength(s.slice(0, m.index + m[0].length), 'latin1');
  writeFileSync(`${out}/${id}.eml`, raw.subarray(start, start + Number(m[1])));
  console.log('Guardado', `${out}/${id}.eml`);
}
sock.write('z LOGOUT\r\n');
sock.end();
