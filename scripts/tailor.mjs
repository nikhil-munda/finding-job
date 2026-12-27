// Builds one resume PDF and a short note per shortlisted job, and lists them in tracker.csv.
// Only reorders and selects facts from profile/master.json; it never adds new ones.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const me = JSON.parse(readFileSync('profile/master.json', 'utf8'));
const jobs = JSON.parse(readFileSync('jobs/found.json', 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const template = readFileSync('scripts/resume-template.html', 'utf8');
const style = template.match(/<style>.*?<\/style>/s)[0].replace('</style>', '@page{margin:9mm 12mm} body{font-size:8.8pt;line-height:1.28} h1{font-size:17pt} h2{margin:6px 0 3px;font-size:9.5pt} header{margin-bottom:5px;padding-bottom:3px} .item{margin-bottom:3px} ul{margin:1px 0 0} li{margin-bottom:0} p{margin:0 0 1px} .contact,.row .meta{font-size:8.5pt}</style>');

const hits = (text, words) => words.filter((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9+#])`, 'i').test(text)).length;
const rank = (list, textOf, words) => [...list].sort((a, b) => hits(textOf(b), words) - hits(textOf(a), words));

function html(job) {
  const words = job.matched;
  const mine = Object.values(me.skills).flat();
  const top = mine.filter((s) => words.includes(s.toLowerCase())).slice(0, 6);
  const skills = rank(Object.entries(me.skills), ([, v]) => v.join(' '), words)
    .map(([k, v]) => `<p><strong>${esc(k)}:</strong> ${esc(rank(v, (x) => x, words).join(', '))}</p>`).join('');
  const item = (title, meta, sub, bullets) => `<div class="item"><div class="row"><span class="title">${title}</span><span class="meta">${meta}</span></div>${sub ? `<div class="sub">${sub}</div>` : ''}<ul>${bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>`;
  const projects = rank(me.projects, (p) => `${p.stack} ${p.bullets.join(' ')}`, words)
    .map((p) => item(esc(p.name), `<a href="${esc(p.link)}">GitHub</a>`, esc(p.stack), p.bullets)).join('');
  const contact = [`<span>${esc(me.email)}</span>`, `<span>${esc(me.phone)}</span>`, ...me.links.map(([n, u]) => `<span><a href="${esc(u)}">${esc(n)}</a></span>`)].join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(me.name)} - Resume</title>${style}</head><body>
<header><h1>${esc(me.name)}</h1><div class="contact">${contact}</div></header>
<section><h2>Summary</h2><p>${esc(me.summary)}${top.length ? ` Hands-on with ${esc(top.join(', '))}.` : ''}</p></section>
<section class="skills"><h2>Skills</h2>${skills}</section>
<section><h2>Experience</h2>${me.experience.map((x) => item(esc(x.title), esc(x.dates), esc(x.place), x.bullets)).join('')}</section>
<section><h2>Projects</h2>${projects}</section>
<section><h2>Education</h2><div class="item"><div class="row"><span class="title">${esc(me.education.degree)}, ${esc(me.education.school)}</span><span class="meta">${esc(me.education.years)}</span></div><div class="sub">${esc(me.education.coursework)}</div></div></section>
<section><h2>Achievements</h2><ul>${me.achievements.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></section>
</body></html>`;
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const method = (j) => j.applyEmail ? 'Email'
  : /internshala|foundit|naukri|myworkday|eightfold|icims|oraclecloud|joinsuperset|linkedin|himalayas|careersat|successfactors/i.test(j.url) ? 'Needs your login' : 'Web form';

const COLS = ['Date Found', 'Company', 'Role', 'Location', 'Deadline', 'Fit', 'Status', 'Date Applied', 'Link', 'Notes', 'Folder'];
const cell = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const old = existsSync('tracker.csv') ? readFileSync('tracker.csv', 'utf8').trim() : COLS.join(',');
const today = new Date().toISOString().slice(0, 10);
const used = new Set(), rows = [], summary = [];
let failed = 0, long = 0;

jobs.forEach((job, i) => {
  let folder = slug(`${job.company}-${job.title}`).slice(0, 60).replace(/-$/, '') || `job-${i + 1}`;
  while (used.has(folder)) folder = `${folder.slice(0, 55)}-${i + 1}`;
  used.add(folder);
  const dir = `jobs/${folder}`, name = `${me.name.replace(/\s+/g, '_')}_Resume`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${name}.html`, html(job));
  try {
    const out = JSON.parse(execFileSync('node', ['scripts/make-pdf.mjs', `${dir}/${name}.html`]).toString());
    if (out.pages > 1) long++;
  } catch { failed++; }
  writeFileSync(`${dir}/job.md`, `# ${job.title} at ${job.company}\n\nSource: ${job.source}\nLink: ${job.url}\nLocation: ${job.location}\nAsks for: ${job.skills.join(', ') || 'see link'}\nNot on your resume: ${job.missing.join(', ') || 'nothing found'}\n\n${job.desc}\n`);
  const notes = [job.source, method(job), job.stipend, job.flag].filter(Boolean).join('; ');
  summary.push({ n: i + 1, company: job.company, title: job.title, location: job.location, fit: job.fit, url: job.url, deadline: job.deadline || '', method: method(job), stipend: job.stipend || '', flag: job.flag, folder });
  if (!old.includes(job.url)) rows.push([today, job.company, job.title, job.location || '', job.deadline || '', String(job.fit), 'Awaiting confirmation', '', job.url, notes, folder].map(cell).join(','));
});
writeFileSync('tracker.csv', [old, ...rows].join('\n') + '\n');
writeFileSync('jobs/shortlist.json', JSON.stringify(summary, null, 1));
console.log(JSON.stringify({ resumes: jobs.length - failed, failed, overOnePage: long, addedToTracker: rows.length, methods: summary.reduce((o, j) => ((o[j.method] = (o[j.method] || 0) + 1), o), {}), flagged: summary.filter((j) => j.flag).length }));
