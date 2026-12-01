// make.fun token-radar-01 entrypoint (Node 22, standard library only, no network).
// Reads /input/snapshot.json (or --input <file|dir>), executes dashboard/a-model.js via node:vm
// so the CLI and browser share one exact model file, writes board.json, data.js, copies
// dashboard/ and screenshots/ into /output (or MAKEFUN_OUTPUT_DIR), and seals dossier.json last.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildDossier } from './vendor/makefun-board.ts';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  implied_value_usd: number;
  farm_steps: string[];
  [key: string]: unknown;
}

interface RadarResult {
  meta: {
    model_version: string;
    as_of: string;
    board_size: number;
    total_tvl_usd: number;
    total_implied_usd: number;
    checksum: string;
    verdicts: { FARM: number; MARGINAL: number; SKIP: number };
  };
  ledger: {
    total: number;
    accounted: number;
    counts: Record<string, number>;
    watchlist_reproduced: number;
    watchlist_total: number;
    watchlist_missed: string[];
  };
  parent_discount: {
    multi_families: number;
    multi_products: number;
    mean_family_size: number;
    multiplier: number;
  };
  value_summary: Record<string, unknown>;
  odds_summary: Record<string, unknown>;
  calibration: Record<string, unknown>;
  rows: BoardRow[];
}

