import { readFileSync, mkdirSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const snap = JSON.parse(readFileSync('kit/input/snapshot.json', 'utf8'));
const src = readFileSync('dashboard/model.js', 'utf8');
const sb = { Math, Date, Number, String, Array, Object, Set, RegExp, JSON };
sb.globalThis = sb;
vm.createContext(sb);
vm.runInContext(src, sb);
const radar = sb.TokenRadarModel.computeRadar(snap);

console.log('=== META ===');
console.log(radar.meta);
console.log('\n=== LEDGER (758 total) ===');
console.log(radar.ledger);
console.log('\n=== PARENT DISCOUNT (DATA-FITTED) ===');
console.log(radar.parent_discount);
console.log('\n=== VALUE LADDER (n=92 clean comps, Huber-IRLS log space) ===');
for (const r of radar.value_ladder) {
  console.log(`  ${r.term.padEnd(40)} ${r.status.padEnd(18)} LOO=x${r.loo_miss.toFixed(2)}(${r.loo_w3}%) WF=x${r.wf_miss.toFixed(2)}(${r.wf_w3}%) sign=${r.sign_pct ?? '-'}% coef=${r.coef ?? '-'}±${r.se ?? '-'}`);
}
console.log('Value summary:', radar.value_summary);
console.log('Calibration:', radar.calibration);

console.log('\n=== ODDS LADDER (n=442 non-excluded, 59 undated explicit) ===');
for (const r of radar.odds_ladder) {
  console.log(`  ${r.term.padEnd(36)} ${r.status.padEnd(18)} 10f=${r.cv_brier.toFixed(3)}(${r.cv_acc}%) WF=${r.wf_brier.toFixed(3)}(${r.wf_acc}%) sign=${r.sign_pct ?? '-'}% coef=${r.coef ?? '-'}±${r.se ?? '-'}`);
}
console.log('Odds summary:', radar.odds_summary);
console.log('Odds cohorts:', radar.odds_cohorts);

console.log('\n=== TOP 15 RANKED ROWS ===');
for (const r of radar.rows.slice(0, 15)) {
  const ageStr = r.age_years === null ? 'n/a*' : `${r.age_years.toFixed(1)}y`;
  const d7 = r.change_7d === null ? 'n/a' : `${r.change_7d >= 0 ? '+' : ''}${r.change_7d.toFixed(1)}%`;
  console.log(
    `  #${String(r.rank).padStart(2)} (${r.rank_lo}-${r.rank_hi}) ` +
    `${r.name.padEnd(28)} [${r.tier.padEnd(9)}] ` +
    `TVL=$${(r.tvl_usd/1e6).toFixed(1).padStart(6)}M 7d=${d7.padStart(6)} age=${ageStr.padStart(5)} ` +
    `odds=${String(Math.round(r.token_odds*100)).padStart(2)}% ` +
    `ifL=$${(r.value_if_launch_usd/1e6).toFixed(1).padStart(5)}M ` +
    `pDisc=${r.parent_discount.toFixed(2)} ` +
    `IMP=$${(r.implied_value_usd/1e6).toFixed(2).padStart(6)}M ` +
    `(${r.farm_plan.verdict} $${r.farm_plan.net_per_hour_usd}/h)`
  );
}

console.log('\n=== EXCLUDED OFF-LIST / PARENT PRODUCTS ===');
for (const e of radar.excluded.filter((x) => x.lane === 'out_parent_product' || x.reason.includes('Off-list'))) {
  console.log(`  ${e.slug.padEnd(30)} ${e.lane.padEnd(20)} ${e.reason}`);
}

console.log('\n=== FARM VERDICT DISTRIBUTION (default $5K, 7% drop, 12wk, 4% T-bill) ===');
console.log(radar.meta.verdicts);
const farms = radar.rows.filter((r) => r.farm_plan.verdict === 'FARM').sort((a, b) => b.farm_plan.net_per_hour_usd - a.farm_plan.net_per_hour_usd);
console.log(`Top 5 FARM rows by net/hr (${farms.length} total):`);
for (const r of farms.slice(0, 5)) {
  console.log(`  #${r.rank} ${r.name.padEnd(26)} TVL=$${(r.tvl_usd/1e6).toFixed(1)}M imp=$${(r.implied_value_usd/1e6).toFixed(2)}M slice=$${r.farm_plan.slice_usd} fees=$${r.farm_plan.fees_usd} tbill=$${r.farm_plan.tbill_usd} net=$${r.farm_plan.net_usd} ($${r.farm_plan.net_per_hour_usd}/h)`);
}

// Prep out/data.js + out/dashboard/ so Chrome can capture Stage 2 screenshots
mkdirSync('out/dashboard', { recursive: true });
const seal = {
  checksum: radar.meta.checksum,
  board_size: radar.meta.board_size,
  total_implied_usd: radar.meta.total_implied_usd,
  watchlist_reproduced: radar.ledger.watchlist_reproduced,
  watchlist_total: radar.ledger.watchlist_total,
  ledger_total: radar.ledger.accounted,
};
writeFileSync('out/data.js', `window.RADAR_SNAPSHOT=${JSON.stringify(snap)};\nwindow.RADAR_SEAL=${JSON.stringify(seal)};\n`);
for (const f of readdirSync('dashboard')) copyFileSync(join('dashboard', f), join('out/dashboard', f));
