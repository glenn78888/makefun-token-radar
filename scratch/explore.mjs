import { readFileSync } from 'node:fs';

const snap = JSON.parse(readFileSync('kit/input/snapshot.json', 'utf8'));
console.log('=== SNAPSHOT META ===');
console.log({
  as_of: snap.as_of,
  source: snap.source,
  floor_usd: snap.floor_usd,
  protocols_count: snap.protocols.length,
  watchlist_count: snap.watchlist.length,
});

const watchSet = new Set(snap.watchlist);

const EXCLUDED_CATS = new Set([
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

function classifyLane(p) {
  const hasToken = p.gecko_id !== null || p.symbol !== null;
  const hasUsableCap = hasToken && typeof p.mcap_usd === 'number' && p.mcap_usd > 0;
  if (hasToken) {
    if (hasUsableCap) return 'token_priced';
    return 'token_no_cap';
  }
  // Pre-token (no gecko_id and no symbol)
  if (p.mcap_usd !== null && p.mcap_usd > 0) return 'pretoken_but_mcap';
  if (p.category === 'Bridge' || p.category === 'Canonical Bridge') return 'out_bridge';
  if (p.category === 'Liquid Staking' || p.category === 'Liquid Restaking' || p.category === 'Restaked BTC') return 'out_liquid_staking';
  if (p.category === 'CEX' || EXCHANGE_PREFIX_RE.test(p.name)) return 'out_exchange';
  if (VERSIONED_RE.test(p.name)) return 'out_versioned';
  if (WRAPPED_STAKED_RE.test(p.name)) return 'out_wrapped_staked';
  if (watchSet.has(p.slug)) return 'ranked_watchlist';
  if (p.tvl_usd >= snap.floor_usd) return 'ranked_offlist_above_floor';
  return 'ranked_early_below_floor';
}

const lanes = new Map();
for (const p of snap.protocols) {
  const lane = classifyLane(p);
  if (!lanes.has(lane)) lanes.set(lane, []);
  lanes.get(lane).push(p);
}

console.log('\n=== LANE COUNTS (all 758) ===');
let total = 0;
for (const [k, arr] of [...lanes.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(`  ${k.padEnd(28)} ${String(arr.length).padStart(4)}`);
  total += arr.length;
}
console.log(`  TOTAL                        ${String(total).padStart(4)}`);

// Verify watchlist rule reproduction
const rulePassAboveFloor = snap.protocols.filter((p) => {
  if (p.tvl_usd < snap.floor_usd) return false;
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (EXCLUDED_CATS.has(p.category ?? '')) return false;
  if (VERSIONED_RE.test(p.name)) return false;
  if (WRAPPED_STAKED_RE.test(p.name)) return false;
  if (EXCHANGE_PREFIX_RE.test(p.name)) return false;
  return true;
});
const missedWatch = snap.watchlist.filter((s) => !rulePassAboveFloor.some((p) => p.slug === s));
const extraNotInWatch = rulePassAboveFloor.filter((p) => !watchSet.has(p.slug));
console.log('\n=== WATCHLIST RULE CHECK ===');
console.log('Watchlist slugs missed by observable rule:', missedWatch);
console.log(`Observable-rule pass above floor: ${rulePassAboveFloor.length} (40 watchlist + ${extraNotInWatch.length} off-list presumed parentProtocol)`);
console.log('Off-list above floor protocols:');
for (const p of extraNotInWatch.sort((a, b) => b.tvl_usd - a.tvl_usd)) {
  console.log(`  ${p.slug.padEnd(32)} $${(p.tvl_usd / 1e6).toFixed(1).padStart(7)}M  cat=${p.category}  listed=${p.listed_at}  7d=${p.change_7d}`);
}

// Check excluded categories among token_priced
const tokenPricedAll = lanes.get('token_priced') || [];
const tokenPricedClean = tokenPricedAll.filter((p) => {
  if (EXCLUDED_CATS.has(p.category ?? '')) return false;
  if (VERSIONED_RE.test(p.name)) return false;
  if (WRAPPED_STAKED_RE.test(p.name)) return false;
  if (EXCHANGE_PREFIX_RE.test(p.name)) return false;
  return true;
});
console.log('\n=== PRICED COMPS BREAKDOWN ===');
console.log(`All token_priced (mcap_usd > 0): ${tokenPricedAll.length}`);
console.log(`Clean non-excluded token_priced: ${tokenPricedClean.length}`);
const excludedPriced = tokenPricedAll.filter((p) => !tokenPricedClean.includes(p));
console.log(`Excluded token_priced (${excludedPriced.length}):`);
for (const p of excludedPriced) {
  console.log(`  ${p.slug.padEnd(30)} cat=${String(p.category).padEnd(18)} tvl=$${(p.tvl_usd/1e6).toFixed(1)}M mcap=$${(p.mcap_usd/1e6).toFixed(1)}M ratio=${(p.mcap_usd/p.tvl_usd).toFixed(2)}`);
}

// Check ratios of clean priced comps
const ratios = tokenPricedClean.map((p) => ({
  slug: p.slug,
  name: p.name,
  cat: p.category,
  tvl: p.tvl_usd,
  mcap: p.mcap_usd,
  ratio: p.mcap_usd / p.tvl_usd,
  listed_at: p.listed_at,
  change_7d: p.change_7d,
})).sort((a, b) => a.ratio - b.ratio);

const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
console.log('\n=== CLEAN COMPS RATIO STATS ===');
console.log('Count:', ratios.length);
console.log('Dated count:', ratios.filter((r) => r.listed_at !== null).length);
console.log('Min ratio:', ratios[0].ratio.toFixed(5), ratios[0].slug);
console.log('P10 ratio:', ratios[Math.floor(ratios.length * 0.1)].ratio.toFixed(4));
console.log('Median ratio:', median(ratios.map((r) => r.ratio)).toFixed(4));
console.log('P90 ratio:', ratios[Math.floor(ratios.length * 0.9)].ratio.toFixed(4));
console.log('Max ratio:', ratios[ratios.length - 1].ratio.toFixed(2), ratios[ratios.length - 1].slug);
console.log('Top 5 highest ratio comps:');
for (const r of ratios.slice(-5).reverse()) {
  console.log(`  ${r.slug.padEnd(28)} cat=${String(r.cat).padEnd(18)} tvl=$${(r.tvl/1e6).toFixed(1)}M mcap=$${(r.mcap/1e6).toFixed(1)}M ratio=${r.ratio.toFixed(2)}`);
}
console.log('Bottom 5 lowest ratio comps:');
for (const r of ratios.slice(0, 5)) {
  console.log(`  ${r.slug.padEnd(28)} cat=${String(r.cat).padEnd(18)} tvl=$${(r.tvl/1e6).toFixed(1)}M mcap=$${(r.mcap/1e6).toFixed(1)}M ratio=${r.ratio.toFixed(5)}`);
}

// Check all non-excluded protocols (for token odds)
const nonExcludedAll = snap.protocols.filter((p) => {
  if (EXCLUDED_CATS.has(p.category ?? '')) return false;
  if (VERSIONED_RE.test(p.name)) return false;
  if (WRAPPED_STAKED_RE.test(p.name)) return false;
  if (EXCHANGE_PREFIX_RE.test(p.name)) return false;
  return true;
});
const nonExcludedDated = nonExcludedAll.filter((p) => p.listed_at !== null);
const hasTok = (p) => p.gecko_id !== null || p.symbol !== null;
console.log('\n=== TOKEN ODDS UNIVERSE (NON-EXCLUDED) ===');
console.log(`All non-excluded: ${nonExcludedAll.length} (hasToken=${nonExcludedAll.filter(hasTok).length}, noToken=${nonExcludedAll.filter((p) => !hasTok(p)).length})`);
console.log(`Dated non-excluded: ${nonExcludedDated.length} (hasToken=${nonExcludedDated.filter(hasTok).length}, noToken=${nonExcludedDated.filter((p) => !hasTok(p)).length})`);

// Age buckets of dated non-excluded
const asOfMs = Date.parse(`${snap.as_of}T00:00:00Z`);
const ageYears = (p) => (p.listed_at ? Math.max(0, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / (86400e3 * 365.25)) : null);
const buckets = [
  ['0 to 1 yr', 0, 1],
  ['1 to 2 yr', 1, 2],
  ['2 to 3 yr', 2, 3],
  ['3+ yr', 3, 99],
];
console.log('\n=== AGE COHORT TOKEN SHARE (NON-EXCLUDED DATED) ===');
for (const [label, lo, hi] of buckets) {
  const grp = nonExcludedDated.filter((p) => {
    const y = ageYears(p);
    return y >= lo && y < hi;
  });
  const tok = grp.filter(hasTok).length;
  console.log(`  ${label.padEnd(12)} n=${String(grp.length).padStart(3)}  withToken=${String(tok).padStart(3)} (${((tok / grp.length) * 100).toFixed(1)}%)`);
}

// Check categories across ranked + clean comps
const catCounts = new Map();
for (const p of nonExcludedAll) {
  const c = p.category ?? 'Uncategorized';
  if (!catCounts.has(c)) catCounts.set(c, { pre: 0, tok: 0, priced: 0 });
  const row = catCounts.get(c);
  if (!hasTok(p)) row.pre++;
  else {
    row.tok++;
    if (p.mcap_usd !== null && p.mcap_usd > 0) row.priced++;
  }
}
console.log('\n=== CATEGORY BREAKDOWN (NON-EXCLUDED) ===');
for (const [c, v] of [...catCounts.entries()].sort((a, b) => (b[1].pre + b[1].tok) - (a[1].pre + a[1].tok))) {
  if (v.pre + v.tok >= 4) {
    console.log(`  ${c.padEnd(26)} pre=${String(v.pre).padStart(3)}  tok=${String(v.tok).padStart(3)}  priced=${String(v.priced).padStart(3)}  tokShare=${((v.tok/(v.pre+v.tok))*100).toFixed(0).padStart(3)}%`);
  }
}

// Check change_7d nulls and listed_at nulls among ranked protocols
const ranked = [
  ...(lanes.get('ranked_watchlist') || []),
  ...(lanes.get('ranked_offlist_above_floor') || []),
  ...(lanes.get('ranked_early_below_floor') || []),
];
console.log('\n=== RANKED CANDIDATES SUMMARY ===');
console.log(`Total ranked pre-token: ${ranked.length} (watchlist=${(lanes.get('ranked_watchlist')||[]).length}, off-list=${(lanes.get('ranked_offlist_above_floor')||[]).length}, early=${(lanes.get('ranked_early_below_floor')||[]).length})`);
console.log(`Null listed_at in ranked: ${ranked.filter((p) => p.listed_at === null).length}`);
console.log(`Null change_7d in ranked: ${ranked.filter((p) => p.change_7d === null).length}`);
console.log(`Unique chains in ranked: ${new Set(ranked.flatMap((p) => p.chains)).size}`);
const topChains = new Map();
for (const p of ranked) {
  for (const ch of p.chains) topChains.set(ch, (topChains.get(ch) || 0) + 1);
}
console.log('Top 15 chains in ranked:', [...topChains.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k}(${v})`).join(', '));
