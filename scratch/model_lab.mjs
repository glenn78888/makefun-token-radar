import { readFileSync } from 'node:fs';

const snap = JSON.parse(readFileSync('kit/input/snapshot.json', 'utf8'));
const watchSet = new Set(snap.watchlist);
const asOfMs = Date.parse(`${snap.as_of}T00:00:00Z`);
const DAY_MS = 86_400_000;

// Check the 1 watchlist protocol in Stablecoin Wrapper & check IPOR / other siblings of off-list
console.log('=== WATCHLIST IN STABLECOIN WRAPPER OR UNUSUAL CATS ===');
for (const slug of snap.watchlist) {
  const p = snap.protocols.find((x) => x.slug === slug);
  if (/wrap|bridge|stable|stak/i.test(p.category ?? '') || /usd|eth|btc/i.test(p.name)) {
    console.log(`  WATCH: ${p.slug.padEnd(28)} | ${p.name.padEnd(28)} | ${p.category} | $${(p.tvl_usd/1e6).toFixed(1)}M`);
  }
}

console.log('\n=== CHECK ALL TOKEN SIBLINGS FOR 20 OFF-LIST (BY NAME/SLUG PREFIX >= 3) ===');
const BASE_EXCLUDED_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_STAKED_RE = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

const offlist = snap.protocols.filter((p) =>
  p.tvl_usd >= snap.floor_usd &&
  p.gecko_id === null && p.symbol === null &&
  !watchSet.has(p.slug) &&
  !BASE_EXCLUDED_CATS.has(p.category ?? '') &&
  !VERSIONED_RE.test(p.name) &&
  !WRAPPED_STAKED_RE.test(p.name) &&
  !EXCHANGE_PREFIX_RE.test(p.name)
);
for (const p of offlist.sort((a, b) => b.tvl_usd - a.tvl_usd)) {
  const tokHead = p.slug.split('-')[0];
  const exactTok = snap.protocols.filter((q) =>
    q.slug !== p.slug && (q.gecko_id !== null || q.symbol !== null) &&
    (q.slug === tokHead || q.slug.startsWith(tokHead + '-') || q.name.toLowerCase().split(/\s+/)[0] === tokHead)
  );
  console.log(`  ${p.slug.padEnd(30)} | cat=${String(p.category).padEnd(25)} | tokMatches=[${exactTok.map((q) => `${q.slug}(${q.symbol||q.gecko_id})`).join(', ')}]`);
}

// Check ALL off-list exclusion rule candidates (systematic, zero hardcoded slugs!)
// Rule for off-list only (never touches watchlist):
// Exclude if:
//   (a) category is 'Cross Chain Bridge' or 'Stablecoin Wrapper' (bridge/wrapper categories omitted from house's 6-item list)
//   (b) off-list product whose slug prefix matches an existing token-bearing protocol in the snapshot (e.g. solv-strategies -> solv-*, ipor-fusion -> ipor-*)
//   (c) off-list sub-product whose name ends with a branded stablecoin/wrapped-asset ticker like thUSD, avUSD, USDCx (/\b[a-z]{1,4}USD[a-z0-9]*$/i or /USDx$/i)
const BRANDED_STABLE_RE = /\b([a-z]{1,4}USD[a-z]?|USD[a-z]+x?)$/i;
const tokenPrefixes = new Set();
for (const p of snap.protocols) {
  if (p.gecko_id !== null || p.symbol !== null) {
    const head = p.slug.split('-')[0];
    if (head.length >= 4) tokenPrefixes.add(head);
  }
}

