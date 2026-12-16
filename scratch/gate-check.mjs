// Local gate checker for token-radar-01: verifies all 7 official gate rows + 2x determinism.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { buildDossier, PLAIN_NAME } from '../vendor/makefun-board.ts';

const ROOT = process.cwd();
const INPUT = join(ROOT, 'kit', 'input', 'snapshot.json');
const OUT1 = join(ROOT, 'out');
const OUT2 = join(ROOT, 'out2');

const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_MAX_BYTES = 524_288;
const DOSSIER_MAX_BYTES = 1_572_864; // 1.5 MiB gate cap
const BOARD_MAX_BYTES = 8 * 1024 * 1024;
const DASH_MAX_FILES = 400;
const DASH_MAX_BYTES = 4 * 1024 * 1024;

function readImageDims(buf) {
  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width@16, height@20 (big-endian uint32)
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { type: 'PNG', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG: FF D8 FF ... scan SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      while (i < buf.length && buf[i] === 0xff) i++;
      if (i >= buf.length) break;
      const marker = buf[i++];
      if (marker === 0xd9 || marker === 0xda) break;
      const len = buf.readUInt16BE(i);
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
        const height = buf.readUInt16BE(i + 3);
        const width = buf.readUInt16BE(i + 5);
        return { type: 'JPEG', width, height };
      }
      i += len;
    }
  }
  return null;
}

function walkFiles(dir, base = dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const full = join(dir, e.name);
    const rel = relative(base, full);
    if (e.isDirectory()) {
      if (e.name.startsWith('.')) throw new Error(`dot-directory forbidden: ${rel}`);
      out.push(...walkFiles(full, base));
    } else if (e.isFile()) {
      out.push({ rel, full, name: e.name, size: lstatSync(full).size });
    } else {
      throw new Error(`non-regular entry forbidden: ${rel}`);
    }
  }
  return out;
}

