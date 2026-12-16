import { readFileSync } from 'node:fs';

const snap = JSON.parse(readFileSync('kit/input/snapshot.json', 'utf8'));
const watchSet = new Set(snap.watchlist);
const asOfMs = Date.parse(`${snap.as_of}T00:00:00Z`);
const DAY_MS = 86_400_000;

const BASE_EXCLUDED_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_STAKED_RE = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const BRANDED_STABLE_RE = /\b([a-z]{1,4}USD[a-z]?|USD[a-z]+x?)$/i;

const tokenPrefixes = new Set();
for (const p of snap.protocols) {
  if (p.gecko_id !== null || p.symbol !== null) {
    const head = p.slug.split('-')[0];
    if (head.length >= 4) tokenPrefixes.add(head);
  }
}

// Check how many early protocols match tokenPrefixes or BRANDED_STABLE_RE
const nonExclBase = snap.protocols.filter((p) =>
  !BASE_EXCLUDED_CATS.has(p.category ?? '') &&
  !VERSIONED_RE.test(p.name) &&
  !WRAPPED_STAKED_RE.test(p.name) &&
  !EXCHANGE_PREFIX_RE.test(p.name)
);

// Check null listed_at breakdown among 442 non-excluded
const nullDate = nonExclBase.filter((p) => p.listed_at === null);
console.log(`Null listed_at among 442 non-excluded: ${nullDate.length} (withToken=${nullDate.filter((p) => p.gecko_id||p.symbol).length}, noToken=${nullDate.filter((p) => !p.gecko_id&&!p.symbol).length})`);

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const ageY = (p) => (p.listed_at ? Math.max(0, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / (DAY_MS * 365.25)) : null);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
};
const quantile = (a, q) => {
  const s = [...a].sort((x, y) => x - y);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (pos - lo);
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

function fitHuber(X, y, ridge = 0.5, delta = 1.345, iters = 25) {
  const n = X.length, p = X[0].length;
  let w = new Array(n).fill(1);
  let beta = new Array(p).fill(0);
  for (let it = 0; it < iters; it++) {
    const XtWX = Array.from({ length: p }, () => new Array(p).fill(0));
    const XtWy = new Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      const wi = w[i], xi = X[i];
      for (let j = 0; j < p; j++) {
        XtWy[j] += wi * xi[j] * y[i];
        for (let k = 0; k < p; k++) XtWX[j][k] += wi * xi[j] * xi[k];
      }
    }
    for (let j = 1; j < p; j++) XtWX[j][j] += ridge;
    beta = solveLinear(XtWX, XtWy);
    const res = X.map((xi, i) => y[i] - xi.reduce((s, v, j) => s + v * beta[j], 0));
    const mad = median(res.map(Math.abs)) * 1.4826 || 1;
    const c = delta * mad;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(res[i]);
      w[i] = a <= c ? 1 : c / a;
    }
  }
  return beta;
}

