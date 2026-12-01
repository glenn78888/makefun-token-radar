/* Stage 2 minimal browser scaffold — recomputes radar live from window.RADAR_SNAPSHOT via model.js. */
(function () {
  'use strict';
  var M = window.TokenRadarModel;
  var snap = window.RADAR_SNAPSHOT;
  var seal = window.RADAR_SEAL || {};
  var radar = M.computeRadar(snap);

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtUsd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }

  function render() {
    var root = document.getElementById('app');
    var hash = window.location.hash || '';
    var sealOk = radar.meta.checksum === seal.checksum && radar.rows.length === seal.board_size;

    var head = '<div class="wrap"><header><h1>Token Launch Radar</h1>' +
      '<div class="meta">Snapshot ' + esc(radar.meta.as_of) + ' · ' + esc(radar.meta.model_version) + '</div></header>' +
      '<div class="chips">' +
      '<span class="chip">' + (sealOk ? '✓ ' : '✗ ') + 'recomputed = board.json (' + radar.rows.length + ' rows, checksum ' + esc(radar.meta.checksum) + ')</span>' +
      '<span class="chip">✓ watchlist ' + radar.ledger.watchlist_reproduced + '/' + radar.ledger.watchlist_total + '</span>' +
      '<span class="chip">✓ ledger ' + radar.ledger.accounted + '/' + radar.ledger.total + '</span>' +
      '<span class="chip">WF miss x' + radar.value_summary.wf_miss + ' · Odds Brier ' + radar.odds_summary.wf_brier + '</span>' +
      '</div>';

    if (hash.indexOf('#p/') === 0) {
      var slug = hash.slice(3);
      var row = radar.rows.find(function (r) { return r.slug === slug; }) || radar.rows[0];
      var stepsHtml = row.farm_plan.steps.map(function (st, idx) {
        return '<tr><td>' + (idx + 1) + '</td><td><b>' + esc(st.tag) + '</b></td><td>' + esc(st.text) + '</td><td class="num">' + esc(st.cost_label) + '</td><td class="num">' + esc(st.time_label) + '</td></tr>';
      }).join('');
      root.innerHTML = head +
        '<div class="card"><h2>#' + row.rank + ' ' + esc(row.name) + ' · Implied ' + fmtUsd(row.implied_value_usd) + '</h2>' +
        '<p>TVL ' + fmtUsd(row.tvl_usd) + ' · If launch ' + fmtUsd(row.value_if_launch_usd) + ' · 2y Token odds ' + Math.round(row.token_odds * 100) + '% · Parent mult x' + row.parent_discount + '</p>' +
        '<table><thead><tr><th>#</th><th>Tag</th><th>Action</th><th class="num">Cost</th><th class="num">Time</th></tr></thead><tbody>' + stepsHtml + '</tbody></table></div></div>';
      return;
    }

    var rows = radar.rows;
    var subtitle = 'Top ranked pre-token protocols (' + rows.length + ' rows)';
    if (hash.indexOf('#f/') === 0) {
      rows = radar.rows.filter(function (r) { return r.farm_plan.verdict === 'FARM'; });
      subtitle = 'Filtered: FARM verdict (' + rows.length + ' rows)';
    }

    var body = rows.slice(0, 25).map(function (r) {
      var tb = r.tier === 'watchlist' ? 'b-watch' : (r.tier === 'offlist' ? 'b-off' : 'b-early');
      var tl = r.tier === 'watchlist' ? 'Watchlist' : (r.tier === 'offlist' ? 'Parent' : 'Early');
      var vb = r.farm_plan.verdict === 'FARM' ? 'b-farm' : (r.farm_plan.verdict === 'MARGINAL' ? 'b-marg' : 'b-skip');
      return '<tr><td class="num">' + r.rank + '</td><td><b>' + esc(r.name) + '</b> <span class="badge ' + tb + '">' + tl + '</span></td>' +
        '<td>' + esc(r.category || '-') + '</td><td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + Math.round(r.token_odds * 100) + '%</td><td class="num">' + fmtUsd(r.implied_value_usd) + '</td>' +
        '<td><span class="badge ' + vb + '">' + esc(r.farm_plan.verdict) + '</span></td></tr>';
    }).join('');

    root.innerHTML = head + '<div class="card"><h3>' + esc(subtitle) + '</h3>' +
      '<table><thead><tr><th class="num">#</th><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Odds</th><th class="num">Implied</th><th>Verdict</th></tr></thead><tbody>' + body + '</tbody></table></div></div>';
  }

  window.addEventListener('hashchange', render);
  render();
})();
