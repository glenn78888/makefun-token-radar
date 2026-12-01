/* Token Launch Radar — deterministic valuation, launch-odds & farm-plan engine.
 * Executed verbatim by main.ts (node:vm) and dashboard/index.html (no network). */
((root)=>{'use strict';
const DAY=864e5,BASE=1e8,HY=2;
const HEXCL={'Bridge':'out_bridge','Canonical Bridge':'out_bridge','Liquid Staking':'out_liquid_staking','Liquid Restaking':'out_liquid_staking','Restaked BTC':'out_liquid_staking','CEX':'out_exchange'};
const VER=/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/,WRP=/\b(wrapped|staked|staking)\b/i;
const EXC=/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i,BUSD=/\b([a-z]{1,4}USD[a-z]?|USD[a-z]+x?)$/i;
const DEFAULT_SCENARIO={deposit_mode:'fixed',deposit_usd:10000,drop_share_pct:7,horizon_weeks:12,tbill_apy_pct:4,hourly_hurdle_usd:25};

/* Per-chain gas assumptions: name:tx_usd:fund_usd:gas_token */
const CHAIN_COSTS={};
'Ethereum:4.5:12:ETH,Bitcoin:6:14:BTC,Base:.05:1.5:ETH,Arbitrum:.08:1.5:ETH,Optimism:.06:1.5:ETH,Solana:.01:1:SOL,Binance:.12:1.2:BNB,Polygon:.04:1.2:POL,Avalanche:.15:1.5:AVAX,Tron:1.2:2:TRX,Sui:.02:1:SUI,Aptos:.02:1:APT,Hyperliquid L1:.02:2:USDC,Monad:.04:1.5:MON,Berachain:.1:1.75:BERA,Plasma:.05:1.5:XPL,Starknet:.08:1.5:STRK,Flare:.03:1.2:FLR,Stellar:.01:1:XLM,Ink:.05:1.5:ETH,Unichain:.05:1.5:ETH,Stacks:.2:2:STX,Bittensor:.25:3:TAO,Algorand:.01:1:ALGO,Canton:.1:2:CC,Pharos:.05:1.5:PHR,Robinhood Chain:.05:1.5:ETH'.split(',').forEach((e)=>{const[n,t,f,g]=e.split(':');CHAIN_COSTS[n]=[+t,+f,g];});

const rng32=(s)=>{let a=s>>>0;return()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};};
const cl=(x,l,h)=>x<l?l:x>h?h:x,cmp=(a,b)=>a<b?-1:a>b?1:0,rN=(x,d)=>Math.round(x*(10**d))/(10**d),sig=(z)=>1/(1+Math.exp(-cl(z,-20,20)));
const qtl=(a,q)=>{if(!a.length)return 0;const s=a.slice().sort((x,y)=>x-y),p=(s.length-1)*q,l=Math.floor(p),h=Math.ceil(p);return l===h?s[l]:s[l]+(s[h]-s[l])*(p-l);};
const med=(a)=>qtl(a,.5),avg=(a)=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0,sd=(a)=>a.length<2?0:Math.sqrt(a.reduce((s,v)=>s+(v-avg(a))**2,0)/a.length);
const hasTok=(p)=>p.gecko_id!==null||p.symbol!==null?1:0;
const fmtS=(n)=>n>=1e9?'$'+(n/1e9).toFixed(2)+'B':n>=1e6?'$'+(n/1e6).toFixed(1)+'M':n>=1e3?'$'+Math.round(n/1e3)+'K':'$'+Math.round(n);
const fnv1aHex=(s)=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),0x01000193);return(h>>>0).toString(16).padStart(8,'0');};
const ageDays=(ms,d)=>{if(!d)return null;const t=Date.parse(d+'T00:00:00Z');return Number.isFinite(t)?Math.max(0,Math.floor((ms-t)/DAY)):null;};
const ageYears=(ms,d)=>{const x=ageDays(ms,d);return x===null?null:x/365.25;};
const catFam=(c)=>{const s=(c||'').toLowerCase();return/lend|cdp|collateral/.test(s)?'Credit':/dex|deriv|perp|prediction|otc|options/.test(s)?'Trading':/yield|curator|allocator|farm|liquidity manager|indexes/.test(s)?'Vaults':/rwa|basis|stable|anchor|decentralized btc/.test(s)?'RWA & Dollar':'Other';};

function solveLin(A,b){const n=b.length,M=A.map((r,i)=>r.concat(b[i]));for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;[M[c],M[p]]=[M[p],M[c]];const d=M[c][c];if(Math.abs(d)<1e-12)continue;for(let j=c;j<=n;j++)M[c][j]/=d;for(let r=0;r<n;r++)if(r!==c){const f=M[r][c];for(let j=c;j<=n;j++)M[r][j]-=f*M[c][j];}}return M.map((r)=>r[n]);}

