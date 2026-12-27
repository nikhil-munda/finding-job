// Renders resume HTML to A4 PDF with the installed Chrome (no puppeteer download).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const input = process.argv[2];
if (!input || !existsSync(input)) {
  console.error('Usage: node scripts/make-pdf.mjs jobs/SLUG/resume.html');
  process.exit(1);
}
const chrome = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => existsSync(p));
if (!chrome) {
  console.error('Chrome not found. Set the CHROME environment variable to its path.');
  process.exit(1);
}
const html = resolve(input);
const pdf = html.replace(/\.html?$/i, '') + '.pdf';
execFileSync(chrome, ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, pathToFileURL(html).href], { stdio: 'ignore', timeout: 60000 });
const pages = (readFileSync(pdf, 'latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
console.log(JSON.stringify({ pdf, pages }));
