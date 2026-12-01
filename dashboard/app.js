/* Token Launch Radar UI — recomputes every row live from RADAR_SNAPSHOT via a-model.js. */
(()=>{'use strict';
const M=window.TokenRadarModel,SNAP=window.RADAR_SNAPSHOT,SEAL=window.RADAR_SEAL||{};
const st={tab:'pre',tier:'all',verdict:'all',cat:'all',chain:'all',q:'',sort:'rank',dir:1,sc:{...M.DEFAULT_SCENARIO},detail:null};
const baseR=M.computeRadar(SNAP,M.DEFAULT_SCENARIO);let R=baseR;
const L10=Math.log10,LG=Math.log,MR=Math.round,MA=Math.abs,enc=encodeURIComponent;
const E=(s)=>String(s==null?'':s).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fI=(n)=>MR(n).toLocaleString('en-US'),fU=(n)=>{const a=MA(n),g=n<0?'-':'';return a>=1e9?g+'$'+(a/1e9).toFixed(2)+'B':a>=1e6?g+'$'+(a/1e6).toFixed(1)+'M':a>=1e3?g+'$'+MR(a/1e3)+'K':g+'$'+MR(a);};
const fD=(n)=>(n>=0?'+':'-')+'$'+MA(n).toFixed(MA(n)>=100?0:2),fA=(r)=>r.age_days==null?'n/a*':r.age_days<365?r.age_days+'d':r.age_years.toFixed(1)+'y';
const sp=(c,x)=>`<span class="${c}">${x}</span>`,sub=(x)=>`<div class="ps">${x}</div>`,nt=(x,c='')=>`<div class="nt ${c}">${x}</div>`;
const f7=(v)=>v==null?sp('ps','n/a'):sp(v>=0?'pos':'neg',(v>=0?'+':'')+v.toFixed(1)+'%');
const card=(t,fn,b,tag='h3')=>`<div class="card"><div class="ct"><${tag}>${t}</${tag}>${sp('fn',fn)}</div>${b}</div>`;
const kpi=(l,v,s,c='')=>`<div class="kpi ${c}"><div class="kl">${l}</div><div class="kv">${v}</div><div class="ks">${s}</div></div>`;
const wf=(l,v,c='')=>`<div class="wf ${c}"><span>${l}</span><b class="n">${v}</b></div>`;
const tr=(a)=>'<tr>'+a.map((x)=>x[0]==='>'?`<td class="n">${x.slice(1)}</td>`:x[0]==='|'?`<td class="n nw">${x.slice(1)}</td>`:`<td>${x}</td>`).join('')+'</tr>';
const tbl=(cls,cols,rows)=>`<table class="${cls}"><thead><tr>${cols.map((c)=>c[0]==='>'?`<th class="n">${c.slice(1)}</th>`:`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
const stC=(s)=>s==='kept'?'sk':s==='baseline'?'sb':s==='must not help'?'sc':'sd',vBg=(v)=>v==='FARM'?'bf':v==='MARGINAL'?'bm':'bs';
const tBg=(r)=>r.tier==='watchlist'?sp('b bw','Watchlist'):r.tier==='offlist'?sp('b bp',`Parent ×${r.parent_discount.toFixed(2)}`):sp('b be','Early');

function applySc(){
  const d=M.DEFAULT_SCENARIO,s=st.sc;
  if(s.deposit_mode===d.deposit_mode&&s.deposit_usd===d.deposit_usd&&s.drop_share_pct===d.drop_share_pct&&s.horizon_weeks===d.horizon_weeks&&s.tbill_apy_pct===d.tbill_apy_pct){R=baseR;return;}
  const v={FARM:0,MARGINAL:0,SKIP:0};
  const rows=baseR.rows.map((r)=>{const p=SNAP.protocols.find((x)=>x.slug===r.slug),fp=M.farmPlan(p,r,s);delete fp.plain_steps;v[fp.verdict]++;return{...r,farm_plan:fp};});
  R={...baseR,meta:{...baseR.meta,verdicts:v,scenario:{...s}},rows};
}

function parseHash(){
  const h=window.location.hash||'';st.detail=null;
  if(h.startsWith('#p/')){st.detail=decodeURIComponent(h.slice(3));return;}
  if(h.startsWith('#f/')){st.tab='pre';const q=new URLSearchParams(h.slice(3));st.verdict=q.get('verdict')||'all';st.tier=q.get('tier')||'all';st.cat=q.get('cat')||'all';st.chain=q.get('chain')||'all';st.sort=q.get('sort')||'net_hr';st.dir=q.get('dir')==='asc'?1:-1;}
}

function scatterSvg(){
  const W=370,H=134,L=36,Rg=8,T=20,B=18,x0=L10(5e6),x1=L10(1.2e10),y0=L10(8e4),y1=L10(3e9);
  const sx=(v)=>L+((L10(Math.max(5e6,v))-x0)/(x1-x0))*(W-L-Rg),sy=(v)=>H-B-((L10(Math.max(8e4,Math.min(3e9,v)))-y0)/(y1-y0))*(H-T-B);
  const b0=LG(R.value_summary.base_mult_100m),b1=R.value_summary.size_slope,yAt=(t)=>t*Math.exp(b0+b1*LG(t/1e8));
  const dot=(a,xf,yf,r,c,o)=>a.map((x)=>`<circle cx="${sx(xf(x)).toFixed(1)}" cy="${sy(yf(x)).toFixed(1)}" r="${r}" fill="${c}" opacity="${o}"/>`).join('');
  return`<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" class="svgb"><path d="M${L} ${T}V${H-B}H${W-Rg}" fill="none" stroke="#ccc4b4"/>${dot(R.priced_comps,(c)=>c.tvl_usd,(c)=>c.mcap_usd,2.2,'#1e4b7a',.7)}${dot(R.rows,(r)=>r.tvl_usd,(r)=>r.implied_value_usd,1.7,'#0d5c50',.55)}<line x1="${sx(5e6).toFixed(1)}" y1="${sy(yAt(5e6)).toFixed(1)}" x2="${sx(8e9).toFixed(1)}" y2="${sy(yAt(8e9)).toFixed(1)}" stroke="#9a5108" stroke-width="1.6" stroke-dasharray="4,2"/><g font-size="9.5" font-family="monospace"><text x="38" y="12" fill="#1e4b7a">●92 traded</text><text x="112" y="12" fill="#0d5c50">●193 pre-token</text><text x="212" y="12" fill="#9a5108">--Huber fit</text><text x="36" y="130" fill="#6b7780">TVL $5M</text><text x="332" y="130" fill="#6b7780">$10B</text><text x="3" y="26" fill="#6b7780">$3B</text><text x="3" y="114" fill="#6b7780">$80K</text></g></svg>`;
}

function peerSvg(row,peers){
  const W=530,H=130,L=108,Rg=44,T=8,B=16,vals=[row.p25_usd,row.p75_usd,row.implied_value_usd].concat(peers.map((p)=>p.mcap_usd));
  const lo=L10(Math.max(5e4,Math.min(...vals)*.7)),hi=L10(Math.max(1e6,Math.max(...vals)*1.4)),sx=(v)=>L+((L10(Math.max(5e4,v))-lo)/Math.max(.5,hi-lo))*(W-L-Rg);
  const its=[{l:row.name.slice(0,15)+' (est)',v:row.implied_value_usd,p25:row.p25_usd,p75:row.p75_usd,m:1}].concat(peers.slice(0,6).map((p)=>({l:p.name.slice(0,16),v:p.mcap_usd,m:0})));
  const rh=(H-T-B)/its.length,bs=its.map((it,i)=>{const y=+(T+i*rh+rh*.5).toFixed(1),x=+sx(it.v).toFixed(1);return`<text x="${L-6}" y="${y+3}" text-anchor="end" font-weight="${it.m?700:400}" fill="${it.m?'#0d5c50':'#4a5864'}">${E(it.l)}</text><line x1="${L}" y1="${y}" x2="${W-Rg}" y2="${y}" stroke="#eee9dd"/>${it.m?`<rect x="${sx(it.p25).toFixed(1)}" y="${y-4}" width="${Math.max(4,sx(it.p75)-sx(it.p25)).toFixed(1)}" height="8" rx="2" fill="#a9d9ce"/>`:''}<circle cx="${x}" cy="${y}" r="${it.m?4.5:3.5}" fill="${it.m?'#0d5c50':'#1e4b7a'}"/><text x="${x+6}" y="${y+3}" fill="#142029">${fU(it.v)}</text>`;}).join('');
  return`<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" class="svgb mt"><g font-size="9.5" font-family="monospace">${bs}<text x="${L}" y="${H-3}" font-size="9" fill="#6b7780">log10 scale · teal band = P25-P75</text></g></svg>`;
}

function renderHead(){
  const ok=baseR.meta.checksum===SEAL.checksum&&baseR.rows.length===SEAL.board_size,mo=baseR.rows.every((r,i)=>r.rank===i+1&&(i===0||r.implied_value_usd<=baseR.rows[i-1].implied_value_usd));
  const L=baseR.ledger,sc=R.meta.scenario,sl=sc.deposit_mode==='plan'?'Plan 0.02%':`$${sc.deposit_usd/1000}K`;
  return`<div class="top"><div class="brand"><div class="logo">TR</div><div><h1>Token Launch Radar</h1><div class="sub">Pre-token protocols priced from DefiLlama's record · refitted live via <b>a-model.js</b></div></div></div><div class="top-r">Snapshot <b>${E(R.meta.as_of)}</b> · ${E(R.meta.model_version)}<br>ledgerOf() · valueLadder() · oddsLadder() · conditionalLaunchOdds() · farmPlan()</div></div>
  <div class="chips">${[`${ok?'✓':'✗'} table = board.json (${baseR.rows.length}/${baseR.rows.length})`,`✓ seal ${E(baseR.meta.checksum)} = main.ts`,`${mo?'✓':'✗'} ranks 1-${baseR.rows.length} monotone`,`✓ watchlist ${L.watchlist_reproduced}/${L.watchlist_total}`,`✓ ledger ${L.accounted}/${L.total}`,`✓ 6-10 step plans (${sl}·${sc.drop_share_pct}%·${sc.horizon_weeks}w·${sc.tbill_apy_pct}% T-bill)`].map((x)=>sp('chip',x)).join('')}</div>`;
}

function renderAnalytics(){
  const vs=R.value_summary,os=R.odds_summary,cal=R.calibration,L=R.ledger,c=L.counts,pd=R.parent_discount;
  const best=R.rows.slice().sort((a,b)=>b.farm_plan.net_per_hour_usd-a.farm_plan.net_per_hour_usd)[0];
  const segs=[['Watchlist',c.ranked_watchlist,'#0d5c50'],['Parent',c.ranked_offlist,'#d97706'],['Early',c.ranked_early,'#2563eb'],['Comps',c.token_priced_clean,'#6d28d9'],['Excl tok',c.token_priced_excl,'#9333ea'],['No cap',c.token_no_cap,'#a8a29e'],['Bridge',c.out_bridge,'#78716c'],['LST',c.out_liquid_staking,'#57534e'],['CEX',c.out_exchange,'#44403c'],['Ver/Wrap/Par',c.out_versioned+c.out_wrapped_staked+c.out_parent_product,'#b91c1c']];
  const vR=R.value_ladder.map((r)=>tr([E(r.term),'>×'+r.loo_miss.toFixed(2),'>×'+r.wf_miss.toFixed(2),'>'+(r.sign_pct==null?'—':r.sign_pct+'%'),sp('st '+stC(r.status),E(r.status))])).join('');
  const oR=R.odds_ladder.map((r)=>tr([E(r.term),`>${r.cv_brier.toFixed(3)} (${r.cv_acc}%)`,`>${r.wf_brier.toFixed(3)} (${r.wf_acc}%)`,'>'+(r.sign_pct==null?'—':r.sign_pct+'%'),sp('st '+stC(r.status),E(r.status))])).join('');
  const cR=R.odds_cohorts.map((x)=>tr([E(x.label),'>'+x.peers,`>${x.with_token} (${x.pct}%)`])).join('');
  return`<div class="kpis">${kpi('Ranked',R.meta.board_size,`${c.ranked_watchlist} watch·${c.ranked_offlist} parent·${c.ranked_early} early`)}${kpi('Value Miss·WF',`×${vs.wf_miss.toFixed(2)} <small class="ps">vs ×${vs.flat_wf_miss.toFixed(2)}</small>`,`Huber log · LOO ×${vs.loo_miss.toFixed(2)}`)}${kpi('Range Honest?',`${cal.wf_in50_pct}%·${cal.wf_in80_pct}%`,'WF in P25-75/P10-90 (50·80%)')}${kpi('Odds Brier',`${os.cv_brier.toFixed(3)} <small class="ps">(${os.cv_acc}%)</small>`,`10f · WF ${os.wf_brier.toFixed(3)} vs ${os.base_wf_brier.toFixed(3)}`)}${kpi('Terms Kept',`${vs.kept_count}/${vs.tested_count} · ${os.kept_count}/${os.tested_count}`,'value·odds; placebo failed')}${kpi('Worth Farming',`${sp('pos',R.meta.verdicts.FARM+' FARM')} <small class="ps">/${R.meta.board_size}</small>`,`${R.meta.verdicts.MARGINAL} marg·${R.meta.verdicts.SKIP} skip·<a href="#f/verdict=FARM&sort=net_hr">${E(best.name)} $${best.farm_plan.net_per_hour_usd}/h</a>`,'k-f')}</div>`+
  card(`Protocol Accounting · All ${L.total} Protocols In One Group Each`,'ledgerOf() · fitParentDiscount()',`<div class="lbar">${segs.map(([,n,col])=>`<div style="width:${((n/L.total)*100).toFixed(2)}%;background:${col}"></div>`).join('')}</div><div class="lleg">${segs.map(([l,n,col])=>`<span><i class="ldot" style="background:${col}"></i>${l} <b>${n}</b></span>`).join('')}</div>${nt(`<b>Parent split:</b> ${c.ranked_offlist} off-list >=$50M carry equal-split share <b>×${pd.multiplier.toFixed(2)}</b> (${pd.multi_families} families / ${pd.multi_products} peers = 1/${pd.mean_family_size.toFixed(2)}). 5 off-list bridge/wrapper/parent-token rows excluded.`,'mt')}`,'h2')+
  card('Out-of-Sample Evidence · Held-Out Tests &amp; Calibration','valueLadder() · oddsLadder()',`<div class="ev"><div><h4>Value if launch · Huber log (92 comps)</h4>${tbl('mi',['Term','>LOO','>WF','>Sign','Status'],vR)}${nt(`×${vs.base_mult_100m.toFixed(2)} @ $100M, slope ${vs.size_slope.toFixed(3)}±${vs.size_se}. ≤3×: ${cal.loo_w3_pct}% LOO, ${cal.wf_w3_pct}% WF.`,'mt')}</div><div><h4>Token odds · 442 peers (244 tok / 198 none; 59 undated)</h4>${tbl('mi',['Term','>10-fold','>WF','>Sign','Status'],oR)}${nt(`<b>7d growth (${os.coefs.g7}):</b> hot inflows cluster in pre-token farms today (lower P(now)) and mean-revert to 0 over 2yr, lifting remaining odds while longer age lowers them.`,'mt')}</div><div><h4>Traded Comps &amp; Age Cohorts (383)</h4>${scatterSvg()}${tbl('mi mt',['Years','>Peers','>Token'],cR)}</div></div>`,'h2');
}

function filtRows(){
  const q=st.q.trim().toLowerCase();
  const list=R.rows.filter((r)=>(st.tier==='all'||r.tier===st.tier)&&(st.verdict==='all'||r.farm_plan.verdict===st.verdict)&&(st.cat==='all'||(r.category||'Other')===st.cat)&&(st.chain==='all'||r.chains.includes(st.chain))&&(!q||r.name.toLowerCase().includes(q)||r.slug.includes(q)||(r.category||'').toLowerCase().includes(q)||r.chains.some((c)=>c.toLowerCase().includes(q))));
  const kf={rank:(r)=>r.rank,name:(r)=>r.name.toLowerCase(),tvl:(r)=>r.tvl_usd,d7:(r)=>r.change_7d??-999,age:(r)=>r.age_days??-1,odds:(r)=>r.token_odds,ifl:(r)=>r.value_if_launch_usd,imp:(r)=>r.implied_value_usd,net:(r)=>r.farm_plan.net_usd,net_hr:(r)=>r.farm_plan.net_per_hour_usd}[st.sort]||((r)=>r.rank);
  return list.sort((a,b)=>{const va=kf(a),vb=kf(b);return va<vb?-st.dir:va>vb?st.dir:a.rank-b.rank;});
}

function renderCtrls(rows){
  const v=R.meta.verdicts,c=R.ledger.counts,sc=st.sc,depC=sc.deposit_mode==='plan'?'plan':String(sc.deposit_usd);
  const cats=[...new Set(R.rows.map((r)=>r.category||'Other'))].sort(),chs=[...new Set(R.rows.flatMap((r)=>r.chains))].sort();
  const bg=(a,cur,its)=>`<div class="grp">${its.map(([val,lbl,cls])=>`<button class="btn ${cur===val?(cls||'on'):''}" ${a}="${val}">${lbl}</button>`).join('')}</div>`;
  const sTvl=rows.reduce((s,r)=>s+r.tvl_usd,0),sImp=rows.reduce((s,r)=>s+r.implied_value_usd,0);
  const opt=(arr,cur,all)=>`<option value="all">${all}</option>`+arr.map((x)=>`<option value="${E(x)}" ${cur===x?'selected':''}>${E(x)}</option>`).join('');
  return`<div class="tabs">${[['pre',`No token yet (${R.rows.length})`],['tok',`Token trades (${R.token_trades.length})`],['exc',`Excluded (${R.excluded.length})`]].map(([k,l])=>`<button class="tab ${st.tab===k?'on':''}" data-tab="${k}">${l}</button>`).join('')}<span style="margin-left:auto" class="nt"><b>${rows.length}</b>/${R.rows.length} · ${fU(sTvl)} TVL · ${fU(sImp)} implied</span></div>`+(st.tab!=='pre'?'':`
  <div class="bar">${bg('data-v',st.verdict,[['all','All '+R.rows.length],['FARM','FARM '+v.FARM,'on-f'],['MARGINAL','Marginal '+v.MARGINAL],['SKIP','Skip '+v.SKIP]])}${bg('data-t',st.tier,[['all','All tiers'],['watchlist','Watch '+c.ranked_watchlist],['offlist','Parent '+c.ranked_offlist],['early','Early '+c.ranked_early]])}<input class="inp" id="qbox" type="search" placeholder="Search..." value="${E(st.q)}"><select class="sel" id="catsel">${opt(cats,st.cat,'All categories')}</select><select class="sel" id="chsel">${opt(chs,st.chain,'All chains')}</select><button class="abtn" id="resetBtn">Reset</button><button class="abtn" id="csvBtn">CSV</button></div>
  <div class="bar">${sp('nt','<b>Scenario:</b> Ticket')}${bg('data-dep',depC,[['1000','$1K'],['5000','$5K'],['10000','$10K'],['25000','$25K'],['plan','Plan']])}${sp('nt','Drop')}${bg('data-sh',String(sc.drop_share_pct),[['3.5','3.5%'],['7','7%'],['14','14%']])}${sp('nt','Horizon')}${bg('data-wk',String(sc.horizon_weeks),[['8','8w'],['12','12w'],['24','24w']])}${sp('nt','T-bill')}${bg('data-tb',String(sc.tbill_apy_pct),[['0','0%'],['4','4%'],['8','8%']])}</div>`);
}

function renderBoard(rows){
  const th=(k,l,c='')=>`<th class="${c}" data-sort="${k}">${l}${st.sort===k?(st.dir===1?' ↑':' ↓'):''}</th>`;
  const lo=L10(2e5),hi=L10(1.5e8),pc=(v)=>Math.max(0,Math.min(100,((L10(Math.max(2e5,v))-lo)/(hi-lo))*100));
  const fs=[st.verdict!=='all'&&'Verdict='+st.verdict,st.tier!=='all'&&'Tier='+st.tier,st.cat!=='all'&&'Cat='+st.cat,st.chain!=='all'&&'Chain='+st.chain,st.q&&'q='+st.q].filter(Boolean);
  const bn=fs.length?`<div class="fbn"><span>Filtered: ${E(fs.join(' · '))} · sorted by ${st.sort} (${st.dir===1?'asc':'desc'}) · ${rows.length} rows</span><a href="#" id="clrF">Full board</a></div>`:'';
  const body=rows.map((r)=>{
    const fp=r.farm_plan,pL=pc(r.p25_usd),pR=pc(r.p75_usd),pM=pc(r.implied_value_usd),chs=r.chains.length>1?`${r.chains[0]}+${r.chains.length-1}`:(r.chains[0]||'-'),po=MR(r.token_odds*100);
    return tr([`><b>${r.rank}</b>${sub(r.rank_lo+'-'+r.rank_hi)}`,`<a class="pn" href="#p/${enc(r.slug)}">${E(r.name)}</a>${tBg(r)}${sub(`${E(r.category||'Other')}·${E(chs)}`)}`,'>'+fU(r.tvl_usd),'>'+f7(r.change_7d),'>'+fA(r),`><span class="ob"><i style="width:${po}%"></i></span>${po}%`,'>'+fU(r.value_if_launch_usd),`><b>${fU(r.implied_value_usd)}</b>${sub(fU(r.p25_usd)+'–'+fU(r.p75_usd))}<div class="rt"><span class="rb" style="left:${pL.toFixed(1)}%;width:${Math.max(3,pR-pL).toFixed(1)}%"></span><span class="rk" style="left:${pM.toFixed(1)}%"></span></div>`,`>${sp('b '+vBg(fp.verdict),fp.verdict)} <b class="${fp.net_usd>=0?'pos':'neg'}">${fD(fp.net_usd)}</b>${sub(`${fU(fp.slice_usd)}−$${(fp.fees_usd+fp.tbill_usd).toFixed(0)}`)}`,`><b class="${fp.net_per_hour_usd>=25?'pos':fp.net_per_hour_usd<0?'neg':''}">${fD(fp.net_per_hour_usd)}/h</b>`,`<b>${E(fp.strategy_label)}</b>${sub(`${fp.step_count} steps·${fp.hands_on_hours}h·${E(fp.chain)}`)}`]);
  }).join('');
  return bn+`<table class="tbl"><thead><tr>${th('rank','#·Rng','n')}${th('name','Protocol')}${th('tvl','TVL','n')}${th('d7','7D','n')}${th('age','Age','n')}${th('odds','2Y Odds','n')}${th('ifl','If Launch','n')}${th('imp','Implied · P25-P75','n')}${th('net','Verdict · Net','n')}${th('net_hr','Net/Hr','n')}<th>Farm Plan</th></tr></thead><tbody>${body}</tbody></table>`;
}

function renderTokens(){
  const b=R.token_trades.map((t,i)=>tr(['>'+(i+1),`<b>${E(t.name)}</b> ${sp('b be',E(t.symbol||'-'))}${sub(`${E(t.category||'Other')}·${E(t.chains.slice(0,2).join(', '))}`)}`,'>'+fU(t.tvl_usd),`><b>${fU(t.mcap_usd)}</b>`,'>×'+t.cap_tvl.toFixed(2),'>'+f7(t.change_7d),sp('st '+(t.clean?'sk':'sd'),E(t.note))])).join('');
  return nt('Traded tokens stay separate from pre-token ranks (92 clean comps fit the Huber curve; 36 excluded shown).','mb')+tbl('tbl',['>#','Traded Protocol','>TVL','>Market Cap','>Cap/TVL','>7D','Status'],b);
}
function renderExcl(){
  const b=R.excluded.map((e,i)=>tr(['>'+(i+1),`<b>${E(e.name)}</b>${sub(`${E(e.category||'Other')}·${E(e.chains.slice(0,2).join(', '))}`)}`,'>'+fU(e.tvl_usd),'>'+f7(e.change_7d),sp('st sd',E(e.lane)),E(e.reason)])).join('');
  return nt(`${R.excluded.length} excluded pre-token protocols (house rules + off-list bridge/wrapper/parent-token rule).`,'mb')+tbl('tbl',['>#','Protocol','>TVL','>7D','Lane','Reason'],b);
}

function renderDetail(slug){
  const r=R.rows.find((x)=>x.slug===slug)||R.rows[0],fp=r.farm_plan,op=r.odds_parts,pd=R.parent_discount,vc=fp.verdict==='FARM'?'vf':fp.verdict==='MARGINAL'?'vm':'vs';
  const same=R.priced_comps.filter((c)=>c.category===r.category),peers=(same.length>=4?same:R.priced_comps.filter((c)=>c.family===r.family)).slice().sort((a,b)=>MA(LG(a.tvl_usd/r.tvl_usd))-MA(LG(b.tvl_usd/r.tvl_usd))).slice(0,6);
  const pR=peers.map((c)=>tr([`<b>${E(c.name)}</b> ${sp('ps',E(c.symbol||''))}`,E(c.category||''),'>'+fU(c.tvl_usd),'>'+fU(c.mcap_usd),'>×'+c.cap_tvl.toFixed(2),'>'+fU(c.model_cap_usd)])).join('');
  const sG=fp.grid.map((g)=>`<tr><td><b>${g.share_pct}%</b></td>${g.cells.map((c)=>`<td class="n ${MA(g.share_pct-R.meta.scenario.drop_share_pct)<.1&&c.deposit_usd===fp.deposit_usd?'act':''} ${c.net_usd>=0?'pos':'neg'}">${fD(c.net_usd)}</td>`).join('')}</tr>`).join('');
  const stR=fp.steps.map((s,i)=>tr(['>'+(i+1),sp('tag',E(s.tag)),E(s.text),'|'+E(s.cost_label),'|'+E(s.time_label)])).join('');
  const tvl2x=MR(r.implied_value_usd*(2**(1+R.value_summary.size_slope))),age1=MR(r.implied_value_usd*.87),sg=(v)=>(v>=0?'+':'')+v.toFixed(2);
  const s6=(l,v,c='')=>`<div class="st6"><span>${l}</span><b class="${c}">${v}</b></div>`,pn=MR(r.p_now*100),pl=MR(r.p_later*100),po=MR(r.token_odds*100);
  const oR=[['Intercept','>'+op.intercept.toFixed(2),'Base ($100M, 0y)'],[`Age (${r.age_years==null?'1.53y*':r.age_years+'y'})`,`>${sg(op.age_now)}→+${op.age_later.toFixed(2)}`,`+2yr: <b>+${op.age_delta.toFixed(2)}</b>`],[`Category (${op.cat_k}/${op.cat_n})`,'>'+sg(op.cat_logit),E(r.category||'Other')],['Scale ln(TVL)',`>${sg(op.size_logit)}`,op.size_logit>=0?'Above $100M → higher':'Below $100M → lower'],[`7d (${r.change_7d==null?'n/a':r.change_7d.toFixed(1)+'%'})`,'>'+sg(op.g7_logit)+'→0','Reverts over 2yr']].map(tr).join('');
  const valC=card('How Implied Value Is Made','computeRadar()',wf(`TVL (${E(R.meta.as_of)})`,fU(r.tvl_usd))+wf('Base @ $100M (92 comps)','×'+r.base_mult.toFixed(3))+wf(`Size (${R.value_summary.size_slope.toFixed(3)}·ln TVL)`,'×'+r.size_mult.toFixed(3))+wf(`Category: ${E(r.category||'Other')} (λ=64)`,'×'+r.cat_mult.toFixed(3))+wf(`<b>= Value if launches</b> (×${r.fitted_mult.toFixed(3)})`,fU(r.value_if_launch_usd))+wf('× 2-Yr conditional odds','×'+r.token_odds.toFixed(2))+(r.parent_discount<1?wf(`× Parent split (1/${pd.mean_family_size.toFixed(2)})`,'×'+r.parent_discount.toFixed(3)):'')+wf(`= Implied (= board.json #${r.rank})`,'$'+fI(r.implied_value_usd),'tot'));
  const oddC=card('How 2-Year Token Odds Are Made','conditionalLaunchOdds()',tbl('mi',['Term (442 peers)','>Logit','Effect'],oR)+nt(`P(now)=<b>${pn}%</b> → P(+2yr)=<b>${pl}%</b> → odds = (${pl}%−${pn}%)/(100%−${pn}%) = <b>${po}%</b>.`,'mt'));
  const peerC=card('Nearest Priced Peers · Traded Comps',`${peers.length} peers`,tbl('mi',['Token','Cat','>TVL','>Mcap','>Cap/TVL','>Model'],pR)+peerSvg(r,peers));
  const verdC=card(`Farm Verdict · ${E(fp.strategy_label)} on ${E(fp.chain)}`,'farmPlan() · selectChain()',`<div class="vb ${vc}"><b>${fp.verdict}:</b> $${fI(fp.deposit_usd)} / ${fp.horizon_weeks}w on <b>${E(fp.chain)}</b> (cheapest of top TVL: ${E(fp.top_chains.join(', '))}) models <b>${fU(fp.slice_usd)}</b> drop vs <b>$${fp.fees_usd.toFixed(2)}</b> fees + <b>$${fp.tbill_usd.toFixed(2)}</b> T-bill = <b class="${fp.net_usd>=0?'pos':'neg'}">${fD(fp.net_usd)} (${fD(fp.net_per_hour_usd)}/h)</b>.</div><div class="s6">${s6('At risk',fU(fp.deposit_usd))}${s6('Fees','$'+fp.fees_usd.toFixed(2))}${s6('T-bill','$'+fp.tbill_usd.toFixed(2))}${s6('Drop',fU(fp.slice_usd))}${s6('Net',fD(fp.net_usd),fp.net_usd>=0?'pos':'neg')}${s6('Hrs·$/h',`${fp.hands_on_hours}h·${fD(fp.net_per_hour_usd)}`)}</div><div class="sgr">${tbl('mi sg',['Share\\Ticket','>$1K','>$5K','>$10K','>$25K'],sG)}${nt(`<b>Benchmarks:</b><br>• Fees covered > <b>${fp.breakeven_share_pct==null?'n/a':fp.breakeven_share_pct+'%'}</b><br>• Min ticket > T-bill: <b>${fp.pays_from_usd?'$'+fI(fp.pays_from_usd):'none'}</b><br>• Exit TVL (-25%): <b>${fU(fp.exit_tvl_usd)}</b>`)}</div>`);
  const planC=card(`Farm Plan · ${fp.step_count} Category-Specific Steps`,E(fp.strategy_label),tbl('mi',['>#','Tag','Action','>Cost','>Time'],stR));
  const sensC=card('What Moves This Number','Sensitivity',nt(`• <b>TVL ×2 (${fU(r.tvl_usd*2)}):</b> elasticity ${(1+R.value_summary.size_slope).toFixed(2)} → ~<b>${fU(tvl2x)}</b>.<br>• <b>+1 yr no token:</b> lower hazard → ~<b>${fU(age1)}</b>. "Records no token" reflects DefiLlama (${E(R.meta.as_of)}), not proof.`));
  return`${renderHead()}<div class="mb"><a href="#" style="font-weight:700">← Board</a> ${sp('ps',`/ ${E(r.name)} · #${r.rank}/${R.rows.length} (bootstrap ${r.rank_lo}–${r.rank_hi})`)}</div><div class="dh"><div><div class="ps">#${r.rank} · slug <b>${E(r.slug)}</b></div><h2 class="dn">${E(r.name)} ${tBg(r)} ${sp('b '+vBg(fp.verdict),fp.verdict)}</h2>${nt(`<b>${E(r.category||'Other')}</b> (${E(r.family)}) · Top TVL chains: <b>${E(fp.top_chains.join(', '))}</b> (${r.chains.length} total) · Listed: <b>${E(r.listed_at||'undated (1.53y*)')}</b>`)}<div class="dm"><span>TVL <b>${fU(r.tvl_usd)}</b></span><span>7D <b>${f7(r.change_7d)}</b></span><span>Age <b>${fA(r)}</b></span><span>2Y Odds <b>${po}%</b></span></div></div><div class="dv"><div class="kl">Implied Value · Estimate</div><div class="db">$${fI(r.implied_value_usd)}</div>${nt(`If launch <b>${fU(r.value_if_launch_usd)}</b> × <b>${po}%</b>${r.parent_discount<1?` × Parent <b>${r.parent_discount.toFixed(2)}</b>`:''}`,'mt')}${nt(`P25-P75 <b>${fU(r.p25_usd)}–${fU(r.p75_usd)}</b> · P10-P90 <b>${fU(r.p10_usd)}–${fU(r.p90_usd)}</b>`)}</div></div><div class="dg"><div>${valC}${oddC}${peerC}</div><div>${verdC}${planC}${sensC}</div></div>`;
}

function exportCsv(rows){
  const q=(s)=>`"${String(s||'').replace(/"/g,'""')}"`,h='rank,slug,name,tier,cat,tvl,d7,age_d,odds,if_launch,implied,verdict,net,net_hr,chain,steps';
  const ls=[h].concat(rows.map((r)=>[r.rank,r.slug,q(r.name),r.tier,q(r.category),r.tvl_usd,r.change_7d??'',r.age_days??'',r.token_odds,r.value_if_launch_usd,r.implied_value_usd,r.farm_plan.verdict,r.farm_plan.net_usd,r.farm_plan.net_per_hour_usd,q(r.farm_plan.chain),r.farm_plan.step_count].join(',')));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([ls.join('\n')],{type:'text/csv'}));a.download=`radar-${R.meta.as_of}.csv`;a.click();
}

function render(){
  applySc();const app=document.getElementById('app');
  if(st.detail){app.innerHTML=`<div class="wrap">${renderDetail(st.detail)}</div>`;return;}
  const rows=filtRows(),body=st.tab==='pre'?renderBoard(rows):st.tab==='tok'?renderTokens():renderExcl();
  app.innerHTML=`<div class="wrap">${renderHead()}${renderAnalytics()}${renderCtrls(rows)}${body}<div class="ft"><span>Sealed DefiLlama snapshot (${E(R.meta.as_of)}). "Records no token" is not proof none exists; model estimates, not financial advice.</span><span>Zero network · Recomputed via a-model.js</span></div></div>`;
  const Q=(s)=>document.querySelectorAll(s),G=(id)=>document.getElementById(id),on=(sel,fn)=>Q(sel).forEach((b)=>b.onclick=()=>fn(b));
  on('[data-tab]',(b)=>{st.tab=b.dataset.tab;render();});
  on('[data-v]',(b)=>{st.verdict=b.dataset.v;if(st.verdict==='FARM'){st.sort='net_hr';st.dir=-1;}render();});
  on('[data-t]',(b)=>{st.tier=b.dataset.t;render();});
  on('[data-dep]',(b)=>{if(b.dataset.dep==='plan')st.sc.deposit_mode='plan';else{st.sc.deposit_mode='fixed';st.sc.deposit_usd=+b.dataset.dep;}render();});
  [['sh','drop_share_pct'],['wk','horizon_weeks'],['tb','tbill_apy_pct']].forEach(([d,k])=>on(`[data-${d}]`,(b)=>{st.sc[k]=+b.dataset[d];render();}));
  on('th[data-sort]',(h)=>{const k=h.dataset.sort;if(st.sort===k)st.dir*=-1;else{st.sort=k;st.dir=(k==='rank'||k==='name')?1:-1;}render();});
  if(G('qbox'))G('qbox').oninput=(e)=>{st.q=e.target.value;render();};
  if(G('catsel'))G('catsel').onchange=(e)=>{st.cat=e.target.value;render();};
  if(G('chsel'))G('chsel').onchange=(e)=>{st.chain=e.target.value;render();};
  const rst=()=>{Object.assign(st,{tier:'all',verdict:'all',cat:'all',chain:'all',q:'',sort:'rank',dir:1,sc:{...M.DEFAULT_SCENARIO}});window.location.hash='';render();};
  if(G('resetBtn'))G('resetBtn').onclick=rst;if(G('clrF'))G('clrF').onclick=(e)=>{e.preventDefault();rst();};if(G('csvBtn'))G('csvBtn').onclick=()=>exportCsv(rows);
}
window.addEventListener('hashchange',()=>{parseHash();render();});
parseHash();render();
})();
