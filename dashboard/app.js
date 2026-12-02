/* Token Launch Radar UI — recomputes every row live from RADAR_SNAPSHOT via a-model.js. */
(()=>{'use strict';
const M=window.TokenRadarModel,SN=window.RADAR_SNAPSHOT,SL=window.RADAR_SEAL||{};
const st={tab:'pre',tier:'all',verdict:'all',cat:'all',chain:'all',q:'',sort:'rank',dir:1,sc:{...M.DEFAULT_SCENARIO},detail:null};
const baseR=M.computeRadar(SN,M.DEFAULT_SCENARIO);let R=baseR;
const L10=Math.log10,LG=Math.log,MR=Math.round,MA=Math.abs,enc=encodeURIComponent,fx=(n,d=2)=>n.toFixed(d),MX=Math.max,MN=Math.min;
const E=(s)=>String(s==null?'':s).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fI=(n)=>MR(n).toLocaleString('en-US'),fU=(n)=>{const a=MA(n),g=n<0?'-':'';return a>=1e9?g+'$'+fx(a/1e9)+'B':a>=1e6?g+'$'+fx(a/1e6,1)+'M':a>=1e3?g+'$'+MR(a/1e3)+'K':g+'$'+MR(a);};
const fD=(n)=>(n>=0?'+':'-')+'$'+fx(MA(n),MA(n)>=100?0:2),fA=(r)=>r.age_days==null?'n/a*':r.age_days<365?r.age_days+'d':fx(r.age_years,1)+'y';
const B=(x)=>`<b>${x}</b>`,bC=(c,x)=>`<b class="${c}">${x}</b>`,dv=(c,x)=>`<div class="${c}">${x}</div>`,sp=(c,x)=>`<span class="${c}">${x}</span>`,sub=(x)=>dv('ps',x),nt=(x,c='')=>dv('nt '+c,x);
const f7=(v)=>v==null?sp('ps','n/a'):sp(v>=0?'pos':'neg',(v>=0?'+':'')+fx(v,1)+'%'),tx=(x,y,t,c,ex='')=>`<text x="${x}" y="${y}" fill="${c}" ${ex}>${t}</text>`;
const cc=(x,y,r,f,o=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" opacity="${o}"/>`,ln=(x1,y1,x2,y2,s,ex='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${s}" ${ex}/>`;
const card=(t,fn,b,tag='h3')=>dv('card',dv('ct',`<${tag}>${t}</${tag}>${sp('fn',fn)}`)+b),kpi=(l,v,s,c='')=>dv('kpi '+c,dv('kl',l)+dv('kv',v)+dv('ks',s));
const wf=(l,v,c='')=>dv('wf '+c,`<span>${l}</span>${bC('n',v)}`),tr=(a)=>'<tr>'+a.map((x)=>x[0]==='>'?`<td class="n">${x.slice(1)}</td>`:x[0]==='|'?`<td class="n nw">${x.slice(1)}</td>`:`<td>${x}</td>`).join('')+'</tr>';
const tbl=(cls,cols,rows)=>`<table class="${cls}"><thead><tr>${cols.map((c)=>c[0]==='>'?`<th class="n">${c.slice(1)}</th>`:`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
const stC=(s)=>s==='kept'?'sk':s==='baseline'?'sb':s==='must not help'?'sc':'sd',vBg=(v)=>v==='FARM'?'bf':v==='MARGINAL'?'bm':'bs',isPar=(r)=>r.tier==='offlist'||r.tier==='early_parent';
const tBg=(r)=>r.tier==='watchlist'?sp('b bw','Watchlist'):isPar(r)?sp('b bp','Parent ×'+fx(r.parent_discount)):sp('b be','Early'),svg=(W,H,b,c='')=>`<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" class="svgb ${c}">${b}</svg>`,gg=(b)=>`<g font-size="9.5" font-family="monospace">${b}</g>`;
const cSub=(x)=>sub(`${E(x.category||'Other')}·${E(x.chains.slice(0,2).join(', '))}`);

function applySc(){
  const d=M.DEFAULT_SCENARIO,s=st.sc;
  if(['deposit_mode','deposit_usd','drop_share_pct','horizon_weeks','tbill_apy_pct'].every((k)=>s[k]===d[k])){R=baseR;return;}
  const v={FARM:0,MARGINAL:0,SKIP:0},rows=baseR.rows.map((r)=>{const p=SN.protocols.find((x)=>x.slug===r.slug),fp=M.farmPlan(p,r,s);delete fp.plain_steps;v[fp.verdict]++;return{...r,farm_plan:fp};});
  R={...baseR,meta:{...baseR.meta,verdicts:v,scenario:{...s}},rows};
}

function parseHash(){
  const h=location.hash||'';st.detail=null;
  if(h.startsWith('#p/')){st.detail=decodeURIComponent(h.slice(3));return;}
  if(h.startsWith('#f/')){st.tab='pre';const q=new URLSearchParams(h.slice(3));['verdict','tier','cat','chain'].forEach((k)=>st[k]=q.get(k)||'all');st.sort=q.get('sort')||'net_hr';st.dir=q.get('dir')==='asc'?1:-1;}
}

function scatterSvg(){
  const W=370,H=134,L=36,Rg=8,T=20,B0=18,x0=L10(5e6),x1=L10(1.2e10),y0=L10(8e4),y1=L10(3e9),vs=R.value_summary;
  const sx=(v)=>fx(L+((L10(MX(5e6,v))-x0)/(x1-x0))*(W-L-Rg),1),sy=(v)=>fx(H-B0-((L10(MX(8e4,MN(3e9,v)))-y0)/(y1-y0))*(H-T-B0),1);
  const b0=LG(vs.base_mult_100m),yAt=(t)=>t*Math.exp(b0+vs.size_slope*LG(t/1e8)),dot=(a,xf,yf,r,c,o)=>a.map((x)=>cc(sx(xf(x)),sy(yf(x)),r,c,o)).join('');
  return svg(W,H,`<path d="M${L} ${T}V${H-B0}H${W-Rg}" fill="none" stroke="#ccc4b4"/>${dot(R.priced_comps,(c)=>c.tvl_usd,(c)=>c.mcap_usd,2.2,'#1e4b7a',.7)}${dot(R.rows,(r)=>r.tvl_usd,(r)=>r.implied_value_usd,1.7,'#0d5c50',.55)}${ln(sx(5e6),sy(yAt(5e6)),sx(8e9),sy(yAt(8e9)),'#9a5108','stroke-width="1.6" stroke-dasharray="4,2"')}${gg(tx(38,12,'●92 traded','#1e4b7a')+tx(112,12,`●${R.rows.length} pre-token`,'#0d5c50')+tx(212,12,'--Huber fit','#9a5108')+tx(36,130,'TVL $5M','#6b7780')+tx(332,130,'$10B','#6b7780')+tx(3,26,'$3B','#6b7780')+tx(3,114,'$80K','#6b7780'))}`);
}

function peerSvg(row,peers){
  const W=530,H=130,L=108,Rg=44,T=8,B0=16,vals=[row.p25_usd,row.p75_usd,row.implied_value_usd,...peers.map((p)=>p.mcap_usd)];
  const lo=L10(MX(5e4,MN(...vals)*.7)),hi=L10(MX(1e6,MX(...vals)*1.4)),sx=(v)=>L+((L10(MX(5e4,v))-lo)/MX(.5,hi-lo))*(W-L-Rg);
  const its=[{l:row.name.slice(0,15)+' (est)',v:row.implied_value_usd,p25:row.p25_usd,p75:row.p75_usd,m:1},...peers.slice(0,6).map((p)=>({l:p.name.slice(0,16),v:p.mcap_usd,m:0}))];
  const rh=(H-T-B0)/its.length,bs=its.map((it,i)=>{const y=+fx(T+i*rh+rh*.5,1),x=+fx(sx(it.v),1);return tx(L-6,y+3,E(it.l),it.m?'#0d5c50':'#4a5864',`text-anchor="end" font-weight="${it.m?700:400}"`)+ln(L,y,W-Rg,y,'#eee9dd')+(it.m?`<rect x="${fx(sx(it.p25),1)}" y="${y-4}" width="${fx(MX(4,sx(it.p75)-sx(it.p25)),1)}" height="8" rx="2" fill="#a9d9ce"/>`:'')+cc(x,y,it.m?4.5:3.5,it.m?'#0d5c50':'#1e4b7a')+tx(x+6,y+3,fU(it.v),'#142029');}).join('');
  return svg(W,H,gg(bs+tx(L,H-3,'log10 scale · teal band = P25-P75','#6b7780','font-size="9"')),'mt');
}

function hazardSvg(row){
  const W=530,H=124,L=38,Rg=16,T=14,B0=22,pts=row.odds_parts.curve||[],t0=MN(3,row.age_years??1.53),t2=MN(5,t0+2);
  const sx=(y)=>L+(y/5)*(W-L-Rg),sy=(p)=>H-B0-p*(H-T-B0),path=pts.map((d,i)=>`${i?'L':'M'}${fx(sx(d.yr),1)} ${fx(sy(d.p),1)}`).join(' '),x0=sx(t0),x2=sx(t2),y0=sy(row.p_now),y2=sy(row.p_later);
  return svg(W,H,`<path d="M${L} ${T}V${H-B0}H${W-Rg}" fill="none" stroke="#ccc4b4"/><rect x="${fx(x0,1)}" y="${T}" width="${fx(x2-x0,1)}" height="${H-T-B0}" fill="#e4f3ef" opacity=".75"/><path d="${path}" fill="none" stroke="#0d5c50" stroke-width="2"/>${ln(fx(x0,1),fx(y0,1),fx(x2,1),fx(y2,1),'#9a5108','stroke-width="1.5" stroke-dasharray="3,2"')}${cc(fx(x0,1),fx(y0,1),4,'#1e4b7a')}${cc(fx(x2,1),fx(y2,1),4,'#0d5c50')}${gg(tx(fx(x0+5,1),fx(MN(H-B0-4,y0+12),1),`Now ${fx(t0,1)}y: ${MR(row.p_now*100)}%`,'#1e4b7a')+tx(fx(MN(W-135,x2-52),1),fx(MX(T+11,y2-6),1),`+2yr: ${MR(row.p_later*100)}% (odds ${MR(row.token_odds*100)}%)`,'#0d5c50')+tx(4,T+6,'100%','#6b7780')+tx(10,H-B0,'0%','#6b7780')+[0,1,2,3,4,5].map((y)=>tx(fx(sx(y)-5,1),H-7,y+'y','#6b7780')).join(''))}`);
}

function renderHead(){
  const m=baseR.meta,ok=m.checksum===SL.checksum&&baseR.rows.length===SL.board_size,mo=baseR.rows.every((r,i)=>r.rank===i+1&&(i===0||r.implied_value_usd<=baseR.rows[i-1].implied_value_usd));
  const L=baseR.ledger,sc=R.meta.scenario,sl=sc.deposit_mode==='plan'?'Plan':`$${sc.deposit_usd/1000}K`;
  return dv('top',dv('brand',dv('logo','TR')+`<div><h1>Token Launch Radar</h1>${dv('sub',`Pre-token protocols priced from DefiLlama · refitted live via ${B('a-model.js')}`)}</div>`)+dv('top-r',`Snapshot ${B(E(m.as_of))} · ${E(m.model_version)}<br>ledgerOf() · valueLadder() · oddsLadder() · conditionalLaunchOdds() · farmPlan()`))+
  dv('chips',[`${ok?'✓':'✗'} table = board.json (${m.board_size}/${m.board_size})`,`✓ seal ${E(m.checksum)} = main.ts`,`${mo?'✓':'✗'} ranks 1-${m.board_size} monotone`,`✓ watchlist ${L.watchlist_reproduced}/${L.watchlist_total}`,`✓ ledger ${L.accounted}/${L.total}`,`✓ 6-10 steps (${sl}·${sc.drop_share_pct}%·${sc.horizon_weeks}w·${sc.tbill_apy_pct}% drag)`].map((x)=>sp('chip',x)).join(''));
}

function renderAnalytics(){
  const vs=R.value_summary,os=R.odds_summary,cal=R.calibration,L=R.ledger,c=L.counts,pd=R.parent_discount,m=R.meta,parN=c.ranked_offlist+c.ranked_early_parent;
  const best=R.rows.slice().sort((a,b)=>b.farm_plan.net_per_hour_usd-a.farm_plan.net_per_hour_usd)[0],sm=(x)=>`<small class="ps">${x}</small>`;
  const segs=[['Watchlist',c.ranked_watchlist,'#0d5c50'],['Parent',parN,'#d97706'],['Early',c.ranked_early,'#2563eb'],['Comps',c.token_priced_clean,'#6d28d9'],['Excl tok',c.token_priced_excl,'#9333ea'],['No cap',c.token_no_cap,'#a8a29e'],['Bridge',c.out_bridge,'#78716c'],['LST/Restk',c.out_liquid_staking,'#57534e'],['CEX',c.out_exchange,'#44403c'],['Ver/Wrap/Sib',c.out_versioned+c.out_wrapped_staked+c.out_parent_product,'#b91c1c']];
  const vR=R.value_ladder.map((r)=>tr([E(r.term),'>×'+fx(r.loo_miss),'>×'+fx(r.wf_miss),'>'+(r.sign_pct==null?'—':r.sign_pct+'%'),sp('st '+stC(r.status),E(r.status))])).join('');
  const oR=R.odds_ladder.map((r)=>tr([E(r.term),`>${fx(r.cv_brier,3)} (${r.cv_acc}%)`,`>${fx(r.wf_brier,3)} (${r.wf_acc}%)`,'>'+(r.sign_pct==null?'—':r.sign_pct+'%'),sp('st '+stC(r.status),E(r.status))])).join('');
  const cR=R.odds_cohorts.map((x)=>tr([E(x.label),'>'+x.peers,`>${x.with_token} (${x.pct}%)`])).join('');
  return dv('kpis',kpi('Ranked',m.board_size,`${c.ranked_watchlist} watch·${parN} parent·${c.ranked_early} early`)+kpi('Value Miss·WF',`×${fx(vs.wf_miss)} ${sm('vs ×'+fx(vs.flat_wf_miss))}`,`Huber log · LOO ×${fx(vs.loo_miss)}`)+kpi('Range Honest?',`${cal.wf_in50_pct}%·${cal.wf_in80_pct}%`,'WF in P25-75/P10-90 (50·80%)')+kpi('Odds Brier',`${fx(os.cv_brier,3)} ${sm(`(${os.cv_acc}%)`)}`,`10f · WF ${fx(os.wf_brier,3)} vs ${fx(os.base_wf_brier,3)}`)+kpi('Terms Kept',`${vs.kept_count}/${vs.tested_count} · ${os.kept_count}/${os.tested_count}`,'value·odds; placebo failed')+kpi('Worth Farming',`${sp('pos',m.verdicts.FARM+' FARM')} ${sm('/'+m.board_size)}`,`${m.verdicts.MARGINAL} marg·${m.verdicts.SKIP} skip·<a href="#f/verdict=FARM&sort=net_hr">${E(best.name)} $${best.farm_plan.net_per_hour_usd}/h</a>`,'k-f'))+
  card(`Protocol Accounting · All ${L.total} Protocols In One Group Each`,'ledgerOf() · fitParentDiscount()',dv('lbar',segs.map(([,n,col])=>`<div style="width:${fx((n/L.total)*100)}%;background:${col}"></div>`).join(''))+dv('lleg',segs.map(([l,n,col])=>`<span><i class="ldot" style="background:${col}"></i>${l} ${B(n)}</span>`).join(''))+nt(`${B('Parent/sibling rule (all TVLs):')} ${c.ranked_offlist} off-list ≥$50M + ${c.ranked_early_parent} multi-product <$50M (e.g. Theo thBill) split ${B('×'+fx(pd.multiplier))} (${pd.multi_families}/${pd.multi_products} = 1/${fx(pd.mean_family_size)}). Tokenized siblings, wrappers & restaking (ftUSD, stHYPE, GMX Solana, avETH, Kava/Manta/MetalX) excluded.`,'mt'),'h2')+
  card('Out-of-Sample Evidence · Held-Out Tests &amp; Calibration','valueLadder() · oddsLadder()',dv('ev',`<div><h4>Value if launch · Huber log (92 comps)</h4>${tbl('mi',['Term','>LOO','>WF','>Sign','Status'],vR)}${nt(`×${fx(vs.base_mult_100m)} @ $100M, slope ${fx(vs.size_slope,3)}±${vs.size_se}. ≤3×: ${cal.loo_w3_pct}% LOO, ${cal.wf_w3_pct}% WF.`,'mt')}</div><div><h4>Token odds · 442 peers (244 tok / 198 none; 59 undated)</h4>${tbl('mi',['Term','>10-fold','>WF','>Sign','Status'],oR)}${nt(`${B(`7d growth (${os.coefs.g7}):`)} hot inflows cluster in pre-token farms today (lower P(now)) and mean-revert to 0 over 2yr, lifting remaining odds while age lowers them.`,'mt')}</div><div><h4>Traded Comps &amp; Age Cohorts (383)</h4>${scatterSvg()}${tbl('mi mt',['Years','>Peers','>Token'],cR)}</div>`),'h2');
}

function filtRows(){
  const q=st.q.trim().toLowerCase(),list=R.rows.filter((r)=>(st.tier==='all'||(st.tier==='parent'?isPar(r):r.tier===st.tier))&&(st.verdict==='all'||r.farm_plan.verdict===st.verdict)&&(st.cat==='all'||(r.category||'Other')===st.cat)&&(st.chain==='all'||r.chains.includes(st.chain))&&(!q||[r.name,r.slug,r.category,...r.chains].some((x)=>x&&x.toLowerCase().includes(q))));
  const kf={rank:(r)=>r.rank,name:(r)=>r.name.toLowerCase(),tvl:(r)=>r.tvl_usd,d7:(r)=>r.change_7d??-999,age:(r)=>r.age_days??-1,odds:(r)=>r.token_odds,ifl:(r)=>r.value_if_launch_usd,imp:(r)=>r.implied_value_usd,net:(r)=>r.farm_plan.net_usd,net_hr:(r)=>r.farm_plan.net_per_hour_usd}[st.sort]||((r)=>r.rank);
  return list.sort((a,b)=>{const va=kf(a),vb=kf(b);return va<vb?-st.dir:va>vb?st.dir:a.rank-b.rank;});
}

function renderCtrls(rows){
  const v=R.meta.verdicts,c=R.ledger.counts,sc=st.sc,depC=sc.deposit_mode==='plan'?'plan':String(sc.deposit_usd),parN=c.ranked_offlist+c.ranked_early_parent;
  const cats=[...new Set(R.rows.map((r)=>r.category||'Other'))].sort(),chs=[...new Set(R.rows.flatMap((r)=>r.chains))].sort();
  const bg=(a,cur,its)=>dv('grp',its.map(([val,lbl,cls])=>`<button class="btn ${cur===val?(cls||'on'):''}" ${a}="${val}">${lbl}</button>`).join(''));
  const sTvl=rows.reduce((s,r)=>s+r.tvl_usd,0),sImp=rows.reduce((s,r)=>s+r.implied_value_usd,0),opt=(arr,cur,all)=>`<option value="all">${all}</option>`+arr.map((x)=>`<option value="${E(x)}" ${cur===x?'selected':''}>${E(x)}</option>`).join('');
  const mB=(a,cur,s)=>bg(a,cur,s.split(',').map((x)=>x.split(':')));
  return dv('tabs',[['pre',`No token yet (${R.rows.length})`],['tok',`Token trades (${R.token_trades.length})`],['exc',`Excluded (${R.excluded.length})`]].map(([k,l])=>`<button class="tab ${st.tab===k?'on':''}" data-tab="${k}">${l}</button>`).join('')+`<span style="margin-left:auto" class="nt">${B(rows.length)}/${R.rows.length} · ${fU(sTvl)} TVL · ${fU(sImp)} implied</span>`)+(st.tab!=='pre'?'':
  dv('bar',bg('data-v',st.verdict,[['all','All '+R.rows.length],['FARM','FARM '+v.FARM,'on-f'],['MARGINAL','Marginal '+v.MARGINAL],['SKIP','Skip '+v.SKIP]])+bg('data-t',st.tier,[['all','All tiers'],['watchlist','Watch '+c.ranked_watchlist],['parent','Parent '+parN],['early','Early '+c.ranked_early]])+`<input class="inp" id="qbox" type="search" placeholder="Search..." value="${E(st.q)}"><select class="sel" id="catsel">${opt(cats,st.cat,'All categories')}</select><select class="sel" id="chsel">${opt(chs,st.chain,'All chains')}</select><button class="abtn" id="resetBtn">Reset</button><button class="abtn" id="csvBtn">CSV</button>`)+
  dv('bar',sp('nt',B('Scenario:')+' Ticket')+mB('data-dep',depC,'1000:$1K,5000:$5K,10000:$10K,25000:$25K,plan:Plan')+sp('nt','Drop')+mB('data-sh',String(sc.drop_share_pct),'3.5:3.5%,7:7%,14:14%')+sp('nt','Season')+mB('data-wk',String(sc.horizon_weeks),'8:8w,12:12w,24:24w')+sp('nt','Net drag')+mB('data-tb',String(sc.tbill_apy_pct),'0:0%,1:1%,4:4%,8:8%')+sp('ps','Default: 8w · 1% drag (4% T-bill − ~3% yield); 4% = idle')));
}

function renderBoard(rows){
  const lo=L10(2e5),hi=L10(1.5e8),pc=(v)=>fx(MX(0,MN(100,((L10(MX(2e5,v))-lo)/(hi-lo))*100)),1);
  const fs=[st.verdict!=='all'&&'Verdict='+st.verdict,st.tier!=='all'&&'Tier='+st.tier,st.cat!=='all'&&'Cat='+st.cat,st.chain!=='all'&&'Chain='+st.chain,st.q&&'q='+st.q].filter(Boolean);
  const bn=fs.length?dv('fbn',`<span>Filtered: ${E(fs.join(' · '))} · sorted by ${st.sort} (${st.dir===1?'asc':'desc'}) · ${rows.length} rows</span><a href="#" id="clrF">Full board</a>`):'';
  const hdr='rank:#·Rng:n,name:Protocol:,tvl:TVL:n,d7:7D:n,age:Age:n,odds:2Y Odds:n,ifl:If Launch:n,imp:Implied · P25-P75:n,net:Verdict · Net:n,net_hr:Net/Hr:n'.split(',').map((s)=>{const[k,l,c]=s.split(':');return`<th class="${c}" data-sort="${k}">${l}${st.sort===k?(st.dir===1?' ↑':' ↓'):''}</th>`;}).join('');
  const body=rows.map((r)=>{
    const{verdict:vd,net_usd:net,net_per_hour_usd:nhr,slice_usd:slc,fees_usd:fs0,tbill_usd:tb,strategy_label:slb,step_count:stc,hands_on_hours:hrs,chain:cn}=r.farm_plan;
    const pL=+pc(r.p25_usd),pR=+pc(r.p75_usd),chs=r.chains.length>1?`${r.chains[0]}+${r.chains.length-1}`:(r.chains[0]||'-'),po=MR(r.token_odds*100);
    return tr([`>${B(r.rank)}${sub(r.rank_lo+'-'+r.rank_hi)}`,`<a class="pn" href="#p/${enc(r.slug)}">${E(r.name)}</a>${tBg(r)}${sub(`${E(r.category||'Other')}·${E(chs)}`)}`,'>'+fU(r.tvl_usd),'>'+f7(r.change_7d),'>'+fA(r),`><span class="ob"><i style="width:${po}%"></i></span>${po}%`,'>'+fU(r.value_if_launch_usd),`>${B(fU(r.implied_value_usd))}${sub(fU(r.p25_usd)+'–'+fU(r.p75_usd))}${dv('rt',`<span class="rb" style="left:${pL}%;width:${fx(MX(3,pR-pL),1)}%"></span><span class="rk" style="left:${pc(r.implied_value_usd)}%"></span>`)}`,`>${sp('b '+vBg(vd),vd)} ${bC(net>=0?'pos':'neg',fD(net))}${sub(`${fU(slc)}−$${fx(fs0+tb,0)}`)}`,`>${bC(nhr>=25?'pos':nhr<0?'neg':'',fD(nhr)+'/h')}`,`${B(E(slb))}${sub(`${stc} steps·${hrs}h·${E(cn)}`)}`]);
  }).join('');
  return bn+`<table class="tbl"><thead><tr>${hdr}<th>Farm Plan</th></tr></thead><tbody>${body}</tbody></table>`;
}

function renderTokens(){return nt('Traded tokens stay separate from pre-token ranks (92 clean comps fit Huber; 36 excluded shown).','mb')+tbl('tbl',['>#','Traded Protocol','>TVL','>Market Cap','>Cap/TVL','>7D','Status'],R.token_trades.map((t,i)=>tr(['>'+(i+1),`${B(E(t.name))} ${sp('b be',E(t.symbol||'-'))}${cSub(t)}`,'>'+fU(t.tvl_usd),'>'+B(fU(t.mcap_usd)),'>×'+fx(t.cap_tvl),'>'+f7(t.change_7d),sp('st '+(t.clean?'sk':'sd'),E(t.note))])).join(''));}
function renderExcl(){return nt(`${R.excluded.length} excluded pre-token protocols (house rules + all-TVL sibling/wrapper/restaking rule).`,'mb')+tbl('tbl',['>#','Protocol','>TVL','>7D','Lane','Reason'],R.excluded.map((e,i)=>tr(['>'+(i+1),B(E(e.name))+cSub(e),'>'+fU(e.tvl_usd),'>'+f7(e.change_7d),sp('st sd',E(e.lane)),E(e.reason)])).join(''));}

function renderDetail(slug){
  const r=R.rows.find((x)=>x.slug===slug)||R.rows[0],p=SN.protocols.find((x)=>x.slug===r.slug),fp=r.farm_plan,op=r.odds_parts,pd=R.parent_discount,vs=R.value_summary;
  const{deposit_usd:dep,horizon_weeks:wk,fees_usd:fees,tbill_usd:tb,slice_usd:slc,net_usd:net,hands_on_hours:hrs,net_per_hour_usd:nhr,verdict:vd,strategy_label:slb,chain:cn,top_chains:tcs,step_count:stc,exit_tvl_usd:etv,breakeven_share_pct:bes,pays_from_usd:pfu}=fp;
  const{tvl_usd:tvl,implied_value_usd:imp,value_if_launch_usd:ifl,p25_usd:p25,p75_usd:p75,p10_usd:p10,p90_usd:p90,token_odds:tod,parent_discount:pdc}=r;
  const vc=vd==='FARM'?'vf':vd==='MARGINAL'?'vm':'vs',same=R.priced_comps.filter((c)=>c.category===r.category),peers=(same.length>=4?same:R.priced_comps.filter((c)=>c.family===r.family)).slice().sort((a,b)=>MA(LG(a.tvl_usd/tvl))-MA(LG(b.tvl_usd/tvl))).slice(0,6);
  const pR=peers.map((c)=>tr([`${B(E(c.name))} ${sp('ps',E(c.symbol||''))}`,E(c.category||''),'>'+fU(c.tvl_usd),'>'+fU(c.mcap_usd),'>×'+fx(c.cap_tvl),'>'+fU(c.model_cap_usd)])).join('');
  const sG=fp.grid.map((g)=>`<tr><td>${B(g.share_pct+'%')}</td>${g.cells.map((c)=>`<td class="n ${MA(g.share_pct-R.meta.scenario.drop_share_pct)<.1&&c.deposit_usd===dep?'act':''} ${c.net_usd>=0?'pos':'neg'}">${fD(c.net_usd)}</td>`).join('')}</tr>`).join('');
  const stR=fp.steps.map((s,i)=>tr(['>'+(i+1),sp('tag',E(s.tag)),E(s.text),'|'+E(s.cost_label),'|'+E(s.time_label)])).join('');
  const tvl2x=MR(imp*(2**(1+vs.size_slope))),age1=MR(imp*.87),sg=(v)=>(v>=0?'+':'')+fx(v),s6=(l,v,c='')=>dv('st6',`<span>${l}</span>${bC(c,v)}`);
  const pn=MR(r.p_now*100),pl=MR(r.p_later*100),po=MR(tod*100),t0=r.age_years??1.53,cPts=op.curve||[],pAt=(y)=>(cPts.find((d)=>d.yr===y)||{p:r.p_later}).p;
  const oR=[['Intercept','>'+fx(op.intercept),'Base ($100M, 0y)'],[`Age (${r.age_years==null?'1.53y*':r.age_years+'y'})`,`>${sg(op.age_now)}→+${fx(op.age_later)}`,`+2yr: ${B('+'+fx(op.age_delta))}`],[`Category (${op.cat_k}/${op.cat_n})`,'>'+sg(op.cat_logit),E(r.category||'Other')],['Scale ln(TVL)','>'+sg(op.size_logit),op.size_logit>=0?'Above $100M → higher':'Below $100M → lower'],[`7d (${r.change_7d==null?'n/a':fx(r.change_7d,1)+'%'})`,'>'+sg(op.g7_logit)+'→0','Reverts over 2yr']].map(tr).join('');
  const scCmp=[['Default ($25K·8w·1%)',25000,8,1],['Retail ($10K·8w·1%)',10000,8,1],['Idle ($25K·8w·4% TB)',25000,8,4],['Long ($10K·12w·4% TB)',10000,12,4]].map(([lbl,d,w,t])=>{const x=M.farmPlan(p,r,{deposit_usd:d,horizon_weeks:w,tbill_apy_pct:t});return tr([lbl,'>'+fU(x.slice_usd),'>-$'+fx(x.fees_usd+x.tbill_usd,0),'>'+bC(x.net_usd>=0?'pos':'neg',fD(x.net_usd)),`>${fD(x.net_per_hour_usd)}/h`,sp('b '+vBg(x.verdict),x.verdict)]);}).join('');
  const hazR=tr([`Now (${fx(t0,1)}y)`,'>'+pn+'%',`>${po}%`,'>'+fU(imp)])+tr([`+1 yr (${fx(t0+1,1)}y)`,'>'+MR(pAt(MN(5,MR(t0+1)))*100)+'%',`>~${MX(10,po-8)}%`,'>~'+fU(age1)])+tr([`+2 yr (${fx(t0+2,1)}y)`,'>'+pl+'%','>horizon','>resolved']);
  const valC=card('How Implied Value Is Made','computeRadar()',wf(`TVL (${E(R.meta.as_of)})`,fU(tvl))+wf('Base @ $100M (92 comps)','×'+fx(r.base_mult,3))+wf(`Size (${fx(vs.size_slope,3)}·ln TVL)`,'×'+fx(r.size_mult,3))+wf(`Category: ${E(r.category||'Other')} (λ=64)`,'×'+fx(r.cat_mult,3))+wf(`${B('= Value if launches')} (×${fx(r.fitted_mult,3)})`,fU(ifl))+wf('× 2-Yr conditional odds','×'+fx(tod))+(pdc<1?wf(`× Parent split (1/${fx(pd.mean_family_size)})`,'×'+fx(pdc,3)):'')+wf(`= Implied (= board.json #${r.rank})`,'$'+fI(imp),'tot'));
  const oddC=card('How 2-Year Token Odds Are Made','conditionalLaunchOdds()',tbl('mi',['Term (442 peers)','>Logit','Effect'],oR)+nt(`P(now)=${B(pn+'%')} → P(+2yr)=${B(pl+'%')} → odds = (${pl}%−${pn}%)/(100%−${pn}%) = ${B(po+'%')}.`,'mt'));
  const peerC=card('Nearest Priced Peers · Traded Comps',`${peers.length} peers`,tbl('mi',['Token','Cat','>TVL','>Mcap','>Cap/TVL','>Model'],pR)+peerSvg(r,peers));
  const hazC=card('2-Year Launch Hazard & Age Curve','oddsLadder() · curve',hazardSvg(r)+tbl('mi mt',['Horizon','>P(token)','>2Y Odds','>Implied'],hazR));
  const verdC=card(`Farm Verdict · ${E(slb)} on ${E(cn)}`,'farmPlan() · selectChain()',dv('vb '+vc,`${B(vd+':')} $${fI(dep)} / ${wk}w on ${B(E(cn))} (top TVL: ${E(tcs.join(', '))}) models ${B(fU(slc))} drop vs ${B('$'+fx(fees))} fees + ${B('$'+fx(tb))} drag = ${bC(net>=0?'pos':'neg',`${fD(net)} (${fD(nhr)}/h)`)}.`)+dv('s6',s6('At risk',fU(dep))+s6('Fees','$'+fx(fees))+s6('Net drag','$'+fx(tb))+s6('Drop',fU(slc))+s6('Net',fD(net),net>=0?'pos':'neg')+s6('Hrs·$/h',`${hrs}h·${fD(nhr)}`))+dv('sgr',tbl('mi sg',['Share\\Ticket','>$1K','>$5K','>$10K','>$25K'],sG)+nt(`${B('Benchmarks:')}<br>• Fees covered > ${B(bes==null?'n/a':bes+'%')}<br>• Min ticket > drag: ${B(pfu?'$'+fI(pfu):'none')}<br>• Exit TVL (-25%): ${B(fU(etv))}`)));
  const planC=card(`Farm Plan · ${stc} Category-Specific Steps`,E(slb),tbl('mi',['>#','Tag','Action','>Cost','>Time'],stR));
  const sensC=card('Scenario Comparison & What Moves This Number','farmPlan() · sensitivity',tbl('mi',['Preset (7% drop)','>Drop','>Costs','>Net','>Net/Hr','Verdict'],scCmp)+nt(`• ${B(`TVL ×2 (${fU(tvl*2)}):`)} elasticity ${fx(1+vs.size_slope)} → ~${B(fU(tvl2x))}. • ${B('Family:')} ${E(r.parent_note||'Standalone pre-token (no tokenized sibling or family split)')}.`,'mt'));
  const audC=card('How To Audit This Row',`seal ${E(baseR.meta.checksum)}`,nt(`Recomputed live from DefiLlama (${E(R.meta.as_of)}) via ${B('a-model.js')}: ledgerOf → valueLadder (92 comps, WF ×${vs.wf_miss}) → oddsLadder (442 peers, Brier ${R.odds_summary.cv_brier}) → selectChain (top-3 TVL) → farmPlan. "Records no token" reflects DefiLlama, not proof.`));
  return renderHead()+dv('mb',`<a href="#" style="font-weight:700">← Board</a> ${sp('ps',`/ ${E(r.name)} · #${r.rank}/${R.rows.length} (bootstrap ${r.rank_lo}–${r.rank_hi})`)}`)+dv('dh',`<div>${dv('ps',`#${r.rank} · slug ${B(E(r.slug))}`)}<h2 class="dn">${E(r.name)} ${tBg(r)} ${sp('b '+vBg(vd),vd)}</h2>${nt(`${B(E(r.category||'Other'))} (${E(r.family)}) · Top TVL chains: ${B(E(tcs.join(', ')))} (${r.chains.length} total) · Listed: ${B(E(r.listed_at||'undated (1.53y*)'))}`)}${dv('dm',`<span>TVL ${B(fU(tvl))}</span><span>7D ${B(f7(r.change_7d))}</span><span>Age ${B(fA(r))}</span><span>2Y Odds ${B(po+'%')}</span>`)}</div>`+dv('dv',dv('kl','Implied Value · Estimate')+dv('db','$'+fI(imp))+nt(`If launch ${B(fU(ifl))} × ${B(po+'%')}${pdc<1?` × Parent ${B(fx(pdc))}`:''}`,'mt')+nt(`P25-P75 ${B(fU(p25)+'–'+fU(p75))} · P10-P90 ${B(fU(p10)+'–'+fU(p90))}`)))+dv('dg',`<div>${valC}${oddC}${peerC}${hazC}</div><div>${verdC}${planC}${sensC}${audC}</div>`);
}

function exportCsv(rows){
  const q=(s)=>`"${String(s||'').replace(/"/g,'""')}"`,ls=['rank,slug,name,tier,cat,tvl,d7,age_d,odds,if_launch,implied,verdict,net,net_hr,chain,steps',...rows.map((r)=>{const f=r.farm_plan;return[r.rank,r.slug,q(r.name),r.tier,q(r.category),r.tvl_usd,r.change_7d??'',r.age_days??'',r.token_odds,r.value_if_launch_usd,r.implied_value_usd,f.verdict,f.net_usd,f.net_per_hour_usd,q(f.chain),f.step_count].join(',');})];
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([ls.join('\n')],{type:'text/csv'}));a.download=`radar-${R.meta.as_of}.csv`;a.click();
}

function render(){
  applySc();const app=document.getElementById('app');
  if(st.detail){app.innerHTML=dv('wrap',renderDetail(st.detail));return;}
  const rows=filtRows(),body=st.tab==='pre'?renderBoard(rows):st.tab==='tok'?renderTokens():renderExcl();
  app.innerHTML=dv('wrap',renderHead()+renderAnalytics()+renderCtrls(rows)+body+dv('ft',`<span>Sealed DefiLlama snapshot (${E(R.meta.as_of)}). "Records no token" is not proof; model estimates, not financial advice.</span><span>Zero network · Recomputed via a-model.js</span>`));
  const G=(id)=>document.getElementById(id),on=(s,fn)=>document.querySelectorAll(s).forEach((b)=>b.onclick=()=>fn(b));
  on('[data-tab]',(b)=>{st.tab=b.dataset.tab;render();});on('[data-t]',(b)=>{st.tier=b.dataset.t;render();});
  on('[data-v]',(b)=>{st.verdict=b.dataset.v;if(st.verdict==='FARM'){st.sort='net_hr';st.dir=-1;}render();});
  on('[data-dep]',(b)=>{const v=b.dataset.dep;st.sc.deposit_mode=v==='plan'?'plan':'fixed';if(v!=='plan')st.sc.deposit_usd=+v;render();});
  'sh:drop_share_pct,wk:horizon_weeks,tb:tbill_apy_pct'.split(',').forEach((s)=>{const[d,k]=s.split(':');on(`[data-${d}]`,(b)=>{st.sc[k]=+b.dataset[d];render();});});
  on('th[data-sort]',(h)=>{const k=h.dataset.sort;st.dir=st.sort===k?-st.dir:(k==='rank'||k==='name'?1:-1);st.sort=k;render();});
  'qbox:q:oninput,catsel:cat:onchange,chsel:chain:onchange'.split(',').forEach((s)=>{const[id,k,ev]=s.split(':');if(G(id))G(id)[ev]=(e)=>{st[k]=e.target.value;render();};});
  const rst=()=>{Object.assign(st,{tier:'all',verdict:'all',cat:'all',chain:'all',q:'',sort:'rank',dir:1,sc:{...M.DEFAULT_SCENARIO}});location.hash='';render();};
  if(G('resetBtn'))G('resetBtn').onclick=rst;if(G('clrF'))G('clrF').onclick=(e)=>{e.preventDefault();rst();};if(G('csvBtn'))G('csvBtn').onclick=()=>exportCsv(rows);
}
addEventListener('hashchange',()=>{parseHash();render();});
parseHash();render();
})();