/* Robust Huber-IRLS regression in log(cap/TVL) space with L2 ridge on slopes. */
function fitHuber(X,y,rg,dl,it){const n=X.length,p=X[0].length,w=new Array(n).fill(1);let b=new Array(p).fill(0);for(let t=0;t<it;t++){const A=Array.from({length:p},()=>new Array(p).fill(0)),v=new Array(p).fill(0);for(let i=0;i<n;i++){const wi=w[i],xi=X[i],yi=y[i];for(let j=0;j<p;j++){v[j]+=wi*xi[j]*yi;for(let k=0;k<p;k++)A[j][k]+=wi*xi[j]*xi[k];}}for(let j=1;j<p;j++)A[j][j]+=rg;b=solveLin(A,v);const ar=X.map((xi,i)=>Math.abs(y[i]-xi.reduce((s,u,j)=>s+u*b[j],0))),cut=dl*(med(ar)*1.4826||1);for(let i=0;i<n;i++)w[i]=ar[i]<=cut?1:cut/ar[i];}return b;}

/* L2-regularized logistic regression via Newton IRLS. */
function fitLogistic(X,y,rg,it){const n=X.length,p=X[0].length,b=new Array(p).fill(0);for(let t=0;t<it;t++){const H=Array.from({length:p},()=>new Array(p).fill(0)),g=new Array(p).fill(0);for(let i=0;i<n;i++){const xi=X[i],m=sig(xi.reduce((s,u,j)=>s+u*b[j],0)),wi=Math.max(1e-6,m*(1-m)),r=y[i]-m;for(let j=0;j<p;j++){g[j]+=xi[j]*r;for(let k=0;k<p;k++)H[j][k]+=wi*xi[j]*xi[k];}}for(let j=1;j<p;j++){H[j][j]+=rg;g[j]-=rg*b[j];}const st=solveLin(H,g);for(let j=0;j<p;j++)b[j]+=st[j];}return b;}

function bootCoef(items,seed,fn,ref,dig){const r=rng32(seed),cs=[],fs=ref>=0?1:-1;let sm=0;for(let b=0;b<200;b++){const c=fn(Array.from({length:items.length},()=>items[Math.floor(r()*items.length)]));cs.push(c);if((c>=0?1:-1)===fs)sm++;}return{sign_pct:Math.round(sm/2),se:rN(sd(cs),dig)};}

function houseExcl(p){
  if(p.category&&HEXCL[p.category])return{lane:HEXCL[p.category],reason:'House rule: '+p.category};
  if(EXC.test(p.name))return{lane:'out_exchange',reason:'House rule: exchange-prefixed name'};
  if(VER.test(p.name))return{lane:'out_versioned',reason:'House rule: versioned product name'};
  if(WRP.test(p.name))return{lane:'out_wrapped_staked',reason:'House rule: wrapped/staked name'};
  return null;
}

/* Classifies all 758 snapshot protocols into exactly one disjoint lane with stated reason. */
function ledgerOf(snap){
  const wSet=new Set(snap.watchlist),tokPfx=new Set();
  for(const q of snap.protocols)if(hasTok(q)){const h=q.slug.split('-')[0];if(h.length>=4)tokPfx.add(h);}
  const counts={ranked_watchlist:0,ranked_offlist:0,ranked_early:0,token_priced_clean:0,token_priced_excl:0,token_no_cap:0,out_bridge:0,out_liquid_staking:0,out_exchange:0,out_versioned:0,out_wrapped_staked:0,out_parent_product:0};
  const ranked=[],cleanComps=[],oddsPeers=[],tokenTrades=[],excluded=[];
  let wMatch=0;
  const ex=(p,l,r)=>{counts[l]++;excluded.push({protocol:p,lane:l,reason:r});};
  const rk=(p,t,l)=>{counts[l]++;ranked.push({protocol:p,tier:t,lane:l});};
  for(const p of snap.protocols){
    const rec=hasTok(p)===1,hx=houseExcl(p),isW=wSet.has(p.slug);
    if(isW&&!rec&&p.tvl_usd>=snap.floor_usd&&!hx)wMatch++;
    if(!hx)oddsPeers.push(p);
    if(rec){
      if(typeof p.mcap_usd==='number'&&p.mcap_usd>0){
        if(!hx){counts.token_priced_clean++;cleanComps.push(p);tokenTrades.push({protocol:p,clean:true,note:'Priced comp'});}
        else{counts.token_priced_excl++;tokenTrades.push({protocol:p,clean:false,note:hx.reason});}
      }else counts.token_no_cap++;
    }else if(isW)rk(p,'watchlist','ranked_watchlist');
    else if(hx)ex(p,hx.lane,hx.reason);
    else if(p.tvl_usd>=snap.floor_usd){
      const px=p.slug.split('-')[0];
      if(p.category==='Cross Chain Bridge')ex(p,'out_bridge','Off-list parent bridge');
      else if(p.category==='Stablecoin Wrapper')ex(p,'out_parent_product','Off-list stablecoin wrapper');
      else if(px.length>=4&&tokPfx.has(px))ex(p,'out_parent_product',`Parent "${px}" records a token`);
      else if(BUSD.test(p.name))ex(p,'out_parent_product','Off-list wrapped USD product');
      else rk(p,'offlist','ranked_offlist');
    }else rk(p,'early','ranked_early');
  }
  return{total:snap.protocols.length,accounted:Object.values(counts).reduce((s,v)=>s+v,0),counts,watchlist_reproduced:wMatch,watchlist_total:snap.watchlist.length,rankedProtocols:ranked,cleanComps,oddsPeers,tokenTrades,excluded};
}

