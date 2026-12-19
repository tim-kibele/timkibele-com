// Admin-Dienst: Bild- und Soundtest-Uploads und Textänderungen. Ton braucht ffmpeg, Übersetzen Claude Code. Läuft auf dem Homelab, lauscht nur auf 127.0.0.1
// und wird mit `tailscale serve` im Tailnet freigegeben. Die Anmeldung kommt von Tailscale.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { counterpart, fail, readFields, writeFields } from './text.mjs';
import { translate } from './translate.mjs';

const { REPO_DIR, ALLOWED_USER, ALLOWED_IPS = '', SITE_ORIGIN = 'https://www.timkibele.com', PORT = '8787', FFMPEG = 'ffmpeg' } = process.env;
if (!REPO_DIR || !ALLOWED_USER) throw new Error('REPO_DIR und ALLOWED_USER müssen gesetzt sein');
const ips = ALLOWED_IPS.split(',').filter(Boolean);
const run = promisify(execFile);
// REPO_DIR ist ein eigener Klon nur für diesen Dienst: er wird vor jedem Upload hart zurückgesetzt.
const git = (...args) => run('git', ['-C', REPO_DIR, ...args], { timeout: 60_000 });

async function sync() {
  await git('fetch', 'origin', 'main');
  await git('reset', '--hard', 'origin/main');
  await git('clean', '-fd');
}

async function commit(file, message) {
  await git('add', file);
  const { stdout } = await git('status', '--porcelain');
  if (!stdout) return;
  await git('commit', '-m', message.slice(0, 50));
  await git('push', 'origin', 'HEAD:main');
}

const toImage = (input) =>
  sharp(input)
    .rotate() // Ausrichtung aus den EXIF-Daten anwenden, die Metadaten selbst fallen weg
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer()
    .catch(() => { throw fail(415, 'Kein lesbares Bild (JPEG, PNG oder WebP)'); });

// Immer neu als MP3 kodieren, dabei fallen die Metadaten (auch der Standort) weg.
async function toAudio(input) {
  const dir = await mkdtemp(`${tmpdir()}/upload-`);
  try {
    await writeFile(`${dir}/in`, input);
    await run(FFMPEG, [
      '-v', 'error', '-protocol_whitelist', 'file', '-format_whitelist', 'mp3,mov,wav,ogg,matroska,aac,flac',
      '-i', `${dir}/in`, '-vn', '-map_metadata', '-1', '-map_chapters', '-1', '-c:a', 'libmp3lame', '-q:a', '3', `${dir}/out.mp3`,
    ], { timeout: 60_000 }).catch((error) => {
      if (error.code === 'ENOENT') throw fail(500, 'ffmpeg fehlt auf dem Server');
      throw fail(415, 'Keine lesbare Tonaufnahme');
    });
    return await readFile(`${dir}/out.mp3`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const kinds = { image: { extension: 'webp', convert: toImage, label: 'photo' }, audio: { extension: 'mp3', convert: toAudio, label: 'sound' } };

async function publish(kind, slug, id, input) {
  const { extension, convert, label } = kinds[kind];
  const content = await convert(input);
  await sync();
  const page = await readFile(`${REPO_DIR}/src/content/interests/${slug}.md`, 'utf8').catch(() => '');
  // Deaktivierte Seiten bekommen keine Bilder, sie lägen sonst schon im öffentlichen Repo.
  if (!page.includes(`::slot ${kind}:${id} `) || /^active: false$/m.test(page)) throw fail(404, 'Platzhalter nicht gefunden');
  const file = `public/uploads/${slug}-${id}.${extension}`;
  await mkdir(`${REPO_DIR}/public/uploads`, { recursive: true });
  await writeFile(`${REPO_DIR}/${file}`, content);
  await commit(file, `Update ${label} ${slug} ${id}`);
}

let queue = Promise.resolve(); // Alles am Klon nacheinander
function queued(task) {
  const job = queue.then(task);
  queue = job.catch(() => {});
  return job;
}

async function body(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw fail(413, 'Zu groß');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

createServer(async (req, res) => {
  const send = (status, message) => res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(message);
  res.setHeader('Access-Control-Allow-Origin', SITE_ORIGIN);
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET, POST',
      'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Allow-Private-Network': 'true',
    });
    return res.end();
  }
  try {
    const ip = req.headers['x-forwarded-for'];
    if (req.headers['tailscale-user-login'] !== ALLOWED_USER || (ips.length && !ips.includes(ip))) throw fail(403, 'Kein Zugriff');
    if (req.method === 'GET' && req.url === '/status') return send(200, 'ok');
    if (req.method === 'POST' && req.headers.origin !== SITE_ORIGIN) throw fail(403, 'Falsche Herkunft');
    const text = req.url.match(/^\/text\/(interests|projects|pages)\/([A-Za-z0-9-]+)\/(de|en)$/);
    if (text && req.method === 'GET') {
      const fields = await queued(async () => { await sync(); return readFields(REPO_DIR, ...text.slice(1)); });
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(fields));
    }
    if (text && req.method === 'POST') {
      const changes = JSON.parse(await body(req, 200_000));
      await queued(async () => {
        await sync();
        const file = await writeFields(REPO_DIR, text[1], text[2], changes);
        await commit(file, `Update text ${text[2]} ${text[3]}`);
      });
      return send(200, 'ok');
    }
    // Vorschlag für die andere Sprache, gespeichert wird dabei nichts.
    const preview = req.method === 'POST' && req.url.match(/^\/translate\/(interests|projects|pages)\/([A-Za-z0-9-]+)\/(de|en)$/);
    if (preview) {
      const [, kind, id, from] = preview;
      const to = from === 'de' ? 'en' : 'de';
      const changes = JSON.parse(await body(req, 200_000));
      const other = await queued(async () => { await sync(); return readFields(REPO_DIR, kind, id, to); });
      const current = new Map(other.map((f) => [f.key, f.value]));
      const pairs = changes.map((c) => ({ key: counterpart(c.key, from, to), source: c })).filter((p) => current.has(p.key));
      const values = await translate(from, to, pairs.map((p) => ({ previousSource: p.source.old, new: p.source.value, previousTranslation: current.get(p.key) })));
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(pairs.map((p, i) => ({ key: p.key, old: current.get(p.key), value: values[i] }))));
    }
    const upload = req.method === 'POST' && req.url.match(/^\/upload\/(image|audio)\/([a-z0-9-]+)\/([a-z0-9-]+)$/);
    if (!upload) throw fail(404, 'Nicht gefunden');
    const input = await body(req, 25 * 1024 * 1024);
    await queued(() => publish(upload[1], upload[2], upload[3], input));
    send(200, 'ok');
  } catch (error) {
    if (!error.status) console.error(error);
    send(error.status ?? 500, error.status ? error.message : 'Speichern fehlgeschlagen, siehe Log');
  }
}).listen(Number(PORT), '127.0.0.1');
