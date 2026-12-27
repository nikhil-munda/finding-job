// Pulls openings from several public sources, filters for eligibility and ranks by keyword match.
// Usage: node scripts/find-jobs.mjs [--limit 50]   ->  writes jobs/found.json
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const limit = Number(process.argv[process.argv.indexOf('--limit') + 1]) || 50;
const me = JSON.parse(readFileSync('profile/master.json', 'utf8'));
const year = Number(me.graduationYear);
const SKILLS = me.keywords.map((k) => k.toLowerCase());
const now = Date.now();

const strip = (h) => String(h || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const failures = {};
const get = async (url, as = 'json') => {
  let why = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(45000), headers: { 'user-agent': 'job-finder/1.0' } });
      if (r.ok) return await r[as]();
      why = `HTTP ${r.status}`;
      if (r.status !== 429 && r.status < 500) break;
    } catch (e) { why = e.cause?.code || e.name; }
    await new Promise((ok) => setTimeout(ok, 1500 * (attempt + 1)));
  }
  const key = `${new URL(url).hostname} ${why}`;
  failures[key] = (failures[key] || 0) + 1;
  return null;
};
const nextData = (html) => {
  const m = html?.match(/id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
  return m ? JSON.parse(m[1]).props.pageProps : null;
};
const pool = async (items, fn, n = 8) => {
  const out = [];
  for (let i = 0; i < items.length; i += n) out.push(...(await Promise.all(items.slice(i, i + n).map(fn))));
  return out;
};

const TECH = /software|developer|engineer|sde\b|full[- ]?stack|back[- ]?end|front[- ]?end|\bai\b|\bml\b|machine learning|data scien|programmer|web dev/i;
const SENIOR = /\b(senior|sr\.?|staff|principal|lead|manager|director|architect|head|ii|iii|iv)\b/i;
const OFF = /\bph\.? ?d\b|sales|marketing|mechanical|electrical|civil|hardware|silicon|support engineer|solutions engineer|business|content|video|wordpress|hr\b/i;
const EARLY = /\bintern(ship)?\b|graduate|new grad|university|campus|fresher|trainee|apprentice|early career/i;
const INDIA = /india|bengaluru|bangalore|hyderabad|pune|gurugram|gurgaon|noida|delhi|mumbai|chennai|kolkata|ahmedabad|jaipur|indore|kochi/i;

// ---- sources ----
async function careersat() {
  const page = nextData(await get(`https://careersat.tech/jobs/batch/${year}`, 'text'));
  if (!page) return [];
  const slugs = [...new Set([...page.cards, ...page.listed].map((c) => c.slug))];
  const jobs = await pool(slugs, async (slug) => {
    const j = nextData(await get(`https://careersat.tech/jobs/${slug}`, 'text'))?.job;
    if (!j || j.isExpired || (j.validThrough && Date.parse(j.validThrough) < now)) return null;
    if (j.batch?.length && !j.batch.includes(year)) return null;
    return {
      source: 'CareersAt', company: j.companyName, title: j.title, location: (j.jobLocation || []).map((l) => l.city).join(', ') || j.workMode,
      url: j.applyLink || `https://careersat.tech/jobs/${slug}`, posted: j.datePosted?.slice(0, 10), deadline: j.validThrough?.slice(0, 10),
      skills: j.requiredSkills || [], desc: strip(j.jobDescription?.html), batchOk: true, inIndia: true, minExp: j.experience?.min || 0,
    };
  });
  return jobs.filter(Boolean);
}

const BOARDS = {
  greenhouse: ['enterpret', 'agoda', 'hackerrank', 'zscaler', 'postman', 'druva', 'groww', 'phonepe', 'inmobi', 'sumologic', 'rubrik', 'mongodb', 'databricks', 'coinbase', 'stripe', 'airbnb', 'twilio', 'okta', 'cloudflare', 'gitlab', 'elastic', 'nutanix', 'commvault', 'slice', 'highradius', 'observeai', 'mindtickle', 'tekion', 'vimeo', 'towerresearchcapital', 'graviton', 'samsara', 'confluent', 'thoughtworks', 'mdbgeneralreferrals', 'graphcore-early-careers', 'newrelic', 'netskope', 'purestorage', 'toast'],
  lever: ['weekdayworks', 'Wayground', 'ion', 'cred', 'meesho', 'mindtickle', 'hevodata', 'acceldata', 'merklescience', 'acronaviation', 'paytm', 'fampay', 'dreamsports', 'zeta', 'upstox', 'porter', 'spotify', 'palantir', 'freshworks', 'netomi', 'jumpcloud', 'highspot'],
  ashby: ['interview-kickstart', 'Meraki-Labs', 'aiprise', 'atlan', 'sarvam', 'composio', 'emergent', 'nurix', 'supabase', 'posthog', 'deel', 'n8n', 'openai', 'notion', 'ramp', 'confluent', 'sprinto', 'docker', 'linear', 'vercel'],
};
const BOARD = {
  greenhouse: async (s) => ((await get(`https://boards-api.greenhouse.io/v1/boards/${s}/jobs?content=true`))?.jobs || []).map((j) => ({
    company: j.company_name || s, title: j.title, location: j.location?.name, url: j.absolute_url, posted: (j.first_published || j.updated_at)?.slice(0, 10), desc: strip(j.content) })),
  lever: async (s) => ((await get(`https://api.lever.co/v0/postings/${s}?mode=json`)) || []).map((j) => ({
    company: s, title: j.text, location: (j.categories?.allLocations || [j.categories?.location]).join(', '), url: j.hostedUrl,
    posted: new Date(j.createdAt).toISOString().slice(0, 10), desc: [j.descriptionPlain, ...(j.lists || []).map((l) => strip(l.content))].join(' ') })),
  ashby: async (s) => ((await get(`https://api.ashbyhq.com/posting-api/job-board/${s}`))?.jobs || []).filter((j) => j.isListed !== false).map((j) => ({
    company: s, title: j.title, location: [j.location, ...(j.secondaryLocations || []).map((l) => l.location), j.isRemote ? 'Remote' : ''].join(', '),
    url: j.jobUrl, posted: j.publishedAt?.slice(0, 10), desc: j.descriptionPlain || '' })),
};
const boards = (kind) => pool(BOARDS[kind], async (s) => (await BOARD[kind](s)).map((j) => ({
  ...j, source: kind[0].toUpperCase() + kind.slice(1), skills: [], inIndia: INDIA.test(j.location || ''), needsEarly: true }))).then((a) => a.flat());

async function internshala() {
  const cats = ['software-development', 'backend-development', 'full-stack-development', 'python-django', 'machine-learning', 'artificial-intelligence-ai', 'node-js-development', 'web-development'];
  const pages = await pool(cats, (c) => get(`https://internshala.com/internships/${c}-internship/`, 'text'), 4);
  return pages.flatMap((h) => (h || '').split(/(?=id="individual_internship_\d+")/).slice(1)).map((b) => {
    const pick = (re) => strip(b.match(re)?.[1]);
    const href = b.match(/class="job-title-href"[^>]*href="([^"]+)"/)?.[1];
    const stipend = pick(/class='stipend'>(.*?)<\/span>/s);
    return href && !/unpaid/i.test(stipend) && { source: 'Internshala', company: pick(/class="company-name">(.*?)<\/p>/s), title: `${pick(/class="job-title-href"[^>]*>(.*?)<\/a>/s)} Intern`,
      location: pick(/class="row-1-item locations">.*?<span>(.*?)<\/span>/s), url: `https://internshala.com${href}`, stipend,
      skills: [...b.matchAll(/<div class='job_skill'>(.*?)<\/div>/g)].map((m) => strip(m[1])), desc: pick(/<div class="text">(.*?)<\/div>/s), inIndia: true, batchOk: true };
  }).filter(Boolean);
}