/* Equal-split value share for off-list parent sub-products: 1 / mean products per multi-product family. */
function fitParentDiscount(peers){
  const fam={};for(const p of peers){const h=p.slug.split('-')[0],k=h.length>=4?h:p.slug;(fam[k]||(fam[k]=[])).push(p);}
  let nf=0,np=0;for(const a of Object.values(fam))if(a.length>=2){nf++;np+=a.length;}
  return{multi_families:nf,multi_products:np,mean_family_size:rN(nf?np/nf:2,3),multiplier:rN(np?nf/np:.5,4)};
}

function placeboOf(list,seed){const r=rng32(seed),v=list.map((p)=>cl(p.change_7d??0,-50,100)/100);for(let i=v.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[v[i],v[j]]=[v[j],v[i]];}const m={};list.forEach((p,i)=>{m[p.slug]=v[i];});return m;}

function fitValueSlice(tr,ms,o,pMap){
  const medA=med(tr.map((p)=>ageYears(ms,p.listed_at)).filter((v)=>v!==null)),y=tr.map((p)=>Math.log(p.mcap_usd/p.tvl_usd));
  const feat=(p)=>{const r=[1];if(o.sz)r.push(Math.log(p.tvl_usd/BASE));if(o.g7)r.push(cl(p.change_7d??0,-50,100)/100);if(o.ag)r.push(Math.log(1+(ageYears(ms,p.listed_at)??medA)));if(o.ch)r.push(Math.log(Math.max(1,p.chains.length)));if(o.pl)r.push(pMap[p.slug]||0);return r;};
  const beta=(!o.sz&&!o.g7&&!o.ag&&!o.ch&&!o.pl)?[med(y)]:fitHuber(tr.map(feat),y,.5,1.345,25),catEff={};
  if(o.cL){const g={};tr.forEach((p,i)=>{const c=p.category||'Other';(g[c]||(g[c]=[])).push(y[i]-feat(p).reduce((s,v,j)=>s+v*beta[j],0));});for(const[c,a]of Object.entries(g))catEff[c]=(a.length/(a.length+o.cL))*avg(a);}
  return{beta,catEff,predictLogMult:(p)=>feat(p).reduce((s,v,j)=>s+v*beta[j],0)+(o.cL?(catEff[p.category||'Other']||0):0)};
}

/* Value ladder: LOO (n=92), Walk-Forward (older->newer), and 200 bootstrap refits. */
function valueLadder(comps,ms){
  const pMap=placeboOf(comps,20261114),dt=comps.filter((p)=>p.listed_at!==null).sort((a,b)=>cmp(a.listed_at,b.listed_at)||cmp(a.slug,b.slug));
  const sp=Math.floor(dt.length/2),wfTr=dt.slice(0,sp),wfTe=dt.slice(sp),w3=(a)=>Math.round((a.filter((e)=>Math.abs(e)<=Math.log(3)).length/a.length)*100);
  const res=[[1,'Flat median cap/TVL',{},'baseline',0],[2,'+ size curve, ln(TVL/$100M)',{sz:1},'kept',1],[3,'+ category shrunk (λ=64)',{sz:1,cL:64},'kept',0],[4,'+ 7-day TVL growth',{sz:1,cL:64,g7:1},'tested, not kept',1],[5,'+ age, ln(1+years)',{sz:1,cL:64,ag:1},'tested, not kept',1],[6,'+ chain count, ln(chains)',{sz:1,cL:64,ch:1},'tested, not kept',1],[7,'+ control: shuffled growth',{sz:1,cL:64,pl:1},'must not help',1]].map(([id,term,o,status,chk])=>{
    const loo=comps.map((p,i)=>Math.log(p.mcap_usd/p.tvl_usd)-fitValueSlice(comps.filter((_,j)=>j!==i),ms,o,pMap).predictLogMult(p));
    const wfF=fitValueSlice(wfTr,ms,o,pMap),wf=wfTe.map((p)=>Math.log(p.mcap_usd/p.tvl_usd)-wfF.predictLogMult(p));
    const full=fitValueSlice(comps,ms,o,pMap),last=full.beta.length-1;
    const bt=chk?bootCoef(comps,4201+id,(s)=>fitValueSlice(s,ms,o,pMap).beta[last],full.beta[last],3):{sign_pct:null,se:null};
    return{term,status,loo_miss:rN(Math.exp(med(loo.map(Math.abs))),2),loo_w3:w3(loo),wf_miss:rN(Math.exp(med(wf.map(Math.abs))),2),wf_w3:w3(wf),sign_pct:bt.sign_pct,coef:chk?rN(full.beta[last],3):null,se:bt.se,loo,wf,fit:full};
  });
  const useCat=res[2].loo_miss<=res[1].loo_miss&&res[2].wf_miss<=res[1].wf_miss;if(!useCat)res[2].status='tested, not kept';
  const ch=useCat?res[2]:res[1],chosenOpts=useCat?{sz:1,cL:64}:{sz:1},p10=qtl(ch.loo,.1),p25=qtl(ch.loo,.25),p75=qtl(ch.loo,.75),p90=qtl(ch.loo,.9);
  const inB=(a,l,h)=>Math.round((a.filter((e)=>e>=l&&e<=h).length/a.length)*100);
  return{rows:res.map(({loo,wf,fit,...pub})=>pub),chosenOpts,fit:ch.fit,calibration:{loo_n:ch.loo.length,wf_n:ch.wf.length,loo_w3_pct:ch.loo_w3,wf_w3_pct:ch.wf_w3,loo_in50_pct:inB(ch.loo,p25,p75),wf_in50_pct:inB(ch.wf,p25,p75),loo_in80_pct:inB(ch.loo,p10,p90),wf_in80_pct:inB(ch.wf,p10,p90),res_q:{p10:rN(p10,4),p25:rN(p25,4),p75:rN(p75,4),p90:rN(p90,4)}},summary:{base_mult_100m:rN(Math.exp(ch.fit.beta[0]),4),size_slope:rN(ch.fit.beta[1],4),size_se:res[1].se,cat_used:useCat,loo_miss:ch.loo_miss,wf_miss:ch.wf_miss,flat_loo_miss:res[0].loo_miss,flat_wf_miss:res[0].wf_miss,kept_count:useCat?2:1,tested_count:5}};
}