console.log('\n=== SYSTEMATIC RULE CLASSIFICATION OF 20 OFF-LIST ===');
for (const p of offlist.sort((a, b) => b.tvl_usd - a.tvl_usd)) {
  const head = p.slug.split('-')[0];
  let reason = 'KEEP (off-list parent discounted)';
  if (p.category === 'Cross Chain Bridge') reason = 'OUT: bridge (Cross Chain Bridge)';
  else if (p.category === 'Stablecoin Wrapper') reason = 'OUT: wrapped stablecoin (Stablecoin Wrapper)';
  else if (head.length >= 4 && tokenPrefixes.has(head)) reason = `OUT: parent-prefix "${head}" already records a token in snapshot`;
  else if (BRANDED_STABLE_RE.test(p.name)) reason = `OUT: parent-recorded branded stablecoin/wrapper product (${p.name})`;
  console.log(`  ${p.slug.padEnd(30)} -> ${reason}`);
}

// Check if any early (<50M) protocols are affected by Cross Chain Bridge / Stablecoin Wrapper
console.log('\n=== EARLY (<50M) IN Cross Chain Bridge / Stablecoin Wrapper ===');
for (const p of snap.protocols) {
  if (p.gecko_id === null && p.symbol === null && !watchSet.has(p.slug) && p.tvl_usd < snap.floor_usd) {
    if (p.category === 'Cross Chain Bridge' || p.category === 'Stablecoin Wrapper') {
      console.log(`  EARLY: ${p.slug} (${p.category})`);
    }
  }
}

// Measure empirical parent discount from snapshot data!
// Among all non-excluded protocols in multi-product families (same slug prefix >= 4 chars):
// Compare: P(has distinct token not held by a larger sibling in same family) vs standalone P(has token)
const nonExcl = snap.protocols.filter((p) =>
  !BASE_EXCLUDED_CATS.has(p.category ?? '') &&
  !VERSIONED_RE.test(p.name) &&
  !WRAPPED_STAKED_RE.test(p.name) &&
  !EXCHANGE_PREFIX_RE.test(p.name)
);
const famMap = new Map();
for (const p of nonExcl) {
  const head = p.slug.split('-')[0];
  const key = head.length >= 4 ? head : p.slug;
  if (!famMap.has(key)) famMap.set(key, []);
  famMap.get(key).push(p);
}
let famSizes = [];
let famCountMulti = 0, prodsMulti = 0, distinctToksMulti = 0;
let soloProds = 0, soloToks = 0;
let subProdsWithoutOwnTok = 0, subProdsTotal = 0;
for (const [, arr] of famMap.entries()) {
  if (arr.length === 1) {
    soloProds++;
    if (arr[0].gecko_id || arr[0].symbol) soloToks++;
  } else {
    famCountMulti++;
    famSizes.push(arr.length);
    prodsMulti += arr.length;
    const keys = new Set(arr.map((p) => p.gecko_id || p.symbol).filter(Boolean));
    distinctToksMulti += keys.size;
    // Sort by TVL desc; non-flagship products
    const sorted = [...arr].sort((a, b) => b.tvl_usd - a.tvl_usd);
    const seen = new Set();
    if (sorted[0].gecko_id || sorted[0].symbol) seen.add(sorted[0].gecko_id || sorted[0].symbol);
    for (let i = 1; i < sorted.length; i++) {
      subProdsTotal++;
      const tk = sorted[i].gecko_id || sorted[i].symbol;
      if (!tk || seen.has(tk)) subProdsWithoutOwnTok++;
      else seen.add(tk);
    }
  }
}
const avgFamSize = prodsMulti / famCountMulti;
console.log('\n=== EMPIRICAL PARENT DISCOUNT METRICS (NON-EXCLUDED SNAPSHOT) ===');
console.log(`Multi-product families: ${famCountMulti}, total products: ${prodsMulti}, mean products/family: ${avgFamSize.toFixed(3)}, 1/mean = ${(1/avgFamSize).toFixed(3)}`);
console.log(`Distinct tokens / product in multi-product families: ${distinctToksMulti}/${prodsMulti} = ${(distinctToksMulti/prodsMulti).toFixed(3)}`);
console.log(`Standalone token rate: ${soloToks}/${soloProds} = ${(soloToks/soloProds).toFixed(3)}`);
console.log(`Ratio (multi distinct-tok/prod) / (standalone tok/prod) = ${((distinctToksMulti/prodsMulti) / (soloToks/soloProds)).toFixed(3)}`);
console.log(`Non-flagship sub-products with own NEW token: ${subProdsTotal - subProdsWithoutOwnTok}/${subProdsTotal}`);