function checkNoNetworkRefs(dashFiles) {
  const URL_RE = /https?:\/\//i;
  for (const f of dashFiles) {
    const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase();
    const txt = readFileSync(f.full, 'utf8');
    if (ext === '.css') {
      const noComments = txt.replace(/\/\*[\s\S]*?\*\//g, '');
      if (URL_RE.test(noComments)) return `CSS contains http(s):// in ${f.rel}`;
    } else if (ext === '.html') {
      // Check HTML attributes (quoted or unquoted) and <style> bodies and inline <script> imports
      const attrMatches = txt.match(/<[^>]+>/g) || [];
      for (const tag of attrMatches) {
        if (/\s[a-zA-Z0-9_-]+\s*=\s*(?:"[^"]*https?:\/\/[^"]*"|'[^']*https?:\/\/[^']*'|[^\s>]*https?:\/\/[^\s>]*)/i.test(tag)) {
          return `HTML attribute contains http(s):// in ${f.rel}: ${tag.slice(0, 80)}`;
        }
      }
      const styleBodies = txt.match(/<style\b[^>]*>([\s\S]*?)<\/style>/gi) || [];
      for (const sb of styleBodies) {
        if (URL_RE.test(sb)) return `HTML <style> body contains http(s):// in ${f.rel}`;
      }
    } else if (ext === '.js' || ext === '.mjs') {
      if (/(?:import|export)\s+[\s\S]*?from\s*['"]https?:\/\//i.test(txt) ||
          /import\s*\(\s*['"]https?:\/\//i.test(txt) ||
          /require\s*\(\s*['"]https?:\/\//i.test(txt)) {
        return `JS import/require contains http(s):// in ${f.rel}`;
      }
    }
  }
  return null;
}

function runMain(outDir) {
  rmSync(outDir, { recursive: true, force: true });
  execFileSync(process.execPath, [join(ROOT, 'main.ts'), '--input', INPUT], {
    env: { ...process.env, MAKEFUN_OUTPUT_DIR: outDir },
    stdio: 'inherit',
  });
}

function compareTreesByteForByte(dirA, dirB) {
  const filesA = walkFiles(dirA);
  const filesB = walkFiles(dirB);
  if (filesA.length !== filesB.length) return `file count mismatch: ${filesA.length} vs ${filesB.length}`;
  for (let i = 0; i < filesA.length; i++) {
    if (filesA[i].rel !== filesB[i].rel) return `file list mismatch: ${filesA[i].rel} vs ${filesB[i].rel}`;
    const a = readFileSync(filesA[i].full);
    const b = readFileSync(filesB[i].full);
    if (!a.equals(b)) return `bytes differ in ${filesA[i].rel}`;
  }
  return null;
}

const results = [];
function record(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name.padEnd(18)} ${detail}`);
}

console.log('--- Running main.ts twice for determinism ---');
runMain(OUT1);
runMain(OUT2);

const diffErr = compareTreesByteForByte(OUT1, OUT2);
record('determinism_2x', diffErr === null, diffErr ?? 'out/ and out2/ are byte-for-byte identical');

const snapshot = JSON.parse(readFileSync(INPUT, 'utf8'));
const snapSlugs = new Set(snapshot.protocols.map((p) => p.slug));

// 1. dashboard_files
try {
  const dFiles = walkFiles(join(OUT1, 'dashboard'));
  const totalBytes = dFiles.reduce((s, f) => s + f.size, 0);
  const hasIndex = dFiles.some((f) => f.rel === 'index.html');
  const hasCss = dFiles.some((f) => f.name.endsWith('.css'));
  const hasJs = dFiles.some((f) => f.name.endsWith('.js'));
  const badName = dFiles.find((f) => !PLAIN_NAME.test(f.name));
  const netErr = checkNoNetworkRefs(dFiles);
  const ok = hasIndex && hasCss && hasJs && !badName && dFiles.length <= DASH_MAX_FILES && totalBytes <= DASH_MAX_BYTES && netErr === null;
  record(
    'dashboard_files',
    ok,
    netErr ?? (badName ? `bad name ${badName.rel}` : `${dFiles.length} files, ${totalBytes} bytes (text cap 65536)`),
  );
} catch (err) {
  record('dashboard_files', false, String(err));
}

// 2-5. board_file, sorted_by_value, coverage, farm_steps
const boardPath = join(OUT1, 'board.json');
const boardBytes = lstatSync(boardPath).size;
const boardRaw = JSON.parse(readFileSync(boardPath, 'utf8'));
const rows = Array.isArray(boardRaw) ? boardRaw : boardRaw.rows;

let boardErr = null;
if (!Array.isArray(rows) || rows.length < 100 || rows.length > 4000) boardErr = `row count ${rows?.length} not in 100..4000`;
else if (boardBytes > BOARD_MAX_BYTES) boardErr = `board.json ${boardBytes} > 8 MiB`;
const seen = new Set();
for (const r of rows || []) {
  if (!snapSlugs.has(r.slug)) { boardErr = `invented slug ${r.slug}`; break; }
  if (seen.has(r.slug)) { boardErr = `duplicate slug ${r.slug}`; break; }
  seen.add(r.slug);
  if (typeof r.name !== 'string' || r.name.length === 0) { boardErr = `empty name on ${r.slug}`; break; }
  if (!Number.isSafeInteger(r.rank) || r.rank <= 0) { boardErr = `bad rank on ${r.slug}`; break; }
  if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) {
    boardErr = `bad implied_value_usd on ${r.slug}`; break;
  }
}
record('board_file', boardErr === null, boardErr ?? `${rows.length} rows, ${boardBytes} bytes`);

let sortErr = null;
const byRank = [...rows].sort((a, b) => a.rank - b.rank);
for (let i = 0; i < byRank.length; i++) {
  if (byRank[i].rank !== i + 1) { sortErr = `missing rank ${i + 1}`; break; }
  if (i > 0 && byRank[i].implied_value_usd > byRank[i - 1].implied_value_usd) {
    sortErr = `value rises at rank ${byRank[i].rank}`; break;
  }
}
if (!sortErr && byRank.length >= 2 && byRank[0].implied_value_usd === byRank[byRank.length - 1].implied_value_usd) {
  sortErr = 'all implied_value_usd equal';
}
record('sorted_by_value', sortErr === null, sortErr ?? `ranks 1..${byRank.length}, non-increasing ($${byRank[0].implied_value_usd.toLocaleString('en-US')} -> $${byRank[byRank.length - 1].implied_value_usd.toLocaleString('en-US')})`);

const missingWatch = snapshot.watchlist.filter((s) => !seen.has(s));
record('coverage', missingWatch.length === 0, missingWatch.length === 0 ? `${snapshot.watchlist.length}/${snapshot.watchlist.length} watchlist covered (+${rows.length - snapshot.watchlist.length} outside)` : `missing ${missingWatch.join(', ')}`);

let stepErr = null;
let minLen = Infinity, maxLen = 0, minCnt = Infinity, maxCnt = 0;
for (const r of rows) {
  if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) {
    stepErr = `${r.slug} has ${r.farm_steps?.length} steps`; break;
  }
  minCnt = Math.min(minCnt, r.farm_steps.length);
  maxCnt = Math.max(maxCnt, r.farm_steps.length);
  for (const s of r.farm_steps) {
    const len = typeof s === 'string' ? s.trim().length : -1;
    minLen = Math.min(minLen, len);
    maxLen = Math.max(maxLen, len);
    if (len < 20 || len > 600) { stepErr = `${r.slug} step len=${len}`; break; }
  }
  if (stepErr) break;
}
record('farm_steps', stepErr === null, stepErr ?? `${minCnt}..${maxCnt} steps/row, trimmed len ${minLen}..${maxLen} chars`);

// 6. screenshots
try {
  const sDir = join(OUT1, 'screenshots');
  const names = readdirSync(sDir).filter((n) => !n.startsWith('.')).sort();
  let sErr = null;
  const info = [];
  if (names.length < 3 || names.length > 4) sErr = `expected 3..4 screenshots, found ${names.length}`;
  for (const n of names) {
    if (!PLAIN_NAME.test(n)) { sErr = `bad filename ${n}`; break; }
    const buf = readFileSync(join(sDir, n));
    if (buf.length > SCREENSHOT_MAX_BYTES) { sErr = `${n} is ${buf.length} bytes > 512 KiB`; break; }
    const dims = readImageDims(buf);
    if (!dims) { sErr = `${n} is not valid PNG/JPEG`; break; }
    const longSide = Math.max(dims.width, dims.height);
    const shortSide = Math.min(dims.width, dims.height);
    if (longSide > 1440 || shortSide < 800) { sErr = `${n} dims ${dims.width}x${dims.height} out of bounds`; break; }
    info.push(`${n}(${dims.type} ${dims.width}x${dims.height} ${(buf.length / 1024).toFixed(1)}KB)`);
  }
  record('screenshots', sErr === null, sErr ?? info.join(', '));
} catch (err) {
  record('screenshots', false, String(err));
}

// 7. dossier_matches + text_uncut
try {
  const disk = readFileSync(join(OUT1, 'dossier.json'));
  const rebuilt = Buffer.from(buildDossier(OUT1, { text_max_bytes: TEXT_MAX_BYTES }));
  const exact = disk.equals(rebuilt);
  const parsed = JSON.parse(disk.toString('utf8'));
  const cut = parsed.text.includes('[Cut at ');
  const textBytes = Buffer.byteLength(parsed.text, 'utf8');
  const ok = exact && disk.length <= DOSSIER_MAX_BYTES;
  record(
    'dossier_matches',
    ok,
    `${disk.length} bytes (${(disk.length / 1024).toFixed(1)} KiB / 1536 KiB), byte-identical=${exact}, textBytes=${textBytes}/65536`,
  );
  record(
    'text_uncut',
    !cut && textBytes <= TEXT_MAX_BYTES,
    cut ? 'FAIL: dossier text was truncated ([Cut at ...])' : `100% uncut (${textBytes} / 65536 bytes, ${65536 - textBytes} bytes headroom)`,
  );
} catch (err) {
  record('dossier_matches', false, String(err));
  record('text_uncut', false, String(err));
}

const failed = results.filter((r) => !r.pass);
if (failed.length > 0) {
  console.error(`\nGATE FAILED (${failed.length} issue(s))`);
  process.exit(1);
}
console.log('\nALL GATE CHECKS PASSED');