async function remoteBoards() {
  const [remotive, jobicy, himalayas, arbeit] = await Promise.all([
    get('https://remotive.com/api/remote-jobs?category=software-dev'), get('https://jobicy.com/api/v2/remote-jobs?count=100&industry=dev'),
    get('https://himalayas.app/jobs/api?limit=100'), get('https://www.arbeitnow.com/api/job-board-api')]);
  const open = /india|worldwide|anywhere|asia|apac|global/i;
  return [
    ...(remotive?.jobs || []).map((j) => ({ source: 'Remotive', company: j.company_name, title: j.title, location: j.candidate_required_location, url: j.url, posted: j.publication_date?.slice(0, 10), desc: strip(j.description) })),
    ...(jobicy?.jobs || []).map((j) => ({ source: 'Jobicy', company: j.companyName, title: j.jobTitle, location: j.jobGeo, url: j.url, posted: j.pubDate?.slice(0, 10), desc: strip(j.jobDescription) })),
    ...(himalayas?.jobs || []).map((j) => ({ source: 'Himalayas', company: j.companyName, title: j.title, location: (j.locationRestrictions || []).map((l) => l.name || l).join(', ') || 'Worldwide', url: j.applicationLink, desc: strip(j.description) })),
    ...(arbeit?.data || []).filter((j) => j.remote).map((j) => ({ source: 'Arbeitnow', company: j.company_name, title: j.title, location: j.location, url: j.url, desc: strip(j.description) })),
  ].map((j) => ({ ...j, skills: [], inIndia: open.test(j.location || ''), needsEarly: true }));
}

