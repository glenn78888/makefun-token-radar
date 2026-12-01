/* Token Launch Radar — deterministic valuation, launch-odds, and farm-plan engine.
 * Executed verbatim by main.ts (node:vm) and dashboard/index.html (classic script, no network). */
((root) => {
  'use strict';

  const DAY_MS = 86400000;
  const BASE_TVL = 1e8;
  const HORIZON_YEARS = 2.0;

  const HOUSE_EXCLUDED_CATS = {
    'Bridge': 'out_bridge', 'Canonical Bridge': 'out_bridge',
    'Liquid Staking': 'out_liquid_staking', 'Liquid Restaking': 'out_liquid_staking',
    'Restaked BTC': 'out_liquid_staking', 'CEX': 'out_exchange'
  };
  const VERSIONED_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
  const WRAPPED_STAKED_RE = /\b(wrapped|staked|staking)\b/i;
  const EXCHANGE_PREFIX_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
  const BRANDED_USD_RE = /\b([a-z]{1,4}USD[a-z]?|USD[a-z]+x?)$/i;

  const DEFAULT_SCENARIO = {
    deposit_mode: 'fixed', deposit_usd: 10000, drop_share_pct: 7.0,
    horizon_weeks: 12, tbill_apy_pct: 4.0, hourly_hurdle_usd: 25
  };

  /* Chain assumptions: [tx_gas_usd, funding_bridge_usd, gas_token] */
  const CHAIN_COSTS = {
    'Ethereum': [4.5, 12.0, 'ETH'], 'Bitcoin': [6.0, 14.0, 'BTC'], 'Base': [0.05, 1.5, 'ETH'],
    'Arbitrum': [0.08, 1.5, 'ETH'], 'Optimism': [0.06, 1.5, 'ETH'], 'Solana': [0.01, 1.0, 'SOL'],
    'Binance': [0.12, 1.2, 'BNB'], 'Polygon': [0.04, 1.2, 'POL'], 'Avalanche': [0.15, 1.5, 'AVAX'],
    'Tron': [1.2, 2.0, 'TRX'], 'Sui': [0.02, 1.0, 'SUI'], 'Aptos': [0.02, 1.0, 'APT'],
    'Hyperliquid L1': [0.02, 2.0, 'USDC'], 'Monad': [0.04, 1.5, 'MON'], 'Berachain': [0.10, 1.75, 'BERA'],
    'Plasma': [0.05, 1.5, 'XPL'], 'Starknet': [0.08, 1.5, 'STRK'], 'Flare': [0.03, 1.2, 'FLR'],
    'Stellar': [0.01, 1.0, 'XLM'], 'Ink': [0.05, 1.5, 'ETH'], 'Unichain': [0.05, 1.5, 'ETH'],
    'Stacks': [0.20, 2.0, 'STX'], 'Bittensor': [0.25, 3.0, 'TAO'], 'Algorand': [0.01, 1.0, 'ALGO'],
    'Canton': [0.10, 2.0, 'CC']
  };

  const mulberry32 = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const roundTo = (x, d) => { const f = Math.pow(10, d); return Math.round(x * f) / f; };
  const median = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]); };
  const quantile = (a, q) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (p - lo); };
  const mean = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
  const stdev = (a) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / a.length); };
  const sigmoid = (z) => 1 / (1 + Math.exp(-clamp(z, -20, 20)));
  const hasTok = (p) => (p.gecko_id !== null || p.symbol !== null ? 1 : 0);

  function fnv1aHex(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function ageDays(asOfMs, listedAt) {
    if (!listedAt) return null;
    const t = Date.parse(listedAt + 'T00:00:00Z');
    return Number.isFinite(t) ? Math.max(0, Math.floor((asOfMs - t) / DAY_MS)) : null;
  }
  const ageYears = (asOfMs, listedAt) => { const d = ageDays(asOfMs, listedAt); return d === null ? null : d / 365.25; };

  function catFamily(cat) {
    const c = (cat || '').toLowerCase();
    if (/lend|cdp|collateral/.test(c)) return 'Credit';
    if (/dex|deriv|perp|prediction|otc|options/.test(c)) return 'Trading';
    if (/yield|curator|allocator|farm|liquidity manager|indexes/.test(c)) return 'Vaults';
    if (/rwa|basis|stable|anchor|decentralized btc/.test(c)) return 'RWA & Dollar';
    return 'Other';
  }

  function solveLinear(A, b) {
    const n = b.length, M = A.map((r, i) => r.concat(b[i]));
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      [M[col], M[piv]] = [M[piv], M[col]];
      const d = M[col][col];
      if (Math.abs(d) < 1e-12) continue;
      for (let j = col; j <= n; j++) M[col][j] /= d;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = M[r][col];
        for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
      }
    }
    return M.map((r) => r[n]);
  }

  /* Robust Huber-IRLS regression in log(cap/TVL) space with L2 ridge penalty on slopes. */
  function fitHuber(X, y, ridge, delta, iters) {
    const n = X.length, p = X[0].length;
    const w = new Array(n).fill(1);
    let beta = new Array(p).fill(0);
    for (let it = 0; it < iters; it++) {
      const A = Array.from({ length: p }, () => new Array(p).fill(0));
      const b = new Array(p).fill(0);
      for (let i = 0; i < n; i++) {
        const wi = w[i], xi = X[i], yi = y[i];
        for (let j = 0; j < p; j++) {
          b[j] += wi * xi[j] * yi;
          for (let k = 0; k < p; k++) A[j][k] += wi * xi[j] * xi[k];
        }
      }
      for (let j = 1; j < p; j++) A[j][j] += ridge;
      beta = solveLinear(A, b);
      const absRes = X.map((xi, i) => Math.abs(y[i] - xi.reduce((s, v, j) => s + v * beta[j], 0)));
      const cut = delta * (median(absRes) * 1.4826 || 1.0);
      for (let i = 0; i < n; i++) w[i] = absRes[i] <= cut ? 1.0 : cut / absRes[i];
    }
    return beta;
  }

  /* L2-regularized logistic regression via IRLS. */
  function fitLogistic(X, y, ridge, iters) {
    const n = X.length, p = X[0].length;
    const beta = new Array(p).fill(0);
    for (let it = 0; it < iters; it++) {
      const H = Array.from({ length: p }, () => new Array(p).fill(0));
      const g = new Array(p).fill(0);
      for (let i = 0; i < n; i++) {
        const xi = X[i];
        const mu = sigmoid(xi.reduce((s, v, j) => s + v * beta[j], 0));
        const wi = Math.max(1e-6, mu * (1 - mu)), r = y[i] - mu;
        for (let j = 0; j < p; j++) {
          g[j] += xi[j] * r;
          for (let k = 0; k < p; k++) H[j][k] += wi * xi[j] * xi[k];
        }
      }
      for (let j = 1; j < p; j++) { H[j][j] += ridge; g[j] -= ridge * beta[j]; }
      const step = solveLinear(H, g);
      for (let j = 0; j < p; j++) beta[j] += step[j];
    }
    return beta;
  }

  function houseExclusion(p) {
    if (p.category && HOUSE_EXCLUDED_CATS[p.category]) return { lane: HOUSE_EXCLUDED_CATS[p.category], reason: 'House rule: ' + p.category + ' category' };
    if (EXCHANGE_PREFIX_RE.test(p.name)) return { lane: 'out_exchange', reason: 'House rule: exchange-prefixed name' };
    if (VERSIONED_RE.test(p.name)) return { lane: 'out_versioned', reason: 'House rule: versioned product name' };
    if (WRAPPED_STAKED_RE.test(p.name)) return { lane: 'out_wrapped_staked', reason: 'House rule: wrapped/staked product by name' };
    return null;
  }

  /* Assigns every snapshot protocol into exactly one disjoint lane with an explicit reason. */
  function ledgerOf(snapshot) {
    const watchSet = new Set(snapshot.watchlist);
    const tokenPrefixes = new Set();
    for (const q of snapshot.protocols) {
      if (hasTok(q)) { const h = q.slug.split('-')[0]; if (h.length >= 4) tokenPrefixes.add(h); }
    }
    const counts = {
      ranked_watchlist: 0, ranked_offlist: 0, ranked_early: 0,
      token_priced_clean: 0, token_priced_excl: 0, token_no_cap: 0,
      out_bridge: 0, out_liquid_staking: 0, out_exchange: 0,
      out_versioned: 0, out_wrapped_staked: 0, out_parent_product: 0
    };
    const rankedProtocols = [], cleanComps = [], oddsPeers = [], tokenTrades = [], tokenNoCap = [], excluded = [];
    let watchMatched = 0;
    const watchMissed = [];

    for (const p of snapshot.protocols) {
      const recTok = hasTok(p) === 1;
      const hExcl = houseExclusion(p);
      const isWatch = watchSet.has(p.slug);
      if (isWatch) {
        if (!recTok && p.tvl_usd >= snapshot.floor_usd && !hExcl) watchMatched++;
        else watchMissed.push(p.slug);
      }
      if (!hExcl) oddsPeers.push(p);

      if (recTok) {
        if (typeof p.mcap_usd === 'number' && p.mcap_usd > 0) {
          if (!hExcl) {
            counts.token_priced_clean++; cleanComps.push(p);
            tokenTrades.push({ protocol: p, clean: true, note: 'Priced comp (used in value fit)' });
          } else {
            counts.token_priced_excl++;
            tokenTrades.push({ protocol: p, clean: false, note: hExcl.reason });
          }
        } else {
          counts.token_no_cap++;
          tokenNoCap.push({ protocol: p, note: p.mcap_usd !== null && p.mcap_usd <= 0 ? 'Negative/invalid mcap excluded' : 'Token recorded, no mcap_usd' });
        }
        continue;
      }
      if (isWatch) {
        counts.ranked_watchlist++;
        rankedProtocols.push({ protocol: p, tier: 'watchlist', lane: 'ranked_watchlist', note: 'House watchlist (>=$50M, no parent)' });
        continue;
      }
      if (hExcl) {
        counts[hExcl.lane]++;
        excluded.push({ protocol: p, lane: hExcl.lane, reason: hExcl.reason });
        continue;
      }
      if (p.tvl_usd >= snapshot.floor_usd) {
        const prefix = p.slug.split('-')[0];
        if (p.category === 'Cross Chain Bridge') {
          counts.out_bridge++;
          excluded.push({ protocol: p, lane: 'out_bridge', reason: 'Off-list parent bridge (Cross Chain Bridge)' });
        } else if (p.category === 'Stablecoin Wrapper') {
          counts.out_parent_product++;
          excluded.push({ protocol: p, lane: 'out_parent_product', reason: 'Off-list stablecoin wrapper product' });
        } else if (prefix.length >= 4 && tokenPrefixes.has(prefix)) {
          counts.out_parent_product++;
          excluded.push({ protocol: p, lane: 'out_parent_product', reason: 'Parent family ("' + prefix + '") already records a token' });
        } else if (BRANDED_USD_RE.test(p.name)) {
          counts.out_parent_product++;
          excluded.push({ protocol: p, lane: 'out_parent_product', reason: 'Off-list parent-recorded wrapped/branded USD product' });
        } else {
          counts.ranked_offlist++;
          rankedProtocols.push({ protocol: p, tier: 'offlist', lane: 'ranked_offlist', note: 'Off-list (>=$50M, parentProtocol recorded)' });
        }
        continue;
      }
      counts.ranked_early++;
      rankedProtocols.push({ protocol: p, tier: 'early', lane: 'ranked_early', note: 'Early pre-token ($5M-$50M below floor)' });
    }

    const accounted = Object.values(counts).reduce((s, v) => s + v, 0);
    return {
      total: snapshot.protocols.length, accounted, counts,
      watchlist_reproduced: watchMatched, watchlist_total: snapshot.watchlist.length, watchlist_missed: watchMissed,
      rankedProtocols, cleanComps, oddsPeers, tokenTrades, tokenNoCap, excluded
    };
  }

  /* Fits the off-list parent sub-product discount from multi-product families in the snapshot. */
  function fitParentDiscount(oddsPeers) {
    const fam = {};
    for (const p of oddsPeers) {
      const h = p.slug.split('-')[0], k = h.length >= 4 ? h : p.slug;
      (fam[k] || (fam[k] = [])).push(p);
    }
    let multiFamilies = 0, multiProducts = 0;
    for (const arr of Object.values(fam)) if (arr.length >= 2) { multiFamilies++; multiProducts += arr.length; }
    return {
      multi_families: multiFamilies, multi_products: multiProducts,
      mean_family_size: roundTo(multiFamilies ? multiProducts / multiFamilies : 2.0, 3),
      multiplier: roundTo(multiProducts ? multiFamilies / multiProducts : 0.5, 4)
    };
  }

  function buildPlaceboMap(list, seed) {
    const rng = mulberry32(seed);
    const vals = list.map((p) => clamp(p.change_7d === null ? 0 : p.change_7d, -50, 100) / 100);
    for (let i = vals.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [vals[i], vals[j]] = [vals[j], vals[i]]; }
    const m = {};
    list.forEach((p, i) => { m[p.slug] = vals[i]; });
    return m;
  }

  function fitValueSlice(train, asOfMs, opts, placeboMap) {
    const medAge = median(train.map((p) => ageYears(asOfMs, p.listed_at)).filter((v) => v !== null));
    const y = train.map((p) => Math.log(p.mcap_usd / p.tvl_usd));
    const feat = (p) => {
      const r = [1];
      if (opts.size) r.push(Math.log(p.tvl_usd / BASE_TVL));
      if (opts.g7) r.push(clamp(p.change_7d === null ? 0 : p.change_7d, -50, 100) / 100);
      if (opts.age) { const ay = ageYears(asOfMs, p.listed_at); r.push(Math.log(1 + (ay === null ? medAge : ay))); }
      if (opts.chains) r.push(Math.log(Math.max(1, p.chains.length)));
      if (opts.placebo) r.push(placeboMap[p.slug] || 0);
      return r;
    };
    const beta = (!opts.size && !opts.g7 && !opts.age && !opts.chains && !opts.placebo)
      ? [median(y)] : fitHuber(train.map(feat), y, 0.5, 1.345, 25);
    const catEff = {};
    if (opts.catLambda) {
      const grp = {};
      train.forEach((p, i) => {
        const c = p.category || 'Other';
        const pred = feat(p).reduce((s, v, j) => s + v * beta[j], 0);
        (grp[c] || (grp[c] = [])).push(y[i] - pred);
      });
      for (const [c, arr] of Object.entries(grp)) catEff[c] = (arr.length / (arr.length + opts.catLambda)) * mean(arr);
    }
    return {
      beta, medAge, catEff,
      predictLogMult: (p) => feat(p).reduce((s, v, j) => s + v * beta[j], 0) + (opts.catLambda ? (catEff[p.category || 'Other'] || 0) : 0)
    };
  }

  /* Evaluates the value ladder with LOO (n=92), Walk-Forward (older->newer), and 200 bootstrap refits. */
  function valueLadder(cleanComps, asOfMs) {
    const placeboMap = buildPlaceboMap(cleanComps, 20261114);
    const dated = cleanComps.filter((p) => p.listed_at !== null).sort((a, b) => cmpStr(a.listed_at, b.listed_at) || cmpStr(a.slug, b.slug));
    const split = Math.floor(dated.length / 2), wfTrain = dated.slice(0, split), wfTest = dated.slice(split);

    const evalSpec = (spec) => {
      const looErrs = cleanComps.map((p, i) => {
        const fit = fitValueSlice(cleanComps.filter((_, j) => j !== i), asOfMs, spec.opts, placeboMap);
        return Math.log(p.mcap_usd / p.tvl_usd) - fit.predictLogMult(p);
      });
      const wfFit = fitValueSlice(wfTrain, asOfMs, spec.opts, placeboMap);
      const wfErrs = wfTest.map((p) => Math.log(p.mcap_usd / p.tvl_usd) - wfFit.predictLogMult(p));
      const full = fitValueSlice(cleanComps, asOfMs, spec.opts, placeboMap);
      const last = full.beta.length - 1;
      let signPct = null, se = null;
      if (spec.checkSign) {
        const rng = mulberry32(4201 + spec.id), coefs = [], fSign = full.beta[last] >= 0 ? 1 : -1;
        let same = 0;
        for (let b = 0; b < 200; b++) {
          const samp = Array.from({ length: cleanComps.length }, () => cleanComps[Math.floor(rng() * cleanComps.length)]);
          const c = fitValueSlice(samp, asOfMs, spec.opts, placeboMap).beta[last];
          coefs.push(c); if ((c >= 0 ? 1 : -1) === fSign) same++;
        }
        signPct = Math.round((same / 200) * 100); se = roundTo(stdev(coefs), 3);
      }
      return {
        term: spec.term, status: spec.status,
        loo_miss: roundTo(Math.exp(median(looErrs.map(Math.abs))), 2),
        loo_w3: Math.round((looErrs.filter((e) => Math.abs(e) <= Math.log(3)).length / looErrs.length) * 100),
        wf_miss: roundTo(Math.exp(median(wfErrs.map(Math.abs))), 2),
        wf_w3: Math.round((wfErrs.filter((e) => Math.abs(e) <= Math.log(3)).length / wfErrs.length) * 100),
        sign_pct: signPct, coef: spec.checkSign ? roundTo(full.beta[last], 3) : null, se, looErrs, wfErrs, fit: full
      };
    };

    const specs = [
      { id: 1, term: 'Flat median cap/TVL', opts: {}, status: 'baseline', checkSign: false },
      { id: 2, term: '+ size curve, ln(TVL / $100M)', opts: { size: true }, status: 'kept', checkSign: true },
      { id: 3, term: '+ category effect, shrunk (lambda=64)', opts: { size: true, catLambda: 64 }, status: 'kept', checkSign: false },
      { id: 4, term: '+ 7-day TVL growth', opts: { size: true, catLambda: 64, g7: true }, status: 'tested, not kept', checkSign: true },
      { id: 5, term: '+ age, ln(1 + years listed)', opts: { size: true, catLambda: 64, age: true }, status: 'tested, not kept', checkSign: true },
      { id: 6, term: '+ chain count, ln(chains)', opts: { size: true, catLambda: 64, chains: true }, status: 'tested, not kept', checkSign: true },
      { id: 7, term: '+ control: growth of another row', opts: { size: true, catLambda: 64, placebo: true }, status: 'must not help', checkSign: true }
    ];
    const rows = specs.map(evalSpec);
    const useCat = rows[2].loo_miss <= rows[1].loo_miss && rows[2].wf_miss <= rows[1].wf_miss;
    if (!useCat) rows[2].status = 'tested, not kept';
    const chosen = useCat ? rows[2] : rows[1];
    const chosenOpts = useCat ? { size: true, catLambda: 64 } : { size: true };

    const p10 = quantile(chosen.looErrs, 0.10), p25 = quantile(chosen.looErrs, 0.25);
    const p75 = quantile(chosen.looErrs, 0.75), p90 = quantile(chosen.looErrs, 0.90);
    const cal = {
      loo_n: chosen.looErrs.length, wf_n: chosen.wfErrs.length, wf_train_n: wfTrain.length,
      loo_w3_pct: chosen.loo_w3, wf_w3_pct: chosen.wf_w3,
      loo_in50_pct: Math.round((chosen.looErrs.filter((e) => e >= p25 && e <= p75).length / chosen.looErrs.length) * 100),
      wf_in50_pct: Math.round((chosen.wfErrs.filter((e) => e >= p25 && e <= p75).length / chosen.wfErrs.length) * 100),
      loo_in80_pct: Math.round((chosen.looErrs.filter((e) => e >= p10 && e <= p90).length / chosen.looErrs.length) * 100),
      wf_in80_pct: Math.round((chosen.wfErrs.filter((e) => e >= p10 && e <= p90).length / chosen.wfErrs.length) * 100),
      res_q: { p10: roundTo(p10, 4), p25: roundTo(p25, 4), p75: roundTo(p75, 4), p90: roundTo(p90, 4) }
    };

    return {
      rows: rows.map(({ term, status, loo_miss, loo_w3, wf_miss, wf_w3, sign_pct, coef, se }) => ({ term, status, loo_miss, loo_w3, wf_miss, wf_w3, sign_pct, coef, se })),
      chosenOpts, fit: chosen.fit, looErrs: chosen.looErrs, calibration: cal,
      summary: {
        base_mult_100m: roundTo(Math.exp(chosen.fit.beta[0]), 4), size_slope: roundTo(chosen.fit.beta[1], 4),
        size_se: rows[1].se, cat_used: useCat, loo_miss: chosen.loo_miss, wf_miss: chosen.wf_miss,
        flat_loo_miss: rows[0].loo_miss, flat_wf_miss: rows[0].wf_miss, kept_count: useCat ? 2 : 1, tested_count: 5
      }
    };
  }

  function fitOddsSlice(train, asOfMs, opts, placeboMap) {
    const baseRate = train.reduce((s, p) => s + hasTok(p), 0) / train.length;
    if (opts.baseline) {
      return { beta: [Math.log(baseRate / Math.max(1e-6, 1 - baseRate))], medAge: 1.5, baseRate, famRates: {}, predictProb: () => baseRate, predictAtAge: () => baseRate };
    }
    const medAge = median(train.map((p) => ageYears(asOfMs, p.listed_at)).filter((v) => v !== null));
    const grp = {};
    for (const p of train) { const f = catFamily(p.category); (grp[f] || (grp[f] = { n: 0, k: 0 })); grp[f].n++; grp[f].k += hasTok(p); }
    const famRates = {};
    for (const [k, st] of Object.entries(grp)) famRates[k] = (st.k + 12 * baseRate) / (st.n + 12) - baseRate;

    const featAt = (p, ovAge, ovMiss) => {
      const r = [1];
      const ay = ovAge !== undefined ? ovAge : ageYears(asOfMs, p.listed_at);
      const isMiss = ovMiss !== undefined ? ovMiss : (p.listed_at === null ? 1 : 0);
      if (opts.age) r.push(Math.log(1 + (ay === null ? medAge : ay)));
      if (opts.miss) r.push(isMiss);
      if (opts.fam) r.push(famRates[catFamily(p.category)] || 0);
      if (opts.size) r.push(Math.log(p.tvl_usd / BASE_TVL));
      if (opts.g7) r.push(clamp(p.change_7d === null ? 0 : p.change_7d, -50, 100) / 100);
      if (opts.chains) r.push(Math.log(Math.max(1, p.chains.length)));
      if (opts.placebo) r.push(placeboMap[p.slug] || 0);
      return r;
    };
    const beta = fitLogistic(train.map((p) => featAt(p)), train.map(hasTok), 1.5, 25);
    return {
      beta, medAge, baseRate, famRates,
      predictProb: (p) => sigmoid(featAt(p).reduce((s, v, j) => s + v * beta[j], 0)),
      predictAtAge: (p, ageVal, missVal) => sigmoid(featAt(p, ageVal, missVal).reduce((s, v, j) => s + v * beta[j], 0))
    };
  }

  /* Evaluates the token-odds ladder on all 442 non-excluded peers (10-fold CV + Walk-Forward + 200 bootstrap refits). */
  function oddsLadder(oddsPeers, asOfMs) {
    const placeboMap = buildPlaceboMap(oddsPeers, 20261117);
    const ordered = oddsPeers.slice().sort((a, b) => cmpStr(a.slug, b.slug));
    const dated = oddsPeers.filter((p) => p.listed_at !== null).sort((a, b) => cmpStr(a.listed_at, b.listed_at) || cmpStr(a.slug, b.slug));
    const split = Math.floor(dated.length / 2), wfTrain = dated.slice(0, split), wfTest = dated.slice(split);

    const evalSpec = (spec) => {
      let b10 = 0, a10 = 0;
      for (let f = 0; f < 10; f++) {
        const te = ordered.filter((_, i) => i % 10 === f), tr = ordered.filter((_, i) => i % 10 !== f);
        const fit = fitOddsSlice(tr, asOfMs, spec.opts, placeboMap);
        for (const p of te) { const pr = fit.predictProb(p), y = hasTok(p); b10 += (pr - y) ** 2; if ((pr >= 0.5 ? 1 : 0) === y) a10++; }
      }
      b10 /= ordered.length; a10 /= ordered.length;
      const wfFit = fitOddsSlice(wfTrain, asOfMs, spec.opts, placeboMap);
      let bwf = 0, awf = 0;
      for (const p of wfTest) { const pr = wfFit.predictProb(p), y = hasTok(p); bwf += (pr - y) ** 2; if ((pr >= 0.5 ? 1 : 0) === y) awf++; }
      bwf /= wfTest.length; awf /= wfTest.length;

      const full = fitOddsSlice(oddsPeers, asOfMs, spec.opts, placeboMap);
      const last = full.beta.length - 1;
      let signPct = null, se = null;
      if (spec.checkSign) {
        const rng = mulberry32(5201 + spec.id), coefs = [], fSign = full.beta[last] >= 0 ? 1 : -1;
        let same = 0;
        for (let b = 0; b < 200; b++) {
          const samp = Array.from({ length: oddsPeers.length }, () => oddsPeers[Math.floor(rng() * oddsPeers.length)]);
          const c = fitOddsSlice(samp, asOfMs, spec.opts, placeboMap).beta[last];
          coefs.push(c); if ((c >= 0 ? 1 : -1) === fSign) same++;
        }
        signPct = Math.round((same / 200) * 100); se = roundTo(stdev(coefs), 2);
      }
      return {
        term: spec.term, status: spec.status, cv_brier: roundTo(b10, 3), cv_acc: Math.round(a10 * 100),
        wf_brier: roundTo(bwf, 3), wf_acc: Math.round(awf * 100), sign_pct: signPct,
        coef: spec.checkSign ? roundTo(full.beta[last], 2) : null, se, fit: full
      };
    };

    const chosenOpts = { age: true, miss: true, fam: true, size: true, g7: true };
    const specs = [
      { id: 1, term: 'Base rate of peers (442)', opts: { baseline: true }, status: 'baseline', checkSign: false },
      { id: 2, term: '+ age, ln(1 + years listed)', opts: { age: true }, status: 'kept', checkSign: true },
      { id: 3, term: '+ missing-date flag (59 undated)', opts: { age: true, miss: true }, status: 'kept', checkSign: true },
      { id: 4, term: '+ family token share (shrunk)', opts: { age: true, miss: true, fam: true }, status: 'kept', checkSign: true },
      { id: 5, term: '+ size, ln(TVL / $100M)', opts: { age: true, miss: true, fam: true, size: true }, status: 'kept', checkSign: true },
      { id: 6, term: '+ 7-day TVL growth', opts: chosenOpts, status: 'kept', checkSign: true },
      { id: 7, term: '+ chain count, ln(chains)', opts: { ...chosenOpts, chains: true }, status: 'tested, not kept', checkSign: true },
      { id: 8, term: '+ control: growth of another row', opts: { ...chosenOpts, placebo: true }, status: 'must not help', checkSign: true }
    ];
    const rows = specs.map(evalSpec), chosen = rows[5];

    const cohorts = [['0 to 1 yr', 0, 1], ['1 to 2 yr', 1, 2], ['2 to 3 yr', 2, 3], ['3+ yr', 3, 99]].map(([label, lo, hi]) => {
      const grp = dated.filter((p) => { const y = ageYears(asOfMs, p.listed_at); return y >= lo && y < hi; });
      const tok = grp.filter((p) => hasTok(p) === 1).length;
      return { label, peers: grp.length, with_token: tok, pct: grp.length ? Math.round((tok / grp.length) * 100) : 0 };
    });
    const undated = oddsPeers.filter((p) => p.listed_at === null);
    const undatedTok = undated.filter((p) => hasTok(p) === 1).length;

    return {
      rows: rows.map(({ term, status, cv_brier, cv_acc, wf_brier, wf_acc, sign_pct, coef, se }) => ({ term, status, cv_brier, cv_acc, wf_brier, wf_acc, sign_pct, coef, se })),
      chosenOpts, fit: chosen.fit, cohorts,
      summary: {
        peers_total: oddsPeers.length, peers_token: oddsPeers.filter((p) => hasTok(p) === 1).length,
        peers_notoken: oddsPeers.filter((p) => hasTok(p) === 0).length, dated_count: dated.length,
        undated_count: undated.length, undated_token: undatedTok, undated_notoken: undated.length - undatedTok,
        median_age_years: roundTo(chosen.fit.medAge, 2), cv_brier: chosen.cv_brier, cv_acc: chosen.cv_acc,
        wf_brier: chosen.wf_brier, wf_acc: chosen.wf_acc, base_cv_brier: rows[0].cv_brier,
        base_wf_brier: rows[0].wf_brier, base_wf_acc: rows[0].wf_acc, kept_count: 5, tested_count: 6,
        coefs: {
          intercept: roundTo(chosen.fit.beta[0], 3), age: roundTo(chosen.fit.beta[1], 3),
          miss: roundTo(chosen.fit.beta[2], 3), fam: roundTo(chosen.fit.beta[3], 3),
          size: roundTo(chosen.fit.beta[4], 3), g7: roundTo(chosen.fit.beta[5], 3)
        }
      }
    };
  }

  /* Conditional 2-year launch odds: P(token by t+2yr | no token at age t) = (P(t+2) - P(t)) / (1 - P(t)). */
  function conditionalLaunchOdds(p, oddsFit, asOfMs) {
    const ay = ageYears(asOfMs, p.listed_at);
    const t = ay === null ? oddsFit.medAge : ay;
    const pNow = oddsFit.predictAtAge(p, t, 0);
    const pLater = oddsFit.predictAtAge(p, t + HORIZON_YEARS, 0);
    const odds = clamp((pLater - pNow) / Math.max(0.05, 1 - pNow), 0.05, 0.95);
    return { age_years: ay, age_used: roundTo(t, 2), age_imputed: ay === null, p_now: roundTo(pNow, 4), p_later: roundTo(pLater, 4), token_odds: roundTo(odds, 4) };
  }

  function cheapestChain(chains) {
    if (!chains || !chains.length) return { name: 'Main chain', tx: 0.25, fund: 2.0, gas: 'native gas', note: 'Default fee ($0.25/tx assumed)' };
    let best = null;
    for (const name of chains) {
      const [tx, fund, gas] = CHAIN_COSTS[name] || [0.25, 2.0, 'native gas'];
      if (!best || tx < best.tx) best = { name, tx, fund, gas, note: `${name} gas ($${tx.toFixed(2)}/tx assumed)` };
    }
    return best;
  }

  const fmtUsdShort = (n) => n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? '$' + Math.round(n / 1e3) + 'K' : '$' + Math.round(n);

  function categoryAction(p, ch, dep) {
    const c = (p.category || '').toLowerCase(), ds = '$' + dep.toLocaleString('en-US');
    if (c.includes('risk curator') || c.includes('allocator')) return { label: 'Curated vault', core: `Deposit ${ds} of USDC or ETH into ${p.name}'s flagship curated vault on ${ch} after a $100 test deposit; verify receipt token accrues points.`, risk: 'Curator risk: check underlying lending markets, caps, and withdrawal queue depth; avoid vaults whose yield relies on unlisted points.' };
    if (c.includes('lend') || c.includes('cdp')) return { label: 'Supply & borrow', core: `Supply ${ds} of blue-chip collateral to ${p.name} on ${ch} (after a $100 test) and borrow under 25% LTV to qualify on both sides.`, risk: 'Liquidation & oracle risk: keep health factor above 2.0 and monitor borrow rates weekly so interest does not erode the expected drop.' };
    if (c.includes('dex') || c.includes('liquidity')) return { label: 'Liquidity & swaps', core: `Provide ${ds} into ${p.name}'s deepest correlated pool on ${ch} and execute one modest swap per week to log active trader volume.`, risk: 'Impermanent loss & pool depth: stick to stable or correlated pairs (USDC/USDT or staked-native pairs) to avoid directional drawdown.' };
    if (c.includes('deriv') || c.includes('perp')) return { label: 'Margin & hedged volume', core: `Deposit ${ds} of USDC margin on ${p.name} (${ch}) and run small delta-neutral hedged trades or vault LP to build weekly volume.`, risk: 'Funding & liquidation risk: keep leverage at or below 2x, check funding costs daily, and size positions so a 15% move cannot liquidate margin.' };
    if (c.includes('rwa') || c.includes('basis') || c.includes('stable')) return { label: 'Yield dollar / RWA', core: `Mint or subscribe ${ds} of ${p.name}'s yield-bearing asset on ${ch} (note any KYC/minimum ticket) and hold the receipt token in wallet.`, risk: 'Issuer & redemption risk: confirm off-chain custody attestations, redemption cooldown days, and secondary DEX liquidity before committing full size.' };
    if (c.includes('prediction')) return { label: 'Market liquidity', core: `Fund ${ds} on ${p.name} (${ch}) and post balanced limit orders on high-volume near-certainty markets to build maker volume.`, risk: 'Resolution & lockup risk: read market resolution rules carefully and avoid long-dated illiquid markets that trap capital past the horizon.' };
    if (c.includes('yield') || c.includes('farm')) return { label: 'Yield vault', core: `Deposit ${ds} into ${p.name}'s primary vault on ${ch} after a $100 test and confirm whether receipt shares remain eligible in partner pools.`, risk: 'Strategy stacking risk: vaults layer contracts beneath them; review audits and underlying protocol caps before scaling past the test amount.' };
    return { label: 'Core product', core: `Deposit ${ds} of USDC into ${p.name}'s main contract on ${ch} after a $100 test transaction and keep the position active.`, risk: `Smart-contract & liquidity risk: verify audit reports, timelocks, and instant withdrawal availability on ${ch} before scaling.` };
  }

  /* Generates concrete 9-step costed, timed farm plan and net-of-fees + T-bill verdict. */
  function farmPlan(p, row, scenarioInput) {
    const sc = Object.assign({}, DEFAULT_SCENARIO, scenarioInput || {});
    const ch = cheapestChain(p.chains);
    const dep = sc.deposit_mode === 'plan' ? clamp(Math.round((p.tvl_usd * 0.0002) / 500) * 500, 1000, 25000) : sc.deposit_usd;
    const wk = sc.horizon_weeks, act = categoryAction(p, ch.name, dep);

    const setupFee = roundTo(ch.fund * 0.5, 2), fundFee = roundTo(ch.fund, 2), enterFee = roundTo(ch.tx * 3, 2);
    const cadenceFee = roundTo(ch.tx * wk, 2), claimFee = roundTo(ch.tx * 2, 2), exitFee = roundTo(ch.tx * 2 + ch.fund * 0.5, 2);
    const totalFees = roundTo(setupFee + fundFee + enterFee + cadenceFee + claimFee + exitFee, 2);
    const handsOnHrs = roundTo((80 + wk * 5) / 60, 2);
    const tbillCost = roundTo(dep * (sc.tbill_apy_pct / 100) * (wk / 52), 2);
    const totalCost = roundTo(totalFees + tbillCost, 2);
    const sliceUsd = roundTo(row.implied_value_usd * (sc.drop_share_pct / 100) * (dep / (p.tvl_usd + dep)), 2);
    const netOfFees = roundTo(sliceUsd - totalFees, 2), netOfAll = roundTo(sliceUsd - totalCost, 2);
    const netPerHr = roundTo(netOfAll / Math.max(0.25, handsOnHrs), 2);
    const verdict = (netOfAll > 0 && netPerHr >= sc.hourly_hurdle_usd) ? 'FARM' : (netOfAll > 0 ? 'MARGINAL' : 'SKIP');

    const exitTvl = Math.round(p.tvl_usd * 0.75);
    const d7Str = p.change_7d === null ? 'n/a' : ((p.change_7d >= 0 ? '+' : '') + p.change_7d.toFixed(1) + '%');
    const chainNote = p.chains.length > 1 ? `cheapest of ${p.chains.length} listed chains` : 'only listed chain';
    const depStr = '$' + dep.toLocaleString('en-US');

    const steps = [
      { tag: 'SETUP', text: `Create a dedicated wallet for ${p.name} on ${ch.name} (${chainNote}) and withdraw $${Math.max(5, Math.ceil(totalFees * 2))} of ${ch.gas} for gas.`, cost_usd: setupFee, cost_label: `$${setupFee.toFixed(2)} withdrawal`, time_label: '10 min' },
      { tag: 'VERIFY', text: `Open ${p.name} from defillama.com/protocol/${p.slug}, confirm it still records no token, bookmark the app, and match contract addresses against official docs.`, cost_usd: 0, cost_label: '$0', time_label: '10 min' },
      { tag: 'FUND', text: `Transfer ${depStr} of farming capital straight to ${ch.name} from an exchange or canonical bridge; keep seed backup offline.`, cost_usd: fundFee, cost_label: `$${fundFee.toFixed(2)} bridge/xfer`, time_label: '10 min + 5-20 min wait' },
      { tag: 'RISK', text: act.risk, cost_usd: 0, cost_label: `$0 (${depStr} at risk)`, time_label: '10 min' },
      { tag: 'ENTER', text: act.core, cost_usd: enterFee, cost_label: `$${enterFee.toFixed(2)} (3 txs on ${ch.name})`, time_label: '15 min' },
      { tag: 'CADENCE', text: `Touch the ${p.name} position once weekly for ${wk} weeks (small top-up, claim, or rebalance) so the wallet shows ${wk} distinct active weeks.`, cost_usd: cadenceFee, cost_label: `$${cadenceFee.toFixed(2)} (${wk} txs)`, time_label: `5 min/wk (${wk} wk)` },
      { tag: 'WATCH', text: `Exit rule: unwind immediately if TVL falls below ${fmtUsdShort(exitTvl)} (-25% from ${fmtUsdShort(p.tvl_usd)}; last 7d ${d7Str}), withdrawals pause, or a token snapshot passes.`, cost_usd: 0, cost_label: '$0', time_label: '5 min/wk check' },
      { tag: 'RECORD', text: `Log wallet address, tx hashes, deposit value (${depStr}), and weekly actions; claim only from the verified official domain if a launch occurs.`, cost_usd: claimFee, cost_label: `$${claimFee.toFixed(2)} est. claim gas`, time_label: '10 min' },
      { tag: 'EXIT', text: `After ${wk * 7} days or snapshot confirmation, withdraw capital, revoke token approvals on ${ch.name}, and settle net vs $${totalFees.toFixed(2)} fees and $${tbillCost.toFixed(2)} T-bill.`, cost_usd: exitFee, cost_label: `$${exitFee.toFixed(2)} unwind`, time_label: '10 min' }
    ];

    const grid = [3.5, 7.0, 14.0].map((sh) => ({
      share_pct: sh,
      cells: [1000, 5000, 10000, 25000].map((tk) => ({
        deposit_usd: tk,
        net_usd: roundTo(row.implied_value_usd * (sh / 100) * (tk / (p.tvl_usd + tk)) - totalFees - tk * (sc.tbill_apy_pct / 100) * (wk / 52), 2)
      }))
    }));

    const dropPerPct = row.implied_value_usd * 0.01 * (dep / (p.tvl_usd + dep));
    const breakevenSharePct = dropPerPct > 0 ? roundTo(totalFees / dropPerPct, 2) : null;
    const ratePerDollar = (row.implied_value_usd * (sc.drop_share_pct / 100)) / (p.tvl_usd + dep);
    const tbillRate = (sc.tbill_apy_pct / 100) * (wk / 52);
    const paysFromUsd = ratePerDollar > tbillRate ? Math.ceil((totalFees / (ratePerDollar - tbillRate)) / 50) * 50 : null;
    const plainSteps = steps.map((st, idx) => {
      const line = `${idx + 1}. [${st.tag}] ${st.text} Cost: ${st.cost_label}. Time: ${st.time_label}.`;
      return line.length > 596 ? line.slice(0, 593) + '...' : line;
    });

    return {
      strategy_label: act.label, chain: ch.name, chain_note: ch.note, deposit_usd: dep, horizon_weeks: wk,
      drop_share_pct: sc.drop_share_pct, tbill_apy_pct: sc.tbill_apy_pct, fees_usd: totalFees,
      tbill_usd: tbillCost, total_cost_usd: totalCost, slice_usd: sliceUsd, net_of_fees_usd: netOfFees,
      net_usd: netOfAll, hands_on_hours: handsOnHrs, net_per_hour_usd: netPerHr, verdict,
      breakeven_share_pct: breakevenSharePct, pays_from_usd: paysFromUsd, exit_tvl_usd: exitTvl,
      grid, steps, plain_steps: plainSteps
    };
  }

  /* Full deterministic radar pipeline: ledger -> value fit -> odds fit -> 200 bootstrap refits -> board + plans. */
  function computeRadar(snapshot, scenarioInput) {
    const asOfMs = Date.parse(snapshot.as_of + 'T00:00:00Z');
    const sc = Object.assign({}, DEFAULT_SCENARIO, scenarioInput || {});
    const ledger = ledgerOf(snapshot);
    const parentDisc = fitParentDiscount(ledger.oddsPeers);
    const vLad = valueLadder(ledger.cleanComps, asOfMs);
    const oLad = oddsLadder(ledger.oddsPeers, asOfMs);
    const valFit = vLad.fit, oddFit = oLad.fit, resQ = vLad.calibration.res_q;

    /* 200 seeded joint bootstrap refits for honest rank intervals. */
    const B = 200, rng = mulberry32(20261201), nRanked = ledger.rankedProtocols.length;
    const rankDraws = Array.from({ length: nRanked }, () => new Array(B));
    for (let b = 0; b < B; b++) {
      const vSamp = Array.from({ length: ledger.cleanComps.length }, () => ledger.cleanComps[Math.floor(rng() * ledger.cleanComps.length)]);
      const oSamp = Array.from({ length: ledger.oddsPeers.length }, () => ledger.oddsPeers[Math.floor(rng() * ledger.oddsPeers.length)]);
      const vf = fitValueSlice(vSamp, asOfMs, vLad.chosenOpts, {});
      const of = fitOddsSlice(oSamp, asOfMs, oLad.chosenOpts, {});
      const bVals = ledger.rankedProtocols.map((item, k) => {
        const p = item.protocol;
        const pMult = item.tier === 'offlist' ? parentDisc.multiplier : 1.0;
        return { idx: k, val: p.tvl_usd * Math.exp(vf.predictLogMult(p)) * conditionalLaunchOdds(p, of, asOfMs).token_odds * pMult, slug: p.slug };
      }).sort((a, c) => (c.val - a.val) || cmpStr(a.slug, c.slug));
      for (let rk = 0; rk < nRanked; rk++) rankDraws[bVals[rk].idx][b] = rk + 1;
    }

    const scored = ledger.rankedProtocols.map((item, idx) => {
      const p = item.protocol;
      const logBase = valFit.beta[0], logSize = valFit.beta[1] * Math.log(p.tvl_usd / BASE_TVL);
      const logCat = vLad.chosenOpts.catLambda ? (valFit.catEff[p.category || 'Other'] || 0) : 0;
      const mult = Math.exp(logBase + logSize + logCat);
      const valueIfLaunch = Math.max(1, Math.round(p.tvl_usd * mult));
      const o = conditionalLaunchOdds(p, oddFit, asOfMs);
      const pMult = item.tier === 'offlist' ? parentDisc.multiplier : 1.0;
      const implied = Math.max(1, Math.round(p.tvl_usd * mult * o.token_odds * pMult));
      return {
        slug: p.slug, name: p.name, category: p.category, family: catFamily(p.category), chains: p.chains,
        tvl_usd: p.tvl_usd, change_7d: p.change_7d, listed_at: p.listed_at,
        age_days: ageDays(asOfMs, p.listed_at), age_years: o.age_years === null ? null : roundTo(o.age_years, 2),
        age_imputed: o.age_imputed, tier: item.tier, lane: item.lane, lane_note: item.note,
        parent_discount: pMult, base_mult: roundTo(Math.exp(logBase), 4), size_mult: roundTo(Math.exp(logSize), 4),
        cat_mult: roundTo(Math.exp(logCat), 4), fitted_mult: roundTo(mult, 4), value_if_launch_usd: valueIfLaunch,
        p_now: o.p_now, p_later: o.p_later, token_odds: o.token_odds, implied_value_usd: implied,
        p10_usd: Math.max(1, Math.round(implied * Math.exp(resQ.p10))),
        p25_usd: Math.max(1, Math.round(implied * Math.exp(resQ.p25))),
        p75_usd: Math.max(1, Math.round(implied * Math.exp(resQ.p75))),
        p90_usd: Math.max(1, Math.round(implied * Math.exp(resQ.p90))),
        rank_lo: Math.round(quantile(rankDraws[idx], 0.10)), rank_hi: Math.round(quantile(rankDraws[idx], 0.90)),
        _protocol: p
      };
    }).sort((a, b) => (b.implied_value_usd - a.implied_value_usd) || cmpStr(a.slug, b.slug));

    let totalImplied = 0, totalTvl = 0;
    const verdicts = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    const rows = scored.map((r, idx) => {
      r.rank = idx + 1;
      if (r.rank_lo > r.rank) r.rank_lo = r.rank;
      if (r.rank_hi < r.rank) r.rank_hi = r.rank;
      const plan = farmPlan(r._protocol, r, sc);
      delete r._protocol;
      r.farm_plan = plan; r.farm_steps = plan.plain_steps;
      totalImplied += r.implied_value_usd; totalTvl += r.tvl_usd; verdicts[plan.verdict]++;
      return r;
    });

    const checksum = fnv1aHex(rows.map((r) => `${r.rank}:${r.slug}:${r.implied_value_usd}`).join('|'));
    const pricedComps = ledger.cleanComps.map((p) => {
      const predCap = Math.round(p.tvl_usd * Math.exp(valFit.predictLogMult(p)));
      return {
        slug: p.slug, name: p.name, symbol: p.symbol, category: p.category, family: catFamily(p.category),
        chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d, listed_at: p.listed_at,
        cap_tvl: roundTo(p.mcap_usd / p.tvl_usd, 4), model_cap_usd: predCap, cap_over_model: roundTo(p.mcap_usd / Math.max(1, predCap), 2)
      };
    }).sort((a, b) => (b.mcap_usd - a.mcap_usd) || cmpStr(a.slug, b.slug));

    const tokenTrades = ledger.tokenTrades.map(({ protocol: p, clean, note }) => ({
      slug: p.slug, name: p.name, symbol: p.symbol, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d, listed_at: p.listed_at,
      cap_tvl: roundTo(p.mcap_usd / p.tvl_usd, 4), clean, note
    })).sort((a, b) => (b.mcap_usd - a.mcap_usd) || cmpStr(a.slug, b.slug));

    const excluded = ledger.excluded.map(({ protocol: p, lane, reason }) => ({
      slug: p.slug, name: p.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, change_7d: p.change_7d, listed_at: p.listed_at, lane, reason
    })).sort((a, b) => (b.tvl_usd - a.tvl_usd) || cmpStr(a.slug, b.slug));

    return {
      meta: {
        model_version: 'radar-v2-huber', as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
        board_size: rows.length, total_tvl_usd: totalTvl, total_implied_usd: totalImplied, checksum, verdicts, scenario: sc
      },
      ledger: {
        total: ledger.total, accounted: ledger.accounted, counts: ledger.counts,
        watchlist_reproduced: ledger.watchlist_reproduced, watchlist_total: ledger.watchlist_total, watchlist_missed: ledger.watchlist_missed
      },
      parent_discount: parentDisc, value_ladder: vLad.rows, value_summary: vLad.summary, calibration: vLad.calibration,
      odds_ladder: oLad.rows, odds_summary: oLad.summary, odds_cohorts: oLad.cohorts,
      rows, priced_comps: pricedComps, token_trades: tokenTrades, excluded
    };
  }

  root.TokenRadarModel = {
    DEFAULT_SCENARIO, CHAIN_COSTS, ledgerOf, fitParentDiscount, valueLadder,
    oddsLadder, conditionalLaunchOdds, farmPlan, computeRadar, fnv1aHex
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
