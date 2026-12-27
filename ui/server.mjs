// Local UI for the job hunt. No dependencies. Listens on this computer only.
import { createServer } from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 4321;
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
const COLS = ['Date Found', 'Company', 'Role', 'Location', 'Deadline', 'Fit', 'Status', 'Date Applied', 'Link', 'Notes', 'Folder'];
const STATUSES = ['Found', 'Awaiting confirmation', 'Confirmed', 'Ready to Apply', 'Applied', 'Interview', 'Offer', 'Rejected', 'Skipped'];
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const TRACKER = join(ROOT, 'tracker.csv');
const PREFS = join(ROOT, 'profile', 'preferences.md');
const FIELDS = { year: 'Graduating', looking: 'Looking for', roles: 'Roles', cities: 'Cities', company: 'Company type' };

function parseCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell);
  const [head, ...body] = rows.filter((r) => r.length);
  return head ? body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']))) : [];
}
const readJobs = () => (existsSync(TRACKER) ? parseCsv(readFileSync(TRACKER, 'utf8')) : []);
const csvCell = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const writeJobs = (jobs) =>
  writeFileSync(TRACKER, [COLS, ...jobs.map((j) => COLS.map((c) => j[c] ?? ''))].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');

const filesFor = (slug) => {
  const dir = join(ROOT, 'jobs', slug);
  return SLUG.test(slug) && existsSync(dir) ? readdirSync(dir).filter((f) => /\.(pdf|docx|md|html)$/i.test(f)) : [];
};

function readPrefs() {
  const text = existsSync(PREFS) ? readFileSync(PREFS, 'utf8') : '';
  const out = {};
  for (const [k, label] of Object.entries(FIELDS)) out[k] = text.match(new RegExp(`^- ${label}: (.*)$`, 'm'))?.[1] ?? '';
  out.notes = text.match(/^## Notes\n([\s\S]*)$/m)?.[1].trim() ?? text.match(/^# Still to confirm\n([\s\S]*)$/m)?.[1].trim() ?? '';
  return out;
}
function writePrefs(p) {
  const line = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, 300);
  mkdirSync(dirname(PREFS), { recursive: true });
  writeFileSync(PREFS, `# Preferences\n${Object.entries(FIELDS).map(([k, l]) => `- ${l}: ${line(p[k])}`).join('\n')}\n\n## Notes\n${String(p.notes ?? '').slice(0, 3000)}\n`);
}

// One Claude run at a time. It uses the permissions you have set yourself.
let run = { running: false, command: null, output: '' };
function startRun(command) {
  run = { running: true, command, output: '' };
  const child = spawn('claude', ['-p', `/job ${command}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const add = (d) => { run.output = (run.output + d).slice(-20000); };
  child.stdout.on('data', add);
  child.stderr.on('data', add);
  const timer = setTimeout(() => child.kill(), 20 * 60 * 1000);
  child.on('error', (e) => add(`Could not start Claude Code: ${e.message}`));
  child.on('close', () => { clearTimeout(timer); run.running = false; });
}

const body = (req, limit) => new Promise((ok, bad) => {
  const chunks = [];
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size > limit) { bad(new Error('File too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => ok(Buffer.concat(chunks)));
  req.on('error', bad);
});
const send = (res, code, data, type = 'application/json', extra = {}) => {
  res.writeHead(code, { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...extra });
  res.end(type === 'application/json' ? JSON.stringify(data) : data);
};

async function handle(req, res) {
  if (!HOSTS.includes(req.headers.host)) return send(res, 403, { error: 'Forbidden' });
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;

  if (req.method === 'GET') {
    if (path === '/') return send(res, 200, readFileSync(join(ROOT, 'ui', 'index.html')), 'text/html; charset=utf-8');
    if (path === '/api/state') {
      return send(res, 200, {
        jobs: readJobs().map((j) => ({ ...j, files: filesFor(j.Folder) })),
        statuses: STATUSES, prefs: readPrefs(), hasResume: existsSync(join(ROOT, 'profile', 'resume.pdf')), run,
      });
    }
    if (path === '/file') {
      const slug = url.searchParams.get('job') ?? '', name = url.searchParams.get('name') ?? '';
      if (!filesFor(slug).includes(name)) return send(res, 404, { error: 'Not found' });
      const type = { '.pdf': 'application/pdf', '.md': 'text/plain; charset=utf-8', '.html': 'text/plain; charset=utf-8' }[extname(name).toLowerCase()] ?? 'application/octet-stream';
      const file = join(ROOT, 'jobs', slug, name);
      return send(res, 200, readFileSync(file), type, type === 'application/octet-stream' ? { 'content-disposition': `attachment; filename="${encodeURIComponent(name)}"` } : {});
    }
    return send(res, 404, { error: 'Not found' });
  }

  // Changes must come from this page, not from another website you have open.
  if (req.method !== 'POST' || req.headers['x-job-ui'] !== '1') return send(res, 403, { error: 'Forbidden' });

  if (path === '/api/resume') {
    const data = await body(req, 5 * 1024 * 1024);
    if (data.subarray(0, 5).toString() !== '%PDF-') return send(res, 400, { error: 'Upload a PDF file' });
    mkdirSync(join(ROOT, 'profile'), { recursive: true });
    writeFileSync(join(ROOT, 'profile', 'resume.pdf'), data);
    return send(res, 200, { ok: true });
  }

  const input = JSON.parse((await body(req, 100_000)).toString() || '{}');
  if (path === '/api/prefs') { writePrefs(input); return send(res, 200, { ok: true }); }
  if (path === '/api/status') {
    const jobs = readJobs(), job = jobs.find((j) => j.Folder === input.folder);
    if (!job || !STATUSES.includes(input.status)) return send(res, 400, { error: 'Unknown job or status' });
    job.Status = input.status;
    if (input.status === 'Applied' && !job['Date Applied']) job['Date Applied'] = new Date().toISOString().slice(0, 10);
    writeJobs(jobs);
    return send(res, 200, { ok: true });
  }
  if (path === '/api/check') {
    const job = readJobs().find((j) => j.Folder === input.folder);
    if (!job || !/^https:\/\//.test(job.Link)) return send(res, 400, { error: 'No link for this job' });
    return execFile('node', ['scripts/check-posting.mjs', '--url', job.Link], { cwd: ROOT, timeout: 60000, maxBuffer: 4e6 }, (err, out) => {
      let r = {};
      try { r = JSON.parse(out); } catch {}
      const message = r.found ? `Open: ${r.title}` : r.error || err ? 'Cannot check this site automatically. Open the link.' : 'Not found on the job board. It may be closed.';
      send(res, 200, { message });
    });
  }
  if (path === '/api/run') {
    if (run.running) return send(res, 409, { error: 'Something is already running' });
    const { action, folder } = input;
    if (['find', 'auto', 'status'].includes(action)) startRun(action);
    else if (['apply', 'prep'].includes(action) && SLUG.test(folder ?? '')) startRun(`${action} ${folder}`);
    else return send(res, 400, { error: 'Unknown action' });
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'Not found' });
}

createServer((req, res) => handle(req, res).catch((e) => send(res, 400, { error: e.message })))
  .listen(PORT, '127.0.0.1', () => console.log(`Job hunt UI: http://localhost:${PORT}`));