function readArg(name: string, fallback: string): string {
  const flag = `--${name}`;
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1]!;
  const prefix = `${flag}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit === undefined ? fallback : hit.slice(prefix.length);
}

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Record<string, unknown>;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('snapshot.json must be a JSON object');
  }
  if (typeof raw.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.as_of)) {
    throw new Error('snapshot.json missing valid as_of date');
  }
  if (typeof raw.source !== 'string') throw new Error('snapshot.json missing source');
  if (typeof raw.floor_usd !== 'number' || !Number.isSafeInteger(raw.floor_usd) || raw.floor_usd <= 0) {
    throw new Error('snapshot.json missing valid floor_usd');
  }
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot.json missing protocols or watchlist arrays');
  }
  const protocols: SnapshotProtocol[] = raw.protocols.map((entry, i) => {
    const p = entry as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number') {
      throw new Error(`protocol[${i}] missing slug, name, or tvl_usd`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: raw.as_of,
    source: raw.source,
    floor_usd: raw.floor_usd,
    protocols,
    watchlist: raw.watchlist.filter((s): s is string => typeof s === 'string'),
  };
}

function loadSharedModel(modelPath: string): { computeRadar: (s: Snapshot) => RadarResult } {
  const source = readFileSync(modelPath, 'utf8');
  const sandbox: Record<string, unknown> = { Math, Date, Number, String, Array, Object, Set, RegExp, JSON };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'dashboard/a-model.js' });
  const mod = sandbox.TokenRadarModel as { computeRadar?: (s: Snapshot) => RadarResult } | undefined;
  if (!mod || typeof mod.computeRadar !== 'function') {
    throw new Error('dashboard/a-model.js did not export TokenRadarModel.computeRadar');
  }
  return { computeRadar: mod.computeRadar };
}

function validateBoard(rows: BoardRow[], snapshot: Snapshot): void {
  if (rows.length < 100 || rows.length > 4000) {
    throw new Error(`board rows must be 100..4000, got ${rows.length}`);
  }
  const snapSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (!snapSlugs.has(r.slug)) throw new Error(`unknown slug: ${r.slug}`);
    if (seen.has(r.slug)) throw new Error(`duplicate slug: ${r.slug}`);
    seen.add(r.slug);
    if (r.rank !== i + 1) throw new Error(`rank mismatch at index ${i}: got ${r.rank}`);
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) {
      throw new Error(`invalid implied_value_usd on ${r.slug}: ${r.implied_value_usd}`);
    }
    if (i > 0 && r.implied_value_usd > rows[i - 1]!.implied_value_usd) {
      throw new Error(`non-monotonic implied_value_usd at rank ${r.rank} (${r.slug})`);
    }
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      throw new Error(`farm_steps count invalid on ${r.slug}`);
    }
    for (const step of r.farm_steps) {
      const trimmed = typeof step === 'string' ? step.trim() : '';
      if (trimmed.length < 20 || trimmed.length > 600) {
        throw new Error(`farm_step length ${trimmed.length} out of 20..600 on ${r.slug}`);
      }
    }
  }
  if (rows[0]!.implied_value_usd === rows[rows.length - 1]!.implied_value_usd) {
    throw new Error('all implied_value_usd values are equal');
  }
  for (const w of snapshot.watchlist) {
    if (!seen.has(w)) throw new Error(`watchlist slug missing from board: ${w}`);
  }
}

function copyTree(srcDir: string, dstDir: string): string[] {
  if (!existsSync(srcDir)) return [];
  if (existsSync(dstDir)) rmSync(dstDir, { recursive: true, force: true });
  mkdirSync(dstDir, { recursive: true });
  const copied: string[] = [];
  const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) => byCodeUnit(a.name, b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const src = join(srcDir, entry.name);
    const dst = join(dstDir, entry.name);
    if (entry.isDirectory()) {
      for (const child of copyTree(src, dst)) copied.push(`${entry.name}/${child}`);
    } else if (entry.isFile()) {
      copyFileSync(src, dst);
      copied.push(entry.name);
    }
  }
  return copied;
}

function main(): void {
  const inputArg = readArg('input', '/input');
  const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
  if (!existsSync(inputFile)) {
    process.stderr.write(`token-radar: snapshot not found at ${inputFile}\n`);
    process.exit(2);
  }
  const outDir = readArg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
  const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));

  const { computeRadar } = loadSharedModel(join(HERE, 'dashboard', 'a-model.js'));
  const radar = computeRadar(snapshot);
  validateBoard(radar.rows, snapshot);

  mkdirSync(outDir, { recursive: true });

  // Write board.json with deterministic formatting.
  writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: radar.rows })}\n`, 'utf8');

  // Write data.js beside dashboard/ (outside dashboard/ so it does not consume the 64 KB source cap).
  // Carries raw snapshot so the browser recomputes every row via dashboard/model.js, plus main.ts seal.
  const seal = {
    checksum: radar.meta.checksum,
    board_size: radar.meta.board_size,
    total_implied_usd: radar.meta.total_implied_usd,
    watchlist_reproduced: radar.ledger.watchlist_reproduced,
    watchlist_total: radar.ledger.watchlist_total,
    ledger_total: radar.ledger.accounted,
  };
  const dataJs = `window.RADAR_SNAPSHOT=${JSON.stringify(snapshot)};\nwindow.RADAR_SEAL=${JSON.stringify(seal)};\n`;
  writeFileSync(join(outDir, 'data.js'), dataJs, 'utf8');

  const dashFiles = copyTree(join(HERE, 'dashboard'), join(outDir, 'dashboard'));
  const shotFiles = copyTree(join(HERE, 'screenshots'), join(outDir, 'screenshots'));

  if (shotFiles.length < 3 || shotFiles.length > 4) {
    process.stderr.write(`token-radar: expected 3..4 screenshots in screenshots/, found ${shotFiles.length}\n`);
    process.exit(1);
  }
  for (const name of shotFiles) {
    if (!PLAIN_NAME.test(name)) {
      process.stderr.write(`token-radar: invalid screenshot filename ${name}\n`);
      process.exit(1);
    }
    const sz = statSync(join(outDir, 'screenshots', name)).size;
    if (sz > SCREENSHOT_CAPS.max_bytes) {
      process.stderr.write(`token-radar: screenshot ${name} is ${sz} bytes (> ${SCREENSHOT_CAPS.max_bytes})\n`);
      process.exit(1);
    }
  }

  // Seal dossier.json last so it matches buildDossier byte-for-byte.
  const dossier = buildDossier(outDir, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: DASHBOARD_CAPS,
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  process.stdout.write(
    `token-radar: ${snapshot.protocols.length} protocols accounted (${radar.ledger.accounted}/${radar.ledger.total}), ` +
      `watchlist ${radar.ledger.watchlist_reproduced}/${radar.ledger.watchlist_total}, ` +
      `${radar.rows.length} ranked rows, checksum=${radar.meta.checksum}, ` +
      `dashboard=${dashFiles.length} files, screenshots=${shotFiles.length}, dossier=${dossier.length} bytes\n`,
  );
}

main();