function fitOddsSlice(tr,ms,o,pMap){
  const base=tr.reduce((s,p)=>s+hasTok(p),0)/tr.length;
  if(o.bs)return{beta:[Math.log(base/Math.max(1e-6,1-base))],medAge:1.5,base,catStats:{},catRates:{},predictProb:()=>base,predictAt:()=>({prob:base})};
  const medAge=med(tr.map((p)=>ageYears(ms,p.listed_at)).filter((v)=>v!==null)),catStats={},catRates={};
  for(const p of tr){const c=p.category||'Other',st=catStats[c]||(catStats[c]={n:0,k:0});st.n++;st.k+=hasTok(p);}
  for(const[c,st]of Object.entries(catStats))catRates[c]=(st.k+12*base)/(st.n+12)-base;
  const featAt=(p,ovA,ovM,ovG)=>{const r=[1],ay=ovA!==undefined?ovA:ageYears(ms,p.listed_at);if(o.ag)r.push(Math.log(1+(ay===null?medAge:ay)));if(o.ms)r.push(ovM!==undefined?ovM:(p.listed_at===null?1:0));if(o.ct)r.push(catRates[p.category||'Other']||0);if(o.sz)r.push(Math.log(p.tvl_usd/BASE));if(o.g7)r.push(ovG!==undefined?ovG:cl(p.change_7d??0,-50,100)/100);if(o.ch)r.push(Math.log(Math.max(1,p.chains.length)));if(o.pl)r.push(pMap[p.slug]||0);return r;};
  const beta=fitLogistic(tr.map((p)=>featAt(p)),tr.map(hasTok),1.5,25),sc=(x)=>sig(x.reduce((s,v,j)=>s+v*beta[j],0));
  return{beta,medAge,base,catStats,catRates,predictProb:(p)=>sc(featAt(p)),predictAt:(p,a,m,g)=>({prob:sc(featAt(p,a,m,g))})};
}