// ---- filter and rank ----
function eligible(j) {
  if (!j.url?.startsWith('https://') || !j.title || !j.company) return false;
  if (!TECH.test(j.title) || SENIOR.test(j.title) || OFF.test(j.title) || !j.inIndia) return false;
  if (j.needsEarly && !EARLY.test(j.title)) return false;
  if ((j.minExp || 0) >= 2) return false;
  if (/\b([2-9]|1\d)\s*(\+|to\s*\d+|-\s*\d+)?\s*years?[^.]{0,40}experience/i.test(j.desc) && !EARLY.test(j.title)) return false;
  if (j.posted && now - Date.parse(j.posted) > 100 * 864e5) return false;
  const years = [...`${j.title} ${j.desc}`.matchAll(/(?:batch(?:es)?(?: of)?|graduat\w+(?: in| by)?|class of)\D{0,20}(20\d\d)(?:\s*(?:\/|,|or|and|&|-|to)\s*(20\d\d))?/gi)].flatMap((m) => [m[1], m[2]]).filter(Boolean).map(Number);
  return j.batchOk || !years.length || years.some((y) => y >= year);
}
const has = (text, k) => new RegExp(`(^|[^a-z0-9+])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9+#])`, 'i').test(text);
function score(j) {
  const text = `${j.title} ${j.skills.join(' ')} ${j.desc}`;
  const matched = SKILLS.filter((k) => has(text, k));
  const asked = j.skills.map((s) => s.toLowerCase());
  const missing = asked.filter((s) => !SKILLS.some((k) => s.includes(k) || k.includes(s)));
  const coverage = asked.length ? (asked.length - missing.length) / asked.length : Math.min(matched.length / 6, 1);
  const role = /\bai\b|llm|agent|back[- ]?end|full[- ]?stack|machine learning|software|sde/i.test(j.title) ? 1 : 0.5;
  const fit = Math.round(30 + 45 * coverage + 15 * role + (EARLY.test(j.title) || j.batchOk ? 8 : 0));
  const money = Number(String(j.stipend || '').replace(/,/g, '').match(/\d+/)?.[0] || 0);
  const flag = !j.stipend ? '' : !j.stipend.includes('\u20b9') ? 'Stipend not in rupees: check the company' : money < 10000 ? 'Low stipend' : '';
  // Short skill lists make a match look better than it is, so cap those.
  const cap = asked.length && asked.length < 4 ? 78 : 95;
  return { ...j, flag, matched, missing: missing.slice(0, 6), fit: Math.min(fit, cap) - (flag ? 15 : 0), applyEmail: j.desc.match(/(?:send|email|mail|share)[^.]{0,80}?([\w.+-]+@[\w-]+\.[\w.]+[a-z])/i)?.[1] || '' };
}

const lists = await Promise.all([careersat(), boards('greenhouse'), boards('lever'), boards('ashby'), internshala(), remoteBoards()]);
const all = lists.flat();
let skipped = [];
try { skipped = readFileSync('tracker.csv', 'utf8').split('\n').filter((l) => l.includes(',Skipped,')).map((l) => l.split(',')[1].toLowerCase()); } catch {}
const seen = new Set(), perCompany = {};
const ranked = all.filter(eligible).filter((j) => !skipped.includes(j.company.toLowerCase())).map(score).filter((j) => j.matched.length || j.skills.length).sort((a, b) => b.fit - a.fit).filter((j) => {
  const c = j.company.toLowerCase().replace(/[^a-z0-9]/g, ''), key = c + j.title.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (seen.has(key) || seen.has(j.url) || (perCompany[c] || 0) >= 3) return false;
  seen.add(key).add(j.url); perCompany[c] = (perCompany[c] || 0) + 1;
  return true;
});
console.error('could not read:', JSON.stringify(failures));
const tally = (a) => a.reduce((o, j) => ((o[j.source] = (o[j.source] || 0) + 1), o), {});
mkdirSync('jobs', { recursive: true });
writeFileSync('jobs/found.json', JSON.stringify(ranked.slice(0, limit), null, 2));
console.log(JSON.stringify({ fetched: tally(all), eligible: tally(ranked), saved: Math.min(limit, ranked.length), inShortlist: tally(ranked.slice(0, limit)) }));