function fitLogistic(X, y, ridge = 1.5, iters = 25) {
  const n = X.length, p = X[0].length;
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

// === TEST VALUE MODEL SIGN STABILITY + LOO + WALK-FORWARD ===
const comps = nonExclBase.filter((p) => (p.gecko_id !== null || p.symbol !== null) && typeof p.mcap_usd === 'number' && p.mcap_usd > 0);
const rngP = mulberry32(20261114);
const shufV = comps.map((p) => clamp(p.change_7d ?? 0, -50, 100) / 100);
for (let i = shufV.length - 1; i > 0; i--) { const j = Math.floor(rngP() * (i + 1)); [shufV[i], shufV[j]] = [shufV[j], shufV[i]]; }
const vPlacebo = new Map(comps.map((p, i) => [p.slug, shufV[i]]));

function testValue(label, opts) {
  const runFit = (train) => {
    const medAge = median(train.map(ageY).filter((v) => v !== null));
    const y = train.map((p) => Math.log(p.mcap_usd / p.tvl_usd));
    const feat = (p) => {
      const r = [1];
      if (opts.size) r.push(Math.log(p.tvl_usd / 1e8));
      if (opts.chains) r.push(Math.log(Math.max(1, p.chains.length)));
      if (opts.g7) r.push(clamp(p.change_7d ?? 0, -50, 100) / 100);
      if (opts.age) r.push(Math.log(1 + (ageY(p) ?? medAge)));
      if (opts.placebo) r.push(vPlacebo.get(p.slug) ?? 0);
      return r;
    };
    const beta = (!opts.size && !opts.chains && !opts.g7 && !opts.age && !opts.placebo)
      ? [median(y)]
      : fitHuber(train.map(feat), y, opts.ridge ?? 0.5, 1.345);
    const catEff = new Map();
    if (opts.catLambda) {
      const grp = new Map();
      for (let i = 0; i < train.length; i++) {
        const c = train[i].category || 'Other';
        const pred = feat(train[i]).reduce((s, v, j) => s + v * beta[j], 0);
        if (!grp.has(c)) grp.set(c, []);
        grp.get(c).push(y[i] - pred);
      }
      for (const [c, arr] of grp.entries()) {
        const m = arr.reduce((s, v) => s + v, 0) / arr.length;
        catEff.set(c, (arr.length / (arr.length + opts.catLambda)) * m);
      }
    }
    return {
      beta,
      predict: (p) => feat(p).reduce((s, v, j) => s + v * beta[j], 0) + (catEff.get(p.category || 'Other') ?? 0),
    };
  };

  // Full fit + bootstrap sign stability (200 refits)
  const full = runFit(comps);
  const rng = mulberry32(4242);
  const lastIdx = full.beta.length - 1;
  const fullSign = Math.sign(full.beta[lastIdx]);
  let sameSign = 0;
  const coefs = [];
  for (let b = 0; b < 200; b++) {
    const sample = Array.from({ length: comps.length }, () => comps[Math.floor(rng() * comps.length)]);
    const fit = runFit(sample);
    coefs.push(fit.beta[lastIdx]);
    if (Math.sign(fit.beta[lastIdx]) === fullSign) sameSign++;
  }
  const se = Math.sqrt(coefs.reduce((s, v) => s + (v - coefs.reduce((a, c) => a + c, 0) / coefs.length) ** 2, 0) / coefs.length);

  // LOO
  const looErrs = comps.map((p, i) => {
    const fit = runFit(comps.filter((_, j) => j !== i));
    return Math.log(p.mcap_usd / p.tvl_usd) - fit.predict(p);
  });
  const looMiss = Math.exp(median(looErrs.map(Math.abs)));
  const looW3 = looErrs.filter((e) => Math.abs(e) <= Math.log(3)).length / looErrs.length;

  // Walk-forward (dated: older half -> newer half)
  const dated = comps.filter((p) => p.listed_at !== null).sort((a, b) => a.listed_at.localeCompare(b.listed_at) || a.slug.localeCompare(b.slug));
  const split = Math.floor(dated.length / 2);
  const wfFit = runFit(dated.slice(0, split));
  const wfErrs = dated.slice(split).map((p) => Math.log(p.mcap_usd / p.tvl_usd) - wfFit.predict(p));
  const wfMiss = Math.exp(median(wfErrs.map(Math.abs)));
  const wfW3 = wfErrs.filter((e) => Math.abs(e) <= Math.log(3)).length / wfErrs.length;

  // Calibration of LOO residual quantiles on WF!
  const p25 = quantile(looErrs, 0.25), p75 = quantile(looErrs, 0.75);
  const p10 = quantile(looErrs, 0.10), p90 = quantile(looErrs, 0.90);
  const wfIn50 = wfErrs.filter((e) => e >= p25 && e <= p75).length / wfErrs.length;
  const wfIn80 = wfErrs.filter((e) => e >= p10 && e <= p90).length / wfErrs.length;

  console.log(`${label.padEnd(34)} LOO=x${looMiss.toFixed(2)}(${(looW3*100).toFixed(0)}%) WF=x${wfMiss.toFixed(2)}(${(wfW3*100).toFixed(0)}%) coef=${full.beta[lastIdx].toFixed(3)}±${se.toFixed(3)} sign=${(sameSign/2).toFixed(0)}% cal50=${(wfIn50*100).toFixed(0)}% cal80=${(wfIn80*100).toFixed(0)}%`);
}

console.log('\n=== VALUE LADDER (Huber-IRLS log space, n=92) ===');
testValue('flat median cap/TVL', {});
testValue('+ size curve ln(TVL)', { size: true });
testValue('+ size + chains ln(chains)', { size: true, chains: true });
testValue('+ size + chains + catShrink(64)', { size: true, chains: true, catLambda: 64 });
testValue('+ size + chains + catShrink(32)', { size: true, chains: true, catLambda: 32 });
testValue('+ size + chains + 7d growth', { size: true, chains: true, g7: true });
testValue('+ size + chains + age', { size: true, chains: true, age: true });
testValue('+ size + chains + placebo', { size: true, chains: true, placebo: true });

// === TEST ODDS MODEL WITH SHRUNK CATEGORY RATE + MISSING DATE ===
const hasTok = (p) => (p.gecko_id !== null || p.symbol !== null ? 1 : 0);
const rngOP = mulberry32(20261115);
const shufO = nonExclBase.map((p) => clamp(p.change_7d ?? 0, -50, 100) / 100);
for (let i = shufO.length - 1; i > 0; i--) { const j = Math.floor(rngOP() * (i + 1)); [shufO[i], shufO[j]] = [shufO[j], shufO[i]]; }
const oPlacebo = new Map(nonExclBase.map((p, i) => [p.slug, shufO[i]]));

function catFamily(cat) {
  const c = (cat || '').toLowerCase();
  if (/lend|cdp|collateral/.test(c)) return 'Credit';
  if (/dex|deriv|perp|prediction|otc|options/.test(c)) return 'Trading';
  if (/yield|curator|allocator|farm|liquidity manager|indexes/.test(c)) return 'Vaults';
  if (/rwa|basis|stable|anchor|decentralized btc/.test(c)) return 'RWA & Yield Dollar';
  return 'Other';
}

function testOdds(label, opts) {
  const sig = (z) => 1 / (1 + Math.exp(-clamp(z, -20, 20)));
  const runFit = (train) => {
    const baseRate = train.reduce((s, p) => s + hasTok(p), 0) / train.length;
    if (opts.baseline) return { beta: [Math.log(baseRate / (1 - baseRate))], predict: () => baseRate };
    const medAge = median(train.map(ageY).filter((v) => v !== null));
    const grp = new Map();
    for (const p of train) {
      const k = opts.useFam ? catFamily(p.category) : (p.category || 'Other');
      const st = grp.get(k) || { n: 0, k: 0 };
      st.n++; st.k += hasTok(p);
      grp.set(k, st);
    }
    const prior = opts.catPrior ?? 12;
    const grpRate = (p) => {
      const k = opts.useFam ? catFamily(p.category) : (p.category || 'Other');
      const st = grp.get(k) || { n: 0, k: 0 };
      return (st.k + prior * baseRate) / (st.n + prior) - baseRate;
    };
    const feat = (p) => {
      const r = [1];
      const ay = ageY(p);
      if (opts.age) r.push(Math.log(1 + (ay ?? medAge)));
      if (opts.miss) r.push(ay === null ? 1 : 0);
      if (opts.cat) r.push(grpRate(p));
      if (opts.size) r.push(Math.log(p.tvl_usd / 1e8));
      if (opts.g7) r.push(clamp(p.change_7d ?? 0, -50, 100) / 100);
      if (opts.chains) r.push(Math.log(Math.max(1, p.chains.length)));
      if (opts.placebo) r.push(oPlacebo.get(p.slug) ?? 0);
      return r;
    };
    const beta = fitLogistic(train.map(feat), train.map(hasTok), opts.ridge ?? 1.5);
    return { beta, predict: (p) => sig(feat(p).reduce((s, v, j) => s + v * beta[j], 0)) };
  };

  // Full fit + bootstrap sign stability
  const full = runFit(nonExclBase);
  const lastIdx = full.beta.length - 1;
  const fullSign = Math.sign(full.beta[lastIdx]);
  const rng = mulberry32(4243);
  let sameSign = 0;
  const coefs = [];
  for (let b = 0; b < 200; b++) {
    const sample = Array.from({ length: nonExclBase.length }, () => nonExclBase[Math.floor(rng() * nonExclBase.length)]);
    const fit = runFit(sample);
    coefs.push(fit.beta[lastIdx]);
    if (Math.sign(fit.beta[lastIdx]) === fullSign) sameSign++;
  }
  const se = Math.sqrt(coefs.reduce((s, v) => s + (v - coefs.reduce((a, c) => a + c, 0) / coefs.length) ** 2, 0) / coefs.length);

  // 10-fold CV on all 442
  const ordered = [...nonExclBase].sort((a, b) => a.slug.localeCompare(b.slug));
  let b10 = 0, a10 = 0;
  for (let f = 0; f < 10; f++) {
    const te = ordered.filter((_, i) => i % 10 === f);
    const tr = ordered.filter((_, i) => i % 10 !== f);
    const fit = runFit(tr);
    for (const p of te) {
      const pr = fit.predict(p), y = hasTok(p);
      b10 += (pr - y) ** 2;
      if ((pr >= 0.5 ? 1 : 0) === y) a10++;
    }
  }
  b10 /= ordered.length; a10 /= ordered.length;

  // Walk-forward on dated (older 50% -> newer 50%)
  const dated = nonExclBase.filter((p) => p.listed_at !== null).sort((a, b) => a.listed_at.localeCompare(b.listed_at) || a.slug.localeCompare(b.slug));
  const split = Math.floor(dated.length / 2);
  const wfFit = runFit(dated.slice(0, split));
  let bwf = 0, awf = 0;
  for (const p of dated.slice(split)) {
    const pr = wfFit.predict(p), y = hasTok(p);
    bwf += (pr - y) ** 2;
    if ((pr >= 0.5 ? 1 : 0) === y) awf++;
  }
  bwf /= (dated.length - split); awf /= (dated.length - split);

  console.log(`${label.padEnd(38)} 10f=${b10.toFixed(3)}(${(a10*100).toFixed(0)}%) WF=${bwf.toFixed(3)}(${(awf*100).toFixed(0)}%) coef=${full.beta[lastIdx].toFixed(2)}±${se.toFixed(2)} sign=${(sameSign/2).toFixed(0)}%`);
}

console.log('\n=== ODDS LADDER (all 442 non-excluded) ===');
testOdds('baseline: peer base rate', { baseline: true });
testOdds('+ age ln(1 + years)', { age: true });
testOdds('+ age + missing-date flag', { age: true, miss: true });
testOdds('+ age + miss + family token share', { age: true, miss: true, cat: true, useFam: true, catPrior: 12 });
testOdds('+ age + miss + fam + size ln(TVL)', { age: true, miss: true, cat: true, useFam: true, catPrior: 12, size: true });
testOdds('+ age + miss + fam + size + 7d', { age: true, miss: true, cat: true, useFam: true, catPrior: 12, size: true, g7: true });
testOdds('+ age + miss + fam + size + 7d + ch', { age: true, miss: true, cat: true, useFam: true, catPrior: 12, size: true, g7: true, chains: true });
testOdds('+ age + miss + fam + size + 7d + plc', { age: true, miss: true, cat: true, useFam: true, catPrior: 12, size: true, g7: true, placebo: true });
testOdds('+ age + miss + cat(20) + size + 7d', { age: true, miss: true, cat: true, useFam: false, catPrior: 20, size: true, g7: true });