/* Odds ladder on all 442 non-excluded peers (10-fold CV + Walk-Forward + 200 bootstrap refits). */
function oddsLadder(peers,ms){
  const pMap=placeboOf(peers,20261117),ord=peers.slice().sort((a,b)=>cmp(a.slug,b.slug));
  const dt=peers.filter((p)=>p.listed_at!==null).sort((a,b)=>cmp(a.listed_at,b.listed_at)||cmp(a.slug,b.slug));
  const sp=Math.floor(dt.length/2),wfTr=dt.slice(0,sp),wfTe=dt.slice(sp),chO={ag:1,ms:1,ct:1,sz:1,g7:1};
  const res=[[1,'Base rate (442 peers)',{bs:1},'baseline',0],[2,'+ age, ln(1+years)',{ag:1},'kept',1],[3,'+ missing-date flag (59)',{ag:1,ms:1},'kept',1],[4,'+ category share (shrunk)',{ag:1,ms:1,ct:1},'kept',1],[5,'+ size, ln(TVL/$100M)',{ag:1,ms:1,ct:1,sz:1},'kept',1],[6,'+ 7-day TVL growth',chO,'kept',1],[7,'+ chain count, ln(chains)',{...chO,ch:1},'tested, not kept',1],[8,'+ control: shuffled growth',{...chO,pl:1},'must not help',1]].map(([id,term,o,status,chk])=>{
    let b10=0,a10=0,bwf=0,awf=0;
    for(let f=0;f<10;f++){const te=ord.filter((_,i)=>i%10===f),tr=ord.filter((_,i)=>i%10!==f),ft=fitOddsSlice(tr,ms,o,pMap);for(const p of te){const pr=ft.predictProb(p),y=hasTok(p);b10+=(pr-y)**2;if((pr>=.5?1:0)===y)a10++;}}
    const wfF=fitOddsSlice(wfTr,ms,o,pMap);for(const p of wfTe){const pr=wfF.predictProb(p),y=hasTok(p);bwf+=(pr-y)**2;if((pr>=.5?1:0)===y)awf++;}
    const full=fitOddsSlice(peers,ms,o,pMap),last=full.beta.length-1;
    const bt=chk?bootCoef(peers,5201+id,(s)=>fitOddsSlice(s,ms,o,pMap).beta[last],full.beta[last],2):{sign_pct:null,se:null};
    return{term,status,cv_brier:rN(b10/ord.length,3),cv_acc:Math.round((a10/ord.length)*100),wf_brier:rN(bwf/wfTe.length,3),wf_acc:Math.round((awf/wfTe.length)*100),sign_pct:bt.sign_pct,coef:chk?rN(full.beta[last],2):null,se:bt.se,fit:full};
  });
  const ch=res[5],und=peers.filter((p)=>p.listed_at===null),undTok=und.filter((p)=>hasTok(p)===1).length;
  const cohorts=[['0 to 1 yr',0,1],['1 to 2 yr',1,2],['2 to 3 yr',2,3],['3+ yr',3,99]].map(([label,l,h])=>{const g=dt.filter((p)=>{const y=ageYears(ms,p.listed_at);return y>=l&&y<h;}),tok=g.filter((p)=>hasTok(p)===1).length;return{label,peers:g.length,with_token:tok,pct:g.length?Math.round((tok/g.length)*100):0};});
  const b=ch.fit.beta;
  return{rows:res.map(({fit,...pub})=>pub),chosenOpts:chO,fit:ch.fit,cohorts,summary:{peers_total:peers.length,dated_count:dt.length,undated_count:und.length,undated_token:undTok,median_age_years:rN(ch.fit.medAge,2),cv_brier:ch.cv_brier,cv_acc:ch.cv_acc,wf_brier:ch.wf_brier,wf_acc:ch.wf_acc,base_wf_brier:res[0].wf_brier,kept_count:5,tested_count:6,coefs:{age:rN(b[1],3),miss:rN(b[2],3),cat:rN(b[3],3),size:rN(b[4],3),g7:rN(b[5],3)}}};
}

/* 2-yr conditional launch odds: P(token by t+2yr | no token at t); 7d inflows mean-revert over 2yr. */
function conditionalLaunchOdds(p,fit,ms){
  const ay=ageYears(ms,p.listed_at),t=ay===null?fit.medAge:ay,g7=cl(p.change_7d??0,-50,100)/100;
  const now=fit.predictAt(p,t,0,g7),lat=fit.predictAt(p,t+HY,0,0),odds=cl((lat.prob-now.prob)/Math.max(.05,1-now.prob),.05,.95);
  const b=fit.beta,st=fit.catStats[p.category||'Other']||{n:0,k:0};
  return{age_years:ay,age_used:rN(t,2),age_imputed:ay===null,p_now:rN(now.prob,4),p_later:rN(lat.prob,4),token_odds:rN(odds,4),parts:{intercept:rN(b[0],3),age_now:rN(b[1]*Math.log(1+t),3),age_later:rN(b[1]*Math.log(1+t+HY),3),age_delta:rN(b[1]*(Math.log(1+t+HY)-Math.log(1+t)),3),cat_logit:rN(b[3]*(fit.catRates[p.category||'Other']||0),3),cat_k:st.k,cat_n:st.n,size_logit:rN(b[4]*Math.log(p.tvl_usd/BASE),3),g7_logit:rN(b[5]*g7,3)}};
}

/* Picks lowest-gas chain ONLY from the protocol's top 3 chains by DefiLlama TVL order. */
function selectChain(chains){
  const top=(chains&&chains.length)?chains.slice(0,3):['Main chain'];let best=null;
  for(const name of top){const[tx,fund,gas]=CHAIN_COSTS[name]||[.25,2,'native gas'];if(!best||tx<best.tx)best={name,tx,fund,gas,top_chains:top};}
  return best;
}

