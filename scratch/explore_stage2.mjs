import { readFileSync } from 'node:fs';

const snap = JSON.parse(readFileSync('kit/input/snapshot.json', 'utf8'));
const watchSet = new Set(snap.watchlist);
const asOfMs = Date.parse(`${snap.as_of}T00:00:00Z`);
const DAY_MS = 86_400_000;

const BASE_EXCLUDED_CATS = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const VERSIONED_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_STAKED_RE = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

// 1. Inspect ALL categories in snapshot and see which ones are bridge/wrapper/stablecoin-wrapper
const allCats = new Map();
for (const p of snap.protocols) {
  const c = p.category ?? '(null)';
  if (!allCats.has(c)) allCats.set(c, { total: 0, watch: 0, offlist: 0, early: 0, tok: 0 });
  const r = allCats.get(c);
  r.total++;
  const hasTok = p.gecko_id !== null || p.symbol !== null;
  if (hasTok) r.tok++;
  else if (watchSet.has(p.slug)) r.watch++;
  else if (!BASE_EXCLUDED_CATS.has(c) && !VERSIONED_RE.test(p.name) && !WRAPPED_STAKED_RE.test(p.name) && !EXCHANGE_PREFIX_RE.test(p.name)) {
    if (p.tvl_usd >= snap.floor_usd) r.offlist++;
    else r.early++;
  }
}
console.log('=== ALL CATEGORIES WITH OFF-LIST OR BRIDGE/WRAPPER/STABLE ===');
for (const [c, r] of [...allCats.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (r.offlist > 0 || /bridge|wrap|stak|stable|btc|eth|cex/i.test(c)) {
    console.log(`  ${c.padEnd(28)} tot=${String(r.total).padStart(3)} watch=${String(r.watch).padStart(2)} off=${String(r.offlist).padStart(2)} early=${String(r.early).padStart(2)} tok=${String(r.tok).padStart(3)}`);
  }
}

// 2. Inspect ALL 20 off-list protocols in full detail
console.log('\n=== ALL 20 OFF-LIST ABOVE-FLOOR PROTOCOLS ===');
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
  // Find same-prefix or word-overlap siblings in snapshot that already have tokens!
  const firstWord = p.name.toLowerCase().split(/\s+/)[0];
  const slugHead = p.slug.split('-')[0];
  const siblings = snap.protocols.filter((q) =>
    q.slug !== p.slug &&
    (q.slug.startsWith(slugHead + '-') || q.slug === slugHead || q.name.toLowerCase().startsWith(firstWord + ' ') || q.name.toLowerCase() === firstWord)
  );
  const tokSibs = siblings.filter((q) => q.gecko_id !== null || q.symbol !== null).map((q) => `${q.slug}(${q.symbol || q.gecko_id})`);
  const allSibs = siblings.map((q) => q.slug);
  console.log(`  ${p.slug.padEnd(30)} | ${p.name.padEnd(30)} | ${String(p.category).padEnd(25)} | $${(p.tvl_usd/1e6).toFixed(1).padStart(7)}M | tokSibs=[${tokSibs.join(',')}] | allSibs=[${allSibs.slice(0,3).join(',')}]`);
}

// 3. Also check early (<50M) protocols in Cross Chain Bridge / Stablecoin Wrapper / Wrapper categories or with dollar/wrapper names
console.log('\n=== EARLY PROTOCOLS IN BRIDGE/WRAPPER/STABLECOIN-WRAPPER OR DOLLAR-TICKER NAMES ===');
const early = snap.protocols.filter((p) =>
  p.tvl_usd < snap.floor_usd &&
  p.gecko_id === null && p.symbol === null &&
  !BASE_EXCLUDED_CATS.has(p.category ?? '') &&
  !VERSIONED_RE.test(p.name) &&
  !WRAPPED_STAKED_RE.test(p.name) &&
  !EXCHANGE_PREFIX_RE.test(p.name)
);
for (const p of early) {
  if (/bridge|wrap|stablecoin wrapper/i.test(p.category ?? '') || /\b(usd[a-z0-9]*|usdcx|thusd|avusd)\b/i.test(p.name) || /wrap|bridge|gateway/i.test(p.name)) {
    console.log(`  ${p.slug.padEnd(30)} | ${p.name.padEnd(30)} | ${String(p.category).padEnd(25)} | $${(p.tvl_usd/1e6).toFixed(1).padStart(6)}M`);
  }
}

// 4. Inspect parent-sibling pattern across the ENTIRE snapshot to see how a data-fitted parent discount works!
// Look at multi-product families in snapshot (sharing first slug token of length >= 4)
const byHead = new Map();
for (const p of snap.protocols) {
  if (BASE_EXCLUDED_CATS.has(p.category ?? '')) continue;
  const head = p.slug.split('-')[0];
  if (head.length < 4) continue;
  if (!byHead.has(head)) byHead.set(head, []);
  byHead.get(head).push(p);
}
let multiTotal = 0, multiWithTok = 0, singleTotal = 0, singleWithTok = 0;
let multiHasTokParent = 0, multiSubHasOwnTok = 0;
for (const [head, arr] of byHead.entries()) {
  if (arr.length === 1) {
    singleTotal++;
    if (arr[0].gecko_id || arr[0].symbol) singleWithTok++;
  } else {
    // Check if family has >=1 protocol with a token
    const tokCount = arr.filter((p) => p.gecko_id || p.symbol).length;
    for (const p of arr) {
      multiTotal++;
      if (p.gecko_id || p.symbol) multiWithTok++;
    }
    if (tokCount >= 1) {
      // Additional products in a family that already has a token: how often do they have a DISTINCT token (distinct gecko_id)?
      const distinctGeckos = new Set(arr.map((p) => p.gecko_id).filter(Boolean)).size;
      multiHasTokParent += (arr.length - 1);
      multiSubHasOwnTok += Math.max(0, distinctGeckos - 1);
    }
  }
}
console.log('\n=== DATA-FITTED PARENT / MULTI-PRODUCT STATS ===');
console.log(`Standalone (unique slug prefix): ${singleWithTok}/${singleTotal} = ${(singleWithTok/singleTotal).toFixed(3)} record a token`);
console.log(`Multi-product family members:    ${multiWithTok}/${multiTotal} = ${(multiWithTok/multiTotal).toFixed(3)} record a token`);
console.log(`Ratio multi / standalone:        ${((multiWithTok/multiTotal) / (singleWithTok/singleTotal)).toFixed(3)}`);
console.log(`Extra products in token-bearing families having a distinct gecko_id: ${multiSubHasOwnTok}/${multiHasTokParent} = ${(multiSubHasOwnTok/multiHasTokParent).toFixed(3)}`);

// Also check: among protocols with >=$50M TVL that pass observable rules, 40 are standalone (watchlist) and 20 have parentProtocol.
// What share of multi-product protocols vs standalone protocols in non-excluded universe have a DISTINCT token per product?
let allMultiProducts = 0, allDistinctGeckos = 0;
for (const [, arr] of byHead.entries()) {
  if (arr.length >= 2) {
    allMultiProducts += arr.length;
    allDistinctGeckos += new Set(arr.map((p) => p.gecko_id || p.symbol).filter(Boolean)).size;
  }
}
console.log(`Distinct tokens per product in multi-product families: ${allDistinctGeckos}/${allMultiProducts} = ${(allDistinctGeckos/allMultiProducts).toFixed(3)} vs standalone ${(singleWithTok/singleTotal).toFixed(3)} -> ratio ${((allDistinctGeckos/allMultiProducts)/(singleWithTok/singleTotal)).toFixed(3)}`);