// ==================== VALUE MODEL LAB ====================
const comps = nonExcl.filter((p) => (p.gecko_id !== null || p.symbol !== null) && typeof p.mcap_usd === 'number' && p.mcap_usd > 0);
console.log(`\n=== VALUE MODEL LAB (n=${comps.length} clean priced comps) ===`);

const ageY = (p) => (p.listed_at ? Math.max(0, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / (DAY_MS * 365.25)) : null);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
};

// Simple matrix solver (Gaussian elimination with partial pivoting) for small p x p
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

// Weighted Ridge + Huber IRLS in log(mcap/tvl) space
function fitHuber(X, y, ridge = 1e-4, delta = 1.5, iters = 20) {
  const n = X.length;
  const p = X[0].length;
  let w = new Array(n).fill(1);
  let beta = new Array(p).fill(0);
  for (let it = 0; it < iters; it++) {
    const XtWX = Array.from({ length: p }, () => new Array(p).fill(0));
    const XtWy = new Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      const wi = w[i];
      const xi = X[i];
      for (let j = 0; j < p; j++) {
        XtWy[j] += wi * xi[j] * y[i];
        for (let k = 0; k < p; k++) XtWX[j][k] += wi * xi[j] * xi[k];
      }
    }
    for (let j = 1; j < p; j++) XtWX[j][j] += ridge; // don't penalize intercept
    beta = solveLinear(XtWX, XtWy);
    // Update Huber weights
    const res = X.map((xi, i) => y[i] - xi.reduce((s, v, j) => s + v * beta[j], 0));
    const mad = median(res.map(Math.abs)) * 1.4826 || 1;
    const cutoff = delta * mad;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(res[i]);
      w[i] = a <= cutoff ? 1 : cutoff / a;
    }
  }
  return beta;
}

// Seeded PRNG (mulberry32) for deterministic placebo control
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rngPlacebo = mulberry32(20261114);
const shuffledGrowth = comps.map((p) => clamp(p.change_7d ?? 0, -50, 100) / 100);
for (let i = shuffledGrowth.length - 1; i > 0; i--) {
  const j = Math.floor(rngPlacebo() * (i + 1));
  [shuffledGrowth[i], shuffledGrowth[j]] = [shuffledGrowth[j], shuffledGrowth[i]];
}
const placeboMap = new Map(comps.map((p, i) => [p.slug, shuffledGrowth[i]]));

// Category family mapping (broad functional groups)
function catFamily(cat) {
  const c = (cat || '').toLowerCase();
  if (/lend|cdp|collateral/.test(c)) return 'Credit';
  if (/dex|deriv|perp|prediction|otc|options/.test(c)) return 'Trading';
  if (/yield|curator|allocator|farm|liquidity manager|indexes/.test(c)) return 'Vaults';
  if (/rwa|basis|stable|anchor|decentralized btc/.test(c)) return 'RWA & Yield Dollar';
  return 'Other';
}