/* Category-differentiated farm playbooks (6 to 10 concrete steps with explicit cost & time). */
function farmPlan(p,row,scIn){
  const sc=Object.assign({},DEFAULT_SCENARIO,scIn||{}),ch=selectChain(p.chains);
  const dep=sc.deposit_mode==='plan'?cl(Math.round((p.tvl_usd*.0002)/500)*500,1000,25000):sc.deposit_usd;
  const wk=sc.horizon_weeks,ds='$'+dep.toLocaleString('en-US'),c=(p.category||'').toLowerCase();
  const exitTvl=Math.round(p.tvl_usd*.75),d7=p.change_7d===null?'n/a':`${p.change_7d>=0?'+':''}${p.change_7d.toFixed(1)}%`;
  const fS=rN(ch.fund*.5,2),fF=rN(ch.fund,2),tx=ch.tx,nm=p.name,cn=ch.name;
  const S=(tag,text,cost,mins,clb,tlb)=>({tag,text,cost_usd:rN(cost,2),cost_label:clb||(cost?`$${rN(cost,2).toFixed(2)}`:'$0'),mins,time_label:tlb||`${mins} min`});
  const T=(t,x,n,m)=>S(t,x,tx*n,m,`$${rN(tx*n,2).toFixed(2)} (${n} txs)`);
  const C=(x,n,mw)=>S('CADENCE',x,tx*n,wk*mw,`$${rN(tx*n,2).toFixed(2)} (${n} txs)`,`${mw} min/wk (${wk}w)`);
  const W=(ex)=>S('WATCH',`Exit if TVL < ${fmtS(exitTvl)} (-25% from ${fmtS(p.tvl_usd)}; 7d ${d7})${ex}.`,0,10,'$0','5 min/wk');
  const U=(t,v,n)=>S(t,`${v} after ${wk*7}d on ${cn}, revoke approvals & log txs.`,tx*n+fS,15,`$${rN(tx*n+fS,2).toFixed(2)} unwind`);
  const head=[S('SETUP',`Wallet on ${cn} (cheapest of top TVL chains: ${ch.top_chains.join(', ')}) + $${Math.max(5,Math.ceil((fF*2+tx*(wk+8))*1.5))} ${ch.gas}.`,fS,10,`$${fS.toFixed(2)} w/d`),S('VERIFY',`Open ${nm} via defillama.com/protocol/${p.slug}; confirm no token & verify contracts.`,0,10),S('FUND',`Send ${ds} to ${cn} via CEX or bridge; store seed offline.`,fF,10,`$${fF.toFixed(2)} bridge`,'10m+wait')];
  let label='Core product',mid;
  if(/deriv|perp/.test(c)){const tf=rN(tx*2+dep*.0005,2);label='Margin & perps';mid=[S('RISK CAP',`Cap leverage <=2x; keep 15% of ${ds} buffer for funding/slippage.`,0,10),T('DEPOSIT',`Deposit ${ds} USDC margin on ${nm} (${cn}) after $100 test.`,2,15),S('VOLUME',`Open/close hedged perp ($${Math.round(dep*.5).toLocaleString('en-US')} notional).`,tf,15,`$${tf.toFixed(2)} gas+fee`),T('VAULT LP',`Park 25% of ${ds} in ${nm}'s HLP/backstop vault if offered.`,1,10),C(`Run 1 hedged trade weekly for ${wk}w.`,wk*2,6),W(' or funding turns adverse'),U('EXIT','Close perps & withdraw',3)];}
  else if(/lend|cdp/.test(c)){label='Supply & borrow';mid=[T('SUPPLY',`Supply ${ds} collateral to ${nm} (${cn}) after $100 test.`,3,15),T('BORROW',`Borrow 20-25% LTV correlated asset; keep HF >2.0.`,2,10),C(`Check APR & HF weekly for ${wk}w; 1 small repay/top-up.`,wk,5),W(' or HF nears 1.6'),S('RECORD',`Log wallet, txs & ${ds} basis; claim only on ${nm}'s site.`,tx,10,`$${tx.toFixed(2)} claim`),U('REPAY','Repay borrow & withdraw',3)];}
  else if(/dex|liquidity/.test(c)){label='Liquidity & swaps';mid=[S('POOL',`Pick ${nm}'s deepest stable/correlated pool on ${cn}.`,0,10),T('ADD LP',`Add ${ds} LP (after $100 test) + one $100 swap.`,4,15),C(`Run 1 small swap or fee claim weekly for ${wk}w.`,wk,5),W(' or pool depth thins'),U('EXIT','Remove LP & claim fees',3)];}
  else if(/curator|allocator|yield|farm/.test(c)){label=c.includes('curator')?'Curated vault':c.includes('allocator')?'Allocator vault':'Yield vault';mid=[S('AUDIT',`Check underlying markets, caps & exit queue; skip points-only.`,0,10),T('DEPOSIT',`Deposit ${ds} into ${nm}'s main vault on ${cn} after $100 test.`,3,15),C(`Touch vault weekly for ${wk}w across snapshots.`,wk,4),W(' or exit queue stalls'),U('WITHDRAW','Redeem vault shares',2)];}
  else if(/rwa|basis|stable/.test(c)){label=c.includes('rwa')?'Tokenised RWA':'Yield dollar / basis';mid=[T('MINT',`Check KYC/min-ticket; mint/subscribe ${ds} of ${nm} (${cn}).`,2,20),S('HOLD',`Hold receipt ${wk}w; check official partner pools for boosts.`,tx*2,wk*3,`$${rN(tx*2,2).toFixed(2)} (2 txs)`,`3m/wk (${wk}w)`),W(', peg slips >1%, or redemptions pause'),U('REDEEM','Redeem to USDC',2)];}
  else if(c.includes('prediction')){label='Prediction liquidity';mid=[S('MARKETS',`Pick liquid near-term markets on ${nm} (${cn}); check rules.`,0,10),C(`Post balanced limit orders (${ds}) weekly for ${wk}w.`,wk,6),W(' or dispute risk rises'),U('SETTLE','Cancel quotes & claim',2)];}
  else if(/restak|staking pool/.test(c)){label='Staking / restaking';mid=[T('STAKE',`Check unbonding & slashing; stake ${ds} on ${nm} (${cn}) after $100 test.`,3,15),W(' or slashing occurs'),U('UNBOND','Unbond & withdraw',2)];}
  else{mid=[T('ENTER',`Deposit ${ds} into ${nm} (${cn}) after $100 test; verify exit.`,3,15),C(`Run 1 qualifying action weekly for ${wk}w.`,wk,4),W(' or withdrawals pause'),U('EXIT','Withdraw principal',2)];}
  const steps=head.concat(mid),fees=rN(steps.reduce((s,st)=>s+st.cost_usd,0),2),hrs=rN(steps.reduce((s,st)=>s+st.mins,0)/60,2);
  const tbill=rN(dep*(sc.tbill_apy_pct/100)*(wk/52),2),slice=rN(row.implied_value_usd*(sc.drop_share_pct/100)*(dep/(p.tvl_usd+dep)),2);
  const netUsd=rN(slice-fees-tbill,2),netHr=rN(netUsd/Math.max(.25,hrs),2);
  const verdict=(netUsd>0&&netHr>=sc.hourly_hurdle_usd)?'FARM':netUsd>0?'MARGINAL':'SKIP';
  const grid=[3.5,7,14].map((sh)=>({share_pct:sh,cells:[1000,5000,10000,25000].map((tk)=>({deposit_usd:tk,net_usd:rN(row.implied_value_usd*(sh/100)*(tk/(p.tvl_usd+tk))-fees-tk*(sc.tbill_apy_pct/100)*(wk/52),2)}))}));
  const dPct=row.implied_value_usd*.01*(dep/(p.tvl_usd+dep)),beShare=dPct>0?rN(fees/dPct,2):null;
  const rDol=(row.implied_value_usd*(sc.drop_share_pct/100))/(p.tvl_usd+dep),tbR=(sc.tbill_apy_pct/100)*(wk/52);
  const paysFrom=rDol>tbR?Math.ceil((fees/(rDol-tbR))/50)*50:null;
  const plain=steps.map((st,i)=>{const l=`${i+1}. [${st.tag}] ${st.text} Cost: ${st.cost_label}. Time: ${st.time_label}.`;return l.length>596?l.slice(0,593)+'...':l;});
  return{strategy_label:label,chain:cn,top_chains:ch.top_chains,deposit_usd:dep,horizon_weeks:wk,fees_usd:fees,tbill_usd:tbill,slice_usd:slice,net_usd:netUsd,hands_on_hours:hrs,net_per_hour_usd:netHr,verdict,breakeven_share_pct:beShare,pays_from_usd:paysFrom,exit_tvl_usd:exitTvl,step_count:steps.length,grid,steps,plain_steps:plain};
}

