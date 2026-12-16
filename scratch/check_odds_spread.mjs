import { readFileSync } from 'node:fs';

const snap = JSON.parse(readFileSync('kit/input/snapshot.json', 'utf8'));
const asOfMs = Date.parse(`${snap.as_of}T00:00:00Z`);
const DAY_MS = 86_400_000;
const watchSet = new Set(snap.watchlist);

// 1. Check chains ordering on top watchlist protocols
console.log('=== TOP WATCHLIST CHAINS ===');
for (const slug of ['steakhouse-financial', 'gauntlet', 'veda', 'usdd', 'sentora-curator', 'upshift', 'rockawayx', 'onre', 'bittensor-dtao', 'symbiotic', 'goonfi', 'temple']) {
  const p = snap.protocols.find((x) => x.slug === slug);
  if (p) console.log(`  ${slug.padEnd(22)} (${p.chains.length} chains) top3=[${p.chains.slice(0, 3).join(', ')}] all_tail=[${p.chains.slice(3, 7).join(', ')}]`);
}

// 2. Compare odds spread: family vs category shrunk token share, and lifetime remaining vs 2-year conditional
const HOUSE_EXCL = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VER = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRP = /\b(wrapped|staked|staking)\b/i;
const EXC = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const hasTok = (p) => (p.gecko_id !== null || p.symbol !== null ? 1 : 0);
const ageY = (p) => (p.listed_at ? Math.max(0, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / (DAY_MS * 365.25)) : null);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const sigmoid = (z) => 1 / (1 + Math.exp(-clamp(z, -20, 20)));
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]); };

const peers = snap.protocols.filter((p) => !HOUSE_EXCL.has(p.category ?? '') && !VER.test(p.name) && !WRP.test(p.name) && !EXC.test(p.name));

function solveLinear(A, b) {
  const n = b.length, M = A.map((r, i) => r.concat(b[i]));
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col];
    if (Math.abs(d) < 1e-12) continue;
    for (let j = col; j <= n; j++) M[col][j] /= d;
    for (let r = 0; r < n; r++) { if (r === col) continue; const f = M[r][col]; for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j]; }
  }
  return M.map((r) => r[n]);
}
function fitLogistic(X, y, ridge = 1.5) {
  const n = X.length, p = X[0].length, beta = new Array(p).fill(0);
  for (let it = 0; it < 25; it++) {
    const H = Array.from({ length: p }, () => new Array(p).fill(0)), g = new Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      const xi = X[i], mu = sigmoid(xi.reduce((s, v, j) => s + v * beta[j], 0)), wi = Math.max(1e-6, mu * (1 - mu)), r = y[i] - mu;
      for (let j = 0; j < p; j++) { g[j] += xi[j] * r; for (let k = 0; k < p; k++) H[j][k] += wi * xi[j] * xi[k]; }
    }
    for (let j = 1; j < p; j++) { H[j][j] += ridge; g[j] -= ridge * beta[j]; }
    const step = solveLinear(H, g);
    for (let j = 0; j < p; j++) beta[j] += step[j];
  }
  return beta;
}

// Evaluate category shrunk rate (prior=10) + age + miss + size + g7 on 10-fold AND WF!
const ordered = [...peers].sort((a, b) => a.slug.localeCompare(b.slug));
const dated = peers.filter((p) => p.listed_at !== null).sort((a, b) => a.listed_at.localeCompare(b.listed_at) || a.slug.localeCompare(b.slug));
const split = Math.floor(dated.length / 2);

for (const prior of [8, 12, 16, 24]) {
  const fitOn = (tr) => {
    const base = tr.reduce((s, p) => s + hasTok(p), 0) / tr.length;
    const medAge = median(tr.map(ageY).filter((v) => v !== null));
    const cat = {};
    for (const p of tr) { const c = p.category || 'Other'; (cat[c] || (cat[c] = { n: 0, k: 0 })); cat[c].n++; cat[c].k += hasTok(p); }
    const cRate = (p) => { const st = cat[p.category || 'Other'] || { n: 0, k: 0 }; return (st.k + prior * base) / (st.n + prior) - base; };
    const feat = (p, ovA, ovM) => {
      const ay = ovA !== undefined ? ovA : ageY(p), ms = ovM !== undefined ? ovM : (p.listed_at === null ? 1 : 0);
      return [1, Math.log(1 + (ay === null ? medAge : ay)), ms, cRate(p), Math.log(p.tvl_usd / 1e8), clamp(p.change_7d ?? 0, -50, 100) / 100];
    };
    const beta = fitLogistic(tr.map((p) => feat(p)), tr.map(hasTok), 1.5);
    return { beta, medAge, cRate, pred: (p, a, m) => sigmoid(feat(p, a, m).reduce((s, v, j) => s + v * beta[j], 0)) };
  };
  let b10 = 0, a10 = 0;
  for (let f = 0; f < 10; f++) {
    const te = ordered.filter((_, i) => i % 10 === f), tr = ordered.filter((_, i) => i % 10 !== f);
    const fit = fitOn(tr);
    for (const p of te) { const pr = fit.pred(p), y = hasTok(p); b10 += (pr - y) ** 2; if ((pr >= 0.5 ? 1 : 0) === y) a10++; }
  }
  const wfFit = fitOn(dated.slice(0, split));
  let bwf = 0, awf = 0;
  for (const p of dated.slice(split)) { const pr = wfFit.pred(p), y = hasTok(p); bwf += (pr - y) ** 2; if ((pr >= 0.5 ? 1 : 0) === y) awf++; }
  const full = fitOn(peers);
  // Check odds spread across sample protocols!
  const sampleSlugs = ['steakhouse-financial', 'gauntlet', 'veda', 'usdd', 'nonce-capital', 'bittensor-dtao', 'upshift', 'symbiotic', 'polymarket-international', 'goonfi'];
  const odds = sampleSlugs.map((s) => {
    const p = snap.protocols.find((x) => x.slug === s);
    const t = ageY(p) ?? full.medAge;
    const p0 = full.pred(p, t, 0), p2 = full.pred(p, t + 2, 0);
    const o = clamp((p2 - p0) / Math.max(0.05, 1 - p0), 0.05, 0.95);
    return `${s.slice(0, 10)}:${Math.round(o * 100)}%`;
  });
  console.log(`cat prior=${String(prior).padStart(2)} 10f=${(b10/ordered.length).toFixed(3)}(${Math.round(a10/ordered.length*100)}%) WF=${(bwf/(dated.length-split)).toFixed(3)}(${Math.round(awf/(dated.length-split)*100)}%) beta=[${full.beta.map((v)=>v.toFixed(2)).join(',')}]`);
  console.log(`   odds: ${odds.join('  ')}`);
}