function evalValueSpec(name, opts) {
  // Helper: fit on train, predict log(mcap/tvl) on test
  const fitPredict = (train, test) => {
    const medAge = median(train.map(ageY).filter((v) => v !== null));
    const yTrain = train.map((p) => Math.log(p.mcap_usd / p.tvl_usd));
    const feat = (p) => {
      const row = [1];
      if (opts.size) row.push(Math.log(p.tvl_usd / 1e8));
      if (opts.g7) row.push(clamp(p.change_7d ?? 0, -50, 100) / 100);
      if (opts.age) row.push(Math.log(1 + (ageY(p) ?? medAge)));
      if (opts.chains) row.push(Math.log(Math.max(1, p.chains.length)));
      if (opts.placebo) row.push(placeboMap.get(p.slug) ?? 0);
      return row;
    };
    let beta;
    if (!opts.size && !opts.g7 && !opts.age && !opts.chains && !opts.placebo) {
      beta = [median(yTrain)];
    } else {
      beta = fitHuber(train.map(feat), yTrain, opts.ridge ?? 0.5, opts.delta ?? 1.5);
    }
    const basePred = (p) => {
      const x = feat(p);
      return x.reduce((s, v, j) => s + v * beta[j], 0);
    };
    // Empirical-Bayes shrunk category residual (or family residual)
    const catEff = new Map();
    if (opts.catShrink) {
      const groups = new Map();
      for (let i = 0; i < train.length; i++) {
        const key = opts.useFamily ? catFamily(train[i].category) : (train[i].category || 'Other');
        const r = yTrain[i] - basePred(train[i]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
      }
      for (const [k, rs] of groups.entries()) {
        // robust trimmed/median group shift shrunk toward 0 by n / (n + lambda)
        const shift = opts.catMedian ? median(rs) : rs.reduce((s, v) => s + v, 0) / rs.length;
        catEff.set(k, (rs.length / (rs.length + opts.catShrink)) * shift);
      }
    }
    return test.map((p) => {
      const key = opts.useFamily ? catFamily(p.category) : (p.category || 'Other');
      return basePred(p) + (catEff.get(key) ?? 0);
    });
  };

  // 1. Leave-One-Out on all 92 comps
  const looErrs = [];
  for (let i = 0; i < comps.length; i++) {
    const train = comps.filter((_, j) => j !== i);
    const [pred] = fitPredict(train, [comps[i]]);
    const actual = Math.log(comps[i].mcap_usd / comps[i].tvl_usd);
    looErrs.push(Math.abs(pred - actual));
  }
  const looMedMiss = Math.exp(median(looErrs));
  const looWithin3 = looErrs.filter((e) => e <= Math.log(3)).length / looErrs.length;

  // 2. Walk-Forward on dated comps (older half -> newer half, AND expanding chronological)
  const dated = comps.filter((p) => p.listed_at !== null).sort((a, b) => a.listed_at.localeCompare(b.listed_at) || a.slug.localeCompare(b.slug));
  const split = Math.floor(dated.length / 2); // 35 older -> 35 newer
  const wfPreds = fitPredict(dated.slice(0, split), dated.slice(split));
  const wfErrs = dated.slice(split).map((p, i) => Math.abs(wfPreds[i] - Math.log(p.mcap_usd / p.tvl_usd)));
  const wfMedMiss = Math.exp(median(wfErrs));
  const wfWithin3 = wfErrs.filter((e) => e <= Math.log(3)).length / wfErrs.length;

  console.log(`  ${name.padEnd(36)} LOO=x${looMedMiss.toFixed(2)} (${(looWithin3*100).toFixed(0)}%<=3x)  WF=x${wfMedMiss.toFixed(2)} (${(wfWithin3*100).toFixed(0)}%<=3x)`);
}

evalValueSpec('baseline: flat median cap/TVL', {});
evalValueSpec('+ size curve ln(TVL)', { size: true });
evalValueSpec('+ size + catShrink(16, mean)', { size: true, catShrink: 16 });
evalValueSpec('+ size + catShrink(32, mean)', { size: true, catShrink: 32 });
evalValueSpec('+ size + catShrink(64, mean)', { size: true, catShrink: 64 });
evalValueSpec('+ size + catShrink(16, median)', { size: true, catShrink: 16, catMedian: true });
evalValueSpec('+ size + catShrink(32, median)', { size: true, catShrink: 32, catMedian: true });
evalValueSpec('+ size + familyShrink(16, median)', { size: true, catShrink: 16, useFamily: true, catMedian: true });
evalValueSpec('+ size + cat(32,med) + 7d growth', { size: true, catShrink: 32, catMedian: true, g7: true });
evalValueSpec('+ size + cat(32,med) + age', { size: true, catShrink: 32, catMedian: true, age: true });
evalValueSpec('+ size + cat(32,med) + chains', { size: true, catShrink: 32, catMedian: true, chains: true });
evalValueSpec('+ size + cat(32,med) + placebo', { size: true, catShrink: 32, catMedian: true, placebo: true });
evalValueSpec('+ size + 7d growth (no cat)', { size: true, g7: true });
evalValueSpec('+ size + age (no cat)', { size: true, age: true });
evalValueSpec('+ size + chains (no cat)', { size: true, chains: true });
evalValueSpec('+ size + placebo (no cat)', { size: true, placebo: true });

// ==================== TOKEN ODDS LAB (ALL 442 NON-EXCLUDED) ====================
console.log(`\n=== TOKEN ODDS LAB (n=${nonExcl.length} non-excluded: ${nonExcl.filter((p) => p.gecko_id||p.symbol).length} token / ${nonExcl.filter((p) => !p.gecko_id&&!p.symbol).length} no-token) ===`);
const hasTok = (p) => (p.gecko_id !== null || p.symbol !== null ? 1 : 0);

// Logistic regression via IRLS with L2 ridge penalty on non-intercept terms
function fitLogistic(X, y, ridge = 1.0, iters = 25) {
  const n = X.length;
  const p = X[0].length;
  let beta = new Array(p).fill(0);
  const sig = (z) => 1 / (1 + Math.exp(-clamp(z, -20, 20)));
  for (let it = 0; it < iters; it++) {
    const H = Array.from({ length: p }, () => new Array(p).fill(0));
    const g = new Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      const xi = X[i];
      const mu = sig(xi.reduce((s, v, j) => s + v * beta[j], 0));
      const w = Math.max(1e-6, mu * (1 - mu));
      const r = y[i] - mu;
      for (let j = 0; j < p; j++) {
        g[j] += xi[j] * r;
        for (let k = 0; k < p; k++) H[j][k] += w * xi[j] * xi[k];
      }
    }
    for (let j = 1; j < p; j++) {
      H[j][j] += ridge;
      g[j] -= ridge * beta[j];
    }
    const step = solveLinear(H, g);
    for (let j = 0; j < p; j++) beta[j] += step[j];
  }
  return beta;
}

