/**
 * Renders the résumé sources in resumes/src/ to PDF with a headless
 * Chromium browser (Edge or Chrome, whichever is installed).
 *
 *   npm run resume                  -> writes into resumes/ and public/resumes/
 *   npm run resume -- --out <dir>   -> writes only into <dir> (for previews)
 *
 * The served files in public/resumes/ keep their undated names (see
 * docs/CONTENT_GUIDE.md); the copies in resumes/ get a month suffix so the
 * history stays side by side. Prints the page count of each PDF: the layout
 * is meant to fit one page.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const projectRoot = path.resolve(import.meta.dirname, '..');
const srcDir = path.join(projectRoot, 'resumes', 'src');

const SOURCES = [
  { html: 'resume-en.html', served: 'Resume_VictorRamosPasqualini.pdf', dated: (m) => `Resume_VictorRamosPasqualini_${m.en}.pdf` },
  { html: 'curriculo-pt.html', served: 'Curriculo_VictorRamosPasqualini.pdf', dated: (m) => `Curriculo_VictorRamosPasqualini_${m.pt}.pdf` },
];

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

const browser = process.env.CHROME_PATH ?? BROWSERS.find((candidate) => fs.existsSync(candidate));
if (!browser) throw new Error('No Edge/Chrome found; set CHROME_PATH.');

const outIndex = process.argv.indexOf('--out');
const previewDir = outIndex === -1 ? null : path.resolve(process.argv[outIndex + 1]);

const now = new Date();
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const PT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const month = {
  en: `${EN_MONTHS[now.getMonth()]}_${now.getFullYear()}`,
  pt: `${PT_MONTHS[now.getMonth()]}_${now.getFullYear()}`,
};

function render(htmlFile, pdfFile) {
  // Removed first so a stale copy is never reported as fresh: the browser
  // fails silently when the target is open (locked) in a PDF viewer.
  fs.rmSync(pdfFile, { force: true });
  execFileSync(browser, [
    '--headless',
    '--disable-gpu',
    '--no-pdf-header-footer',
    `--print-to-pdf=${pdfFile}`,
    pathToFileURL(path.join(srcDir, htmlFile)).href,
  ], { stdio: 'ignore' });
  if (!fs.existsSync(pdfFile)) throw new Error(`${pdfFile} was not written; is it open in a PDF viewer?`);
  // Chromium keeps the page tree's /Count readable even with compressed object streams.
  const pages = Number(fs.readFileSync(pdfFile, 'latin1').match(/\/Count (\d+)/)?.[1] ?? NaN);
  console.log(`${path.relative(projectRoot, pdfFile)}: ${pages} page(s)`);
}

for (const source of SOURCES) {
  if (previewDir) {
    fs.mkdirSync(previewDir, { recursive: true });
    render(source.html, path.join(previewDir, source.served));
    continue;
  }
  const dated = path.join(projectRoot, 'resumes', source.dated(month));
  render(source.html, dated);
  fs.copyFileSync(dated, path.join(projectRoot, 'public', 'resumes', source.served));
}