/* Full deterministic radar pipeline: ledger -> value -> odds -> 200 bootstrap refits -> board + plans. */
function computeRadar(snap,scIn){
  const ms=Date.parse(snap.as_of+'T00:00:00Z'),sc=Object.assign({},DEFAULT_SCENARIO,scIn||{}),L=ledgerOf(snap),pDisc=fitParentDiscount(L.oddsPeers);
  const vLad=valueLadder(L.cleanComps,ms),oLad=oddsLadder(L.oddsPeers,ms),vFit=vLad.fit,oFit=oLad.fit,rQ=vLad.calibration.res_q;
  const B=200,r=rng32(20261201),nR=L.rankedProtocols.length,rDraws=Array.from({length:nR},()=>new Array(B)),draw=(a)=>Array.from({length:a.length},()=>a[Math.floor(r()*a.length)]);
  for(let b=0;b<B;b++){
    const vf=fitValueSlice(draw(L.cleanComps),ms,vLad.chosenOpts,{}),of=fitOddsSlice(draw(L.oddsPeers),ms,oLad.chosenOpts,{});
    const bv=L.rankedProtocols.map((it,k)=>({k,v:it.protocol.tvl_usd*Math.exp(vf.predictLogMult(it.protocol))*conditionalLaunchOdds(it.protocol,of,ms).token_odds*(it.tier==='offlist'?pDisc.multiplier:1),s:it.protocol.slug})).sort((a,c)=>(c.v-a.v)||cmp(a.s,c.s));
    for(let rk=0;rk<nR;rk++)rDraws[bv[rk].k][b]=rk+1;
  }
  const scored=L.rankedProtocols.map((it,i)=>{
    const p=it.protocol,lB=vFit.beta[0],lS=vFit.beta[1]*Math.log(p.tvl_usd/BASE),lC=vLad.chosenOpts.cL?(vFit.catEff[p.category||'Other']||0):0,m=Math.exp(lB+lS+lC);
    const o=conditionalLaunchOdds(p,oFit,ms),pm=it.tier==='offlist'?pDisc.multiplier:1,imp=Math.max(1,Math.round(p.tvl_usd*m*o.token_odds*pm)),bd=(q)=>Math.max(1,Math.round(imp*Math.exp(q)));
    return{slug:p.slug,name:p.name,category:p.category,family:catFam(p.category),chains:p.chains,tvl_usd:p.tvl_usd,change_7d:p.change_7d,listed_at:p.listed_at,age_days:ageDays(ms,p.listed_at),age_years:o.age_years===null?null:rN(o.age_years,2),tier:it.tier,lane:it.lane,parent_discount:pm,base_mult:rN(Math.exp(lB),4),size_mult:rN(Math.exp(lS),4),cat_mult:rN(Math.exp(lC),4),fitted_mult:rN(m,4),value_if_launch_usd:Math.max(1,Math.round(p.tvl_usd*m)),p_now:o.p_now,p_later:o.p_later,token_odds:o.token_odds,odds_parts:o.parts,implied_value_usd:imp,p10_usd:bd(rQ.p10),p25_usd:bd(rQ.p25),p75_usd:bd(rQ.p75),p90_usd:bd(rQ.p90),rank_lo:Math.round(qtl(rDraws[i],.1)),rank_hi:Math.round(qtl(rDraws[i],.9)),_p:p};
  }).sort((a,b)=>(b.implied_value_usd-a.implied_value_usd)||cmp(a.slug,b.slug));
  let totalImp=0,totalTvl=0;const verdicts={FARM:0,MARGINAL:0,SKIP:0};
  const rows=scored.map((rw,idx)=>{rw.rank=idx+1;if(rw.rank_lo>rw.rank)rw.rank_lo=rw.rank;if(rw.rank_hi<rw.rank)rw.rank_hi=rw.rank;const fp=farmPlan(rw._p,rw,sc);delete rw._p;rw.farm_steps=fp.plain_steps;delete fp.plain_steps;rw.farm_plan=fp;totalImp+=rw.implied_value_usd;totalTvl+=rw.tvl_usd;verdicts[fp.verdict]++;return rw;});
  const checksum=fnv1aHex(rows.map((rw)=>`${rw.rank}:${rw.slug}:${rw.implied_value_usd}`).join('|'));
  const pk=(p,ex)=>Object.assign({slug:p.slug,name:p.name,symbol:p.symbol,category:p.category,chains:p.chains,tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,change_7d:p.change_7d},ex);
  const byC=(a,b)=>(b.mcap_usd-a.mcap_usd)||cmp(a.slug,b.slug);
  const pricedComps=L.cleanComps.map((p)=>pk(p,{family:catFam(p.category),cap_tvl:rN(p.mcap_usd/p.tvl_usd,4),model_cap_usd:Math.round(p.tvl_usd*Math.exp(vFit.predictLogMult(p)))})).sort(byC);
  const tokenTrades=L.tokenTrades.map(({protocol:p,clean,note})=>pk(p,{cap_tvl:rN(p.mcap_usd/p.tvl_usd,4),clean,note})).sort(byC);
  const excluded=L.excluded.map(({protocol:p,lane,reason})=>pk(p,{lane,reason})).sort((a,b)=>(b.tvl_usd-a.tvl_usd)||cmp(a.slug,b.slug));
  const{total,accounted,counts,watchlist_reproduced,watchlist_total}=L;
  return{meta:{model_version:'radar-v3-huber',as_of:snap.as_of,floor_usd:snap.floor_usd,board_size:rows.length,total_tvl_usd:totalTvl,total_implied_usd:totalImp,checksum,verdicts,scenario:sc},ledger:{total,accounted,counts,watchlist_reproduced,watchlist_total},parent_discount:pDisc,value_ladder:vLad.rows,value_summary:vLad.summary,calibration:vLad.calibration,odds_ladder:oLad.rows,odds_summary:oLad.summary,odds_cohorts:oLad.cohorts,rows,priced_comps:pricedComps,token_trades:tokenTrades,excluded};
}

root.TokenRadarModel={DEFAULT_SCENARIO,CHAIN_COSTS,ledgerOf,fitParentDiscount,valueLadder,oddsLadder,conditionalLaunchOdds,selectChain,farmPlan,computeRadar,fnv1aHex};
})(typeof globalThis!=='undefined'?globalThis:this);