const rngOddsPlacebo = mulberry32(20261115);
const shufOddsG = nonExcl.map((p) => clamp(p.change_7d ?? 0, -50, 100) / 100);
for (let i = shufOddsG.length - 1; i > 0; i--) {
  const j = Math.floor(rngOddsPlacebo() * (i + 1));
  [shufOddsG[i], shufOddsG[j]] = [shufOddsG[j], shufOddsG[i]];
}
const oddsPlaceboMap = new Map(nonExcl.map((p, i) => [p.slug, shufOddsG[i]]));

function evalOddsSpec(name, opts) {
  const sig = (z) => 1 / (1 + Math.exp(-clamp(z, -20, 20)));
  const fitPredict = (train, test) => {
    const baseRate = train.reduce((s, p) => s + hasTok(p), 0) / train.length;
    if (opts.baseline) return test.map(() => baseRate);
    const medAge = median(train.map(ageY).filter((v) => v !== null));
    // Category shrunk token share (computed strictly on train!)
    const catStats = new Map();
    for (const p of train) {
      const c = p.category || 'Other';
      const st = catStats.get(c) || { n: 0, k: 0 };
      st.n++; st.k += hasTok(p);
      catStats.set(c, st);
    }
    const catLogit = (c) => {
      const st = catStats.get(c) || { n: 0, k: 0 };
      const pShrunk = (st.k + 8 * baseRate) / (st.n + 8);
      return Math.log(pShrunk / (1 - pShrunk));
    };
    const feat = (p) => {
      const row = [1];
      const ay = ageY(p);
      if (opts.age) row.push(Math.log(1 + (ay ?? medAge)));
      if (opts.ageMissing) row.push(ay === null ? 1 : 0);
      if (opts.cat) row.push(catLogit(p.category || 'Other'));
      if (opts.size) row.push(Math.log(p.tvl_usd / 1e8));
      if (opts.g7) row.push(clamp(p.change_7d ?? 0, -50, 100) / 100);
      if (opts.chains) row.push(Math.log(Math.max(1, p.chains.length)));
      if (opts.placebo) row.push(oddsPlaceboMap.get(p.slug) ?? 0);
      return row;
    };
    const beta = fitLogistic(train.map(feat), train.map(hasTok), opts.ridge ?? 1.0);
    return test.map((p) => sig(feat(p).reduce((s, v, j) => s + v * beta[j], 0)));
  };

  // 1. 10-fold deterministic CV on all 442 non-excluded
  const ordered = [...nonExcl].sort((a, b) => a.slug.localeCompare(b.slug));
  let brierSum = 0, correct = 0;
  for (let fold = 0; fold < 10; fold++) {
    const test = ordered.filter((_, i) => i % 10 === fold);
    const train = ordered.filter((_, i) => i % 10 !== fold);
    const preds = fitPredict(train, test);
    for (let i = 0; i < test.length; i++) {
      const y = hasTok(test[i]);
      brierSum += (preds[i] - y) ** 2;
      if ((preds[i] >= 0.5 ? 1 : 0) === y) correct++;
    }
  }
  const cvBrier = brierSum / ordered.length;
  const cvAcc = correct / ordered.length;

  // 2. Walk-forward on dated protocols (older 50% -> newer 50%)
  const dated = nonExcl.filter((p) => p.listed_at !== null).sort((a, b) => a.listed_at.localeCompare(b.listed_at) || a.slug.localeCompare(b.slug));
  const split = Math.floor(dated.length / 2);
  const wfPreds = fitPredict(dated.slice(0, split), dated.slice(split));
  let wfBrier = 0, wfCorrect = 0;
  for (let i = 0; i < dated.slice(split).length; i++) {
    const y = hasTok(dated[split + i]);
    wfBrier += (wfPreds[i] - y) ** 2;
    if ((wfPreds[i] >= 0.5 ? 1 : 0) === y) wfCorrect++;
  }
  wfBrier /= (dated.length - split);
  wfCorrect /= (dated.length - split);

  console.log(`  ${name.padEnd(40)} 10-fold=${cvBrier.toFixed(3)} (${(cvAcc*100).toFixed(0)}%)  WF=${wfBrier.toFixed(3)} (${(wfCorrect*100).toFixed(0)}%)`);
}

evalOddsSpec('baseline: peer base rate', { baseline: true });
evalOddsSpec('+ age ln(1 + years)', { age: true });
evalOddsSpec('+ age + missing-date flag', { age: true, ageMissing: true });
evalOddsSpec('+ age + miss + cat token share', { age: true, ageMissing: true, cat: true });
evalOddsSpec('+ age + miss + cat + size ln(TVL)', { age: true, ageMissing: true, cat: true, size: true });
evalOddsSpec('+ age + miss + cat + size + 7d growth', { age: true, ageMissing: true, cat: true, size: true, g7: true });
evalOddsSpec('+ age + miss + cat + size + 7d + chains', { age: true, ageMissing: true, cat: true, size: true, g7: true, chains: true });
evalOddsSpec('+ age + miss + cat + size + 7d + placebo', { age: true, ageMissing: true, cat: true, size: true, g7: true, placebo: true });
evalOddsSpec('(no miss flag) age + cat + size + 7d', { age: true, cat: true, size: true, g7: true });
