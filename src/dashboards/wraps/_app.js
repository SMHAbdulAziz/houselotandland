<script>
// ---- Possible Wraps ----
// Records: collection "leads". Deal rules: doc config/rules. Scan progress: runs/latest. Back office track: "wraps".
// Each lead is sized live: cash to take the deed (arrears / back taxes / HOA / redemption payoff + closing + cash to seller),
// a wrap exit (price, buyer's down payment, wrap payment, monthly spread over the existing loan) and an assignment exit.
// Texas law (checked Dec 15, 2026): no redemption after a mortgage foreclosure; redemption only after a tax sale
// (Tax Code 34.21: 2 years homestead/ag, 180 days otherwise) or an HOA assessment-lien foreclosure (Property Code 209.011: 180 days).
const STAGES=["Found","Researching","Contacted","Offer out","Under contract","Assigned","Wrapped","Dead"];
const KINDS={pre:"Pre-foreclosure (trustee sale posted)",taxpre:"Tax suit / tax sale pending",taxred:"Tax sale: in redemption",hoared:"HOA foreclosure: in redemption"};
const SHORT={pre:"Pre-foreclosure",taxpre:"Tax sale pending",taxred:"Tax redemption",hoared:"HOA redemption"};
const DEF_BB={closing:3000,cashToSeller:0,wrapPricePct:100,buyerDownPct:10,wrapRate:9,wrapYears:30,minSpread:300,assignFee:15000,minEquityPct:15,
  counties:["Dallas","Tarrant","Collin","Denton","Ellis","Kaufman","Rockwall","Johnson","Parker","Hunt","Grayson","Wise","Hood","Navarro"],kinds:["pre","taxpre","taxred","hoared"]};
const SCAN_TASK="trig_014izpWPdFSQszd3HSpbFEP7";
let rows=[],bb={...DEF_BB},bbSaved=null,stageF=null,verdictF="",editing=null,col=null,dbRef=null,mcpRef=null,readOnly=false,run=null;
const $=id=>document.getElementById(id);
function toast(t){const el=$("toast");el.textContent=t;el.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>el.hidden=true,2600)}
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
const num=v=>{if(v==null||v==="")return null;const n=parseFloat(String(v).replace(/[$,%\s]/g,""));return isFinite(n)?n:null};
const usd=v=>v==null||!isFinite(v)?"—":(v<0?"−":"")+"$"+Math.abs(Math.round(v)).toLocaleString();
const r500=v=>Math.round(v/500)*500;
const amort=(P,rate,yrs)=>{const n=yrs*12,r=rate/100/12;return P<=0?0:r===0?P/n:P*r/(1-Math.pow(1+r,-n))};
const ymd=d=>d.toISOString().slice(0,10);
const addDays=(s,n)=>{const d=new Date(s+"T12:00:00");d.setDate(d.getDate()+n);return ymd(d)};
const addYears=(s,n)=>{const d=new Date(s+"T12:00:00");d.setFullYear(d.getFullYear()+n);return ymd(d)};
const daysTo=s=>Math.round((new Date(s+"T12:00:00")-new Date(ymd(new Date())+"T12:00:00"))/864e5);
$("f-stage").innerHTML=STAGES.map(s=>`<option>${s}</option>`).join("");
$("f-kind").innerHTML=Object.entries(KINDS).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join("");
$("kindF").innerHTML+=Object.entries(SHORT).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join("");

/* ---------- clocks: sale date or redemption deadline ---------- */
function clock(r){
  const sd=r.saleDate||"",rec=r.deedRecorded||"";
  if(r.kind==="pre"||r.kind==="taxpre"){if(!sd)return null;return{label:`${r.kind==="pre"?"Trustee sale":"Tax sale"} ${sd}`,date:sd,days:daysTo(sd)}}
  if(r.kind==="taxred"){const base=rec||sd;if(!base)return null;
    // Tax Code 34.21: 2 years after the purchaser's deed is filed for a homestead or ag land, 180 days otherwise.
    if(r.homestead==="no"){const d=addDays(base,180);return{label:`Redeem by ${d} (180 days, not homestead)`,date:d,days:daysTo(d)}}
    const d=addYears(base,2);return{label:`Redeem by ${d} (2 years${r.homestead==="yes"?", homestead":"; 180 days if not homestead"})`,date:d,days:daysTo(d)}}
  if(r.kind==="hoared"){const base=rec||sd;if(!base)return null;const d=addDays(base,180);
    // Property Code 209.011: 180 days after the HOA mails notice of the sale; the sale or deed date is a close stand-in.
    return{label:`Redeem by about ${d} (180 days after the HOA's notice)`,date:d,days:daysTo(d)}}
  return null;
}
/* ---------- deal math ---------- */
function redemptionEst(r){
  const q=num(r.redeem);if(q!=null)return{amt:q,how:"quoted payoff"};
  const bid=num(r.bid);if(bid==null)return{amt:null,how:""};
  if(r.kind==="taxred"){const base=r.deedRecorded||r.saleDate;const yr2=base&&daysTo(addYears(base,1))<0&&r.homestead!=="no";
    return{amt:bid*(yr2?1.5:1.25),how:`sale price ${usd(bid)} + ${yr2?"50":"25"}% premium (Tax Code 34.21; plus recording and costs the buyer paid)`}}
  if(r.kind==="hoared")return{amt:bid,how:`sale price ${usd(bid)} + the HOA's assessments, interest and costs (Property Code 209.011); get the payoff`};
  return{amt:null,how:""};
}
function size(r,B=bb){
  const value=num(r.value),repairs=num(r.repairs)||0,bal=num(r.loanBalance),pmt=num(r.payment);
  const red=r.kind==="taxred"||r.kind==="hoared"?redemptionEst(r):{amt:null,how:""};
  const cure=(num(r.arrears)||0)+(num(r.taxesOwed)||0)+(num(r.hoaOwed)||0);
  const cash=num(r.cashToSeller)??(+B.cashToSeller||0);
  const entry=(red.amt||0)+cure+(+B.closing||0)+cash+repairs;
  const debt=bal||0;
  const t=[];
  if(value==null)t.push({label:"Value unknown",st:"unk"});
  if(bal==null&&r.kind!=="taxred")t.push({label:"Loan balance unknown",st:"unk",why:"Tap Look up, or read it from the notice"});
  if((r.kind==="taxred"||r.kind==="hoared")&&red.amt==null)t.push({label:"Redemption payoff unknown",st:"unk",why:"Enter the sale price or a quoted payoff"});
  const out={value,repairs,bal,pmt,red,cure,cash,entry,debt,tests:t,wrap:null,assign:null,equity:null,verdict:"n"};
  if(value==null)return out;
  const equity=value-debt-entry;out.equity=equity;
  const eqOk=equity>=value*(+B.minEquityPct||0)/100;
  t.push({label:`Equity after your costs ${usd(equity)} (${Math.round(equity/value*100)}%)`,st:eqOk?"pass":"fail",why:eqOk?"":`under ${B.minEquityPct}% of value`});
  // Wrap: buyer pays price P with a down payment; you carry the rest at the wrap rate and keep paying the existing loan.
  const P=r500(value*(+B.wrapPricePct||100)/100),down=Math.round(P*(+B.buyerDownPct||0)/100),note=P-down,bp=amort(note,+B.wrapRate||0,+B.wrapYears||30);
  const spread=bp-(pmt||0),atClose=down-entry;
  const wOk=pmt!=null||!bal?spread>=(+B.minSpread||0)&&note>=debt:null;
  out.wrap={P,down,note,bp,spread,atClose,ok:wOk};
  t.push(wOk==null?{label:"Wrap spread unknown (no loan payment)",st:"unk"}:{label:`Wrap spread ${usd(spread)}/mo`,st:wOk?"pass":"fail",why:wOk?"":note<debt?"wrap note is smaller than the loan":`under ${usd(B.minSpread)}/mo`});
  t.push({label:`Down payment ${atClose>=0?"covers":"short of"} your costs by ${usd(Math.abs(atClose))}`,st:atClose>=0?"pass":"near"});
  // Assignment: an end buyer pays your costs to take the deed plus your fee, and takes over the loan.
  out.assign={fee:+B.assignFee||0,buyerCash:entry+(+B.assignFee||0)};
  out.verdict=!eqOk?"p":wOk===true?"w":wOk===false?"a":"n";
  if(t.some(x=>x.st==="unk")&&out.verdict!=="p")out.verdict=out.verdict==="w"?"w":"n";
  return out;
}
const VERDICT={w:"Wrap",a:"Assign",n:"Needs data",p:"Pass"};

/* ---------- list ---------- */
function searchMatch(rec,q){const words=String(q||"").toLowerCase().trim().split(/\s+/).filter(Boolean);if(!words.length)return true;
  const hay=["name","address","city","county","zip","owner","lender","docNo","notes","next","stage"].map(k=>rec[k]??"").join(" ").toLowerCase();return words.every(w=>hay.includes(w))}
let listPager=null;
let bulk=null;
function render(){
  const counts=Object.fromEntries(STAGES.map(s=>[s,0]));rows.forEach(r=>{if(counts[r.stage]!=null)counts[r.stage]++});
  $("pipe").innerHTML=STAGES.map(s=>`<button type="button" class="stage" data-s="${esc(s)}" aria-pressed="${stageF===s}"><b>${counts[s]}</b><span>${esc(s)}</span></button>`).join("");
  const sized=rows.map(r=>({r,s:size(r),c:clock(r)}));
  const vc={w:0,a:0,n:0,p:0};sized.forEach(x=>vc[x.s.verdict]++);
  $("vchips").innerHTML=[["","All"],["w",`Wrap (${vc.w})`],["a",`Assign (${vc.a})`],["n",`Needs data (${vc.n})`],["p",`Pass (${vc.p})`]].map(([v,l])=>`<button type="button" class="chip" data-v="${v}" aria-pressed="${verdictF===v}">${esc(l)}</button>`).join("");
  const cs=[...new Set(rows.map(r=>r.county).filter(Boolean))].sort();const cf=$("countyF"),cur=cf.value;
  cf.innerHTML=`<option value="">All counties</option>`+cs.map(s=>`<option ${s===cur?"selected":""}>${esc(s)}</option>`).join("");
  const q=$("listSearch").value,kf=$("kindF").value,cfv=cf.value;
  const open=x=>!["Assigned","Wrapped","Dead"].includes(x.r.stage);
  const vis=sized.filter(({r,s})=>searchMatch(r,q)&&(!stageF||r.stage===stageF)&&(!verdictF||s.verdict===verdictF)&&(!kf||r.kind===kf)&&(!cfv||r.county===cfv))
    .sort((a,b)=>(open(b)-open(a))||((a.c&&a.c.days>=0?a.c.days:9999)-(b.c&&b.c.days>=0?b.c.days:9999))||"wanp".indexOf(a.s.verdict)-"wanp".indexOf(b.s.verdict));
  if(!listPager)listPager=makePager("listPager","hll_wraps_rows",render,"");
  const shown=listPager.slice(vis);
  $("list").innerHTML=vis.length?shown.map(x=>card(x.r,x.s,x.c)).join(""):`<div class="empty">${rows.length?"No leads match this filter.":"No leads yet. Tap “Find leads” to scan the county foreclosure lists, or “+ Add lead” to enter one."}</div>`;
  shown.forEach(x=>{if(openDet.has(x.r.id))loadDet(x.r.id)});
  if(!bulk)bulk=makeBulk({list:$("list"),items:"article.card",idOf:el=>(el.querySelector("[data-advise]")||{dataset:{}}).dataset.advise,noun:"lead",nouns:"leads",
    canWrite:()=>!!col&&!readOnly,del:async id=>{await col.doc(id).delete();if(editing&&editing.id===id)$("sheet").hidden=true}});
  bulk.paint(shown.map(x=>x.r.id),vis.map(x=>x.r.id));
}
function card(r,s,c){
  const today=ymd(new Date());
  const loc=[r.address,r.city,["TX",r.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const W=s.wrap,A=s.assign;
  const ck=c?`<p class="next"><span class="clock ${c.days<0?"hot":c.days<=14?"hot":c.days<=45?"soon":""}">${esc(c.label)}${c.days<0?` · passed ${-c.days} days ago`:` · ${c.days} days left`}</span></p>`:"";
  return `<article class="card">
    <div class="row1">
      <div><p class="name">${esc(r.name||r.address||"Lead")}</p><div class="loc">${esc(loc)}${r.county?` · ${esc(r.county)} Co.`:""}${r.owner?` · ${esc(r.owner)}`:""}${r.lender?` · ${esc(r.lender)}`:""}</div></div>
      <div class="pills"><span class="kindtag">${esc(SHORT[r.kind]||"Kind?")}</span><span class="verdict ${s.verdict}">${VERDICT[s.verdict]}</span><span class="pill st">${esc(r.stage||"Found")}</span></div>
    </div>
    ${ck}
    ${facts(r)}
    <div class="tests">${s.tests.map(t=>`<span class="t ${t.st}" title="${esc(t.why||"")}">${t.st==="pass"?"✓":t.st==="fail"?"✗":t.st==="near"?"≈":"?"} ${esc(t.label)}</span>`).join("")}</div>
    <div class="math">
      <div>Take the deed: ${s.red.amt!=null?`redemption <b>${usd(s.red.amt)}</b> + `:""}${s.cure?`cure <b>${usd(s.cure)}</b> (arrears/taxes/HOA) + `:""}closing ${usd(bb.closing)}${s.cash?` + seller ${usd(s.cash)}`:""}${s.repairs?` + repairs ${usd(s.repairs)}`:""} = <b>${usd(s.entry)}</b>${s.bal!=null?` · existing loan ${usd(s.bal)}${s.pmt!=null?` at ${usd(s.pmt)}/mo`:""}${pctRate(r.rate)!=null?` (${esc(pctRate(r.rate))}%)`:""}`:""}</div>
      ${s.red.how?`<div class="note" style="margin:0">Redemption: ${esc(s.red.how)}</div>`:""}
      ${W?`<div>Wrap: price <b>${usd(W.P)}</b>, buyer puts <b>${usd(W.down)}</b> down, you carry ${usd(W.note)} at ${bb.wrapRate}% / ${bb.wrapYears} yrs = <b>${usd(W.bp)}/mo</b> to you − ${usd(s.pmt||0)} loan = <b>${usd(W.spread)}/mo</b> spread · ${W.atClose>=0?`you keep ${usd(W.atClose)} at closing`:`you bring ${usd(-W.atClose)} at closing`}</div>`:""}
      ${A&&s.value!=null?`<div>Assign: end buyer brings <b>${usd(A.buyerCash)}</b> (your costs + ${usd(A.fee)} fee)${s.bal?" and takes over the loan":""} · value ${usd(s.value)}, equity after costs <b>${usd(s.equity)}</b></div>`:""}
    </div>
    ${r.kind==="taxred"||r.kind==="hoared"?`<p class="warnbox">Redemption lead: only the former owner (or their heirs) can redeem. Buy their redemption right with a deed from them, then pay the redemption through a title company before the deadline. Confirm the payoff and the deadline with the buyer at the sale and with title.</p>`:""}
    ${r.next?`<p class="next ${r.date&&r.date<today&&!["Assigned","Wrapped","Dead"].includes(r.stage)?"due":""}"><strong>Next:</strong> ${esc(r.next)}${r.date?` · ${esc(r.date)}`:""}</p>`:r.date?`<p class="next ${r.date<today?"due":""}"><strong>Next touch:</strong> ${esc(r.date)}</p>`:""}
    ${r.notes?`<p class="note">${esc(String(r.notes).slice(0,600))}${String(r.notes).length>600?"…":""}</p>`:""}
    <div class="acts">${readOnly?"":`<button type="button" data-edit="${r.id}">Edit</button>`}<button type="button" data-det="${r.id}" aria-expanded="${openDet.has(r.id)}">${openDet.has(r.id)?"Hide details":"Property details"}</button><button type="button" data-advise="${r.id}">✦ Deal Advisor</button>${readOnly?"":`<button type="button" data-look="${r.id}" title="Uses the saved BatchData answer when there is one (free); otherwise 1 lookup credit. Everything returned is kept.">${r.bd?"Look up (saved)":"Look up"}</button><button type="button" data-skip="${r.id}" title="Uses a saved skip trace when there is one (free); otherwise 1 credit. Call or text only with recorded consent.">${r.contacts?"Contacts (saved)":"Skip trace owner"}</button>`}${r.url?`<a href="${esc(r.url)}" target="_blank" rel="noopener">Notice / record ↗</a>`:""}${r.county?`<a href="${esc(countyLink(r.county))}" target="_blank" rel="noopener">${esc(r.county)} records ↗</a>`:""}</div>
    ${detHtml(r)}
  </article>`;
}
function countyLink(c){const m={dallas:"https://dallas.tx.publicsearch.us/",tarrant:"https://tarrant.tx.publicsearch.us/",collin:"https://collin.tx.publicsearch.us/",denton:"https://denton.tx.publicsearch.us/"};
  return m[String(c).toLowerCase()]||`https://www.google.com/search?q=${encodeURIComponent(c+" County Texas notice of trustee sale foreclosure postings")}`}
document.addEventListener("click",e=>{
  const s=e.target.closest("[data-s]");if(s){stageF=stageF===s.dataset.s?null:s.dataset.s;listPager&&listPager.reset();render();return}
  const v=e.target.closest("[data-v]");if(v){verdictF=v.dataset.v;listPager&&listPager.reset();render();return}
  const ed=e.target.closest("[data-edit]");if(ed){openSheet(rows.find(x=>x.id===ed.dataset.edit));return}
  const ad=e.target.closest("[data-advise]");if(ad&&advisor){advSel=ad.dataset.advise;advisor.open(advSel);return}
  const lk=e.target.closest("[data-look]");if(lk){lookUp(lk.dataset.look,lk);return}
  const sk=e.target.closest("[data-skip]");if(sk){skipTrace(sk.dataset.skip,sk);return}
  const dt=e.target.closest("[data-det]");if(dt){const id=dt.dataset.det;openDet.has(id)?openDet.delete(id):openDet.add(id);render();return}
  const rl=e.target.closest("[data-relook]");if(rl){if(rl.dataset.armed){lookUp(rl.dataset.relook,rl,true)}else{rl.dataset.armed="1";rl.textContent="Tap again to spend 1 credit";setTimeout(()=>{delete rl.dataset.armed;rl.textContent="Refresh from BatchData (1 credit)"},3000)}return}
  const rs=e.target.closest("[data-reskip]");if(rs){if(rs.dataset.armed){skipTrace(rs.dataset.reskip,rs,true)}else{rs.dataset.armed="1";rs.textContent="Tap again to spend 1 credit";setTimeout(()=>{delete rs.dataset.armed;rs.textContent="New skip trace (1 credit)"},3000)}return}
});
["kindF","countyF"].forEach(id=>$(id).addEventListener("change",()=>{listPager&&listPager.reset();render()}));
$("listSearch").addEventListener("input",()=>{listPager&&listPager.reset();render()});

/* ---------- add / edit ---------- */
const F=["kind","stage","address","city","zip","county","owner","mailing","phone","email","homestead","saleDate","deedRecorded","lender","value","repairs","loanBalance","payment","rate","arrears","taxesOwed","hoaOwed","bid","redeem","cashToSeller","date","next","docNo","url","notes"];
const NUMF=new Set(["value","repairs","loanBalance","payment","rate","arrears","taxesOwed","hoaOwed","bid","redeem","cashToSeller"]);
function openSheet(r){
  editing=r||null;$("formTitle").textContent=r?"Edit lead":"Add lead";$("delBtn").hidden=!r;
  F.forEach(k=>$("f-"+k).value=r?(r[k]??""):({kind:"pre",stage:"Found"}[k]||""));
  $("sheet").hidden=false;$("f-address").focus();
}
$("addBtn").onclick=()=>openSheet(null);
$("cancelBtn").onclick=()=>$("sheet").hidden=true;
$("sheet").addEventListener("click",e=>{if(e.target.id==="sheet")$("sheet").hidden=true});
$("form").addEventListener("submit",async e=>{
  e.preventDefault();if(!col){toast("Saving isn't available in this view");return}
  const body={};F.forEach(k=>{const v=$("f-"+k).value.trim();body[k]=NUMF.has(k)?num(v):v});
  if(!body.address){toast("Enter the street address.");return}
  body.name=body.address;body.state="TX";body.updated=new Date().toISOString();
  try{if(editing)await col.doc(editing.id).update(body);else await col.add({...body,foundAt:body.updated,source:"Added by hand"});$("sheet").hidden=true;toast("Saved")}
  catch(err){if(err?.code==="invalid_argument"){readOnly=true;render();toast("You have view-only access")}else toast("Couldn't save. Try again in a moment.")}
});
let delArmed=false;
$("delBtn").onclick=async()=>{
  if(!delArmed){delArmed=true;$("delBtn").textContent="Tap again to delete";setTimeout(()=>{delArmed=false;$("delBtn").textContent="Delete"},3000);return}
  delArmed=false;$("delBtn").textContent="Delete";
  try{await col.doc(editing.id).delete();$("sheet").hidden=true;toast("Deleted")}catch{toast("Couldn't delete. Try again.")}
};

/* ---------- BatchData, click only ---------- */
const BD="BatchData";
const bdParse=r=>{const p=r&&r.payload;if(p&&typeof p==="object")return p;try{return JSON.parse(p)}catch(_){return null}};
function bdErr(e){const c=e&&e.code;
  if(c==="server_not_connected"||c==="selection_required")return "BatchData isn't connected for this view. Add or reconnect it in Settings → Connectors.";
  if(c==="needs_reauth")return "BatchData needs you to sign in again in Settings → Connectors.";
  if(c==="not_in_manifest"||c==="approval_required"||c==="not_granted")return "BatchData needs your permission. Tap the button again and choose Allow.";
  if(c==="tool_error")return "BatchData couldn't find this property. Check the street, city and ZIP (or your BatchData balance).";
  if(c==="server_unavailable")return "BatchData didn't respond. Try again in a minute.";
  return "BatchData lookup failed. Try again.";}
async function mcp(){if(!mcpRef)mcpRef=await window.claude.use("mcp").catch(()=>null);return mcpRef}
function addrInput(r,pre){const o={};o[pre+"street"]=r.address;o[pre+"state"]="TX";if(r.city)o[pre+"city"]=r.city;if(hubZip5(r.zip))o[pre+"zip"]=hubZip5(r.zip);return o}
// Every BatchData answer is kept whole in the back office store (DealAdvisor.bd, D1 table bd_raw) and read from there first:
// a property that was already looked up, searched or traced (on any dashboard or by a scheduled search) costs nothing again.
const BDS=()=>window.DealAdvisor&&DealAdvisor.bd;
const addrOf=r=>({address:r.address,city:r.city||"",state:"TX",zip:hubZip5(r.zip)||""});
const pctRate=v=>{const n=num(v);return n==null?null:n>0&&n<1?+(n*100).toFixed(3):n};
function lookPatch(r,p){
  const B=BDS(),s=B.summary(p),patch={},fill=(k,v)=>{if(v!=null&&v!==""&&(r[k]==null||r[k]===""))patch[k]=v};
  fill("zip",s.zip);fill("county",s.county);fill("city",p.address&&p.address.city);
  fill("value",s.estimatedValue);fill("loanBalance",s.loanBalance);fill("payment",s.loanPayment);fill("rate",s.loanRate);fill("lender",s.lender);
  fill("owner",s.owner);fill("mailing",s.mailing);fill("beds",s.beds);fill("baths",s.baths);fill("sqft",s.sqft);fill("yearBuilt",s.yearBuilt);fill("acres",s.acres);
  fill("apn",s.apn);fill("legal",s.legal);fill("countyValue",s.appraised);fill("fmv",s.fmv);
  if(r.kind==="pre")fill("saleDate",s.auctionDate);
  if(/^https:\/\//.test(s.listingUrl))fill("url",s.listingUrl);
  if(p.owner&&p.owner.ownerOccupied===true&&!r.homestead)patch.homestead="yes";
  return{patch,summary:s};
}
async function lookUp(id,btn,refresh){
  const r=rows.find(x=>x.id===id);if(!r)return;
  if(readOnly||!col){toast("You have view-only access here.");return}
  if(!r.address||!(r.city||r.zip)){toast("Add the street address and a city or ZIP first.");openSheet(r);return}
  const m=await mcp();if(!m||!BDS()){toast("BatchData isn't available in this view. Open the dashboard in claude.ai.");return}
  const t0=btn.textContent;btn.disabled=true;btn.textContent=refresh?"Refreshing…":"Looking up…";
  try{
    const res=await BDS().lookup(m,addrOf(r),{app:"wraps",refresh:!!refresh});
    const now=new Date().toISOString();
    if(!res.prop){await col.doc(id).update({enrich:{at:now,error:"BatchData has no record at that address."},updated:now});toast("BatchData has no record at that address.");}
    else{
      const {patch,summary}=lookPatch(r,res.prop);
      patch.bd={...summary,at:res.at,tool:res.tool||"lookup_property"};patch.enrich={at:res.at,estimatedValue:summary.estimatedValue,equityPercent:summary.equityPercent,lienCount:summary.lienCount,appraised:summary.appraised};
      patch.updated=now;await col.doc(id).update(patch);
      if(summary.appraised&&dbRef){try{const h=await dbRef.doc("hubmap/"+id).get();if(h.exists&&h.data().hubPid)await DealAdvisor.saveAppraised(m,h.data().hubPid,summary.appraised,"BatchData (appraisal district)")}catch(_){}}
      toast(res.cached?`Used the BatchData answer saved ${when(res.at)}: no credit spent.`:`Looked up and saved: ${VERDICT[size({...r,...patch}).verdict]}.`);
      delete detCache[id];openDet.add(id);render();
    }
  }catch(e){toast(bdErr(e))}
  btn.disabled=false;btn.textContent=t0;
}
async function skipTrace(id,btn,refresh){
  const r=rows.find(x=>x.id===id);if(!r)return;
  if(readOnly||!col){toast("You have view-only access here.");return}
  if(!r.address||!(r.city||r.zip)){toast("Add the street address and a city or ZIP first.");openSheet(r);return}
  const m=await mcp();if(!m||!BDS()){toast("BatchData isn't available in this view. Open the dashboard in claude.ai.");return}
  const t0=btn.textContent;btn.disabled=true;btn.textContent="Tracing…";
  try{
    const res=await BDS().skip(m,addrOf(r),{app:"wraps",refresh:!!refresh});
    const ps=res.st?BDS().persons(res.st):[];
    const patch={contacts:{at:res.at||new Date().toISOString(),persons:ps.slice(0,8)},updated:new Date().toISOString()};
    const own=ps.find(p=>p.owner)||ps[0];
    if(ps.some(p=>p.owner&&p.litigator))patch.litigator=true;
    if(own&&!own.litigator){const ok=own.phones.find(p=>!p.dnc&&!p.tcpa&&p.reachable!==false);if(ok&&!r.phone)patch.phone=ok.number;if(own.emails[0]&&!r.email)patch.email=own.emails[0];}
    await col.doc(id).update(patch);
    toast(res.cached?`Used the skip trace saved ${when(res.at)}: no credit spent.`:ps.length?`Found ${ps.length} ${ps.length===1?"person":"people"}; saved.`:"No contacts found (answer saved).");
    delete detCache[id];openDet.add(id);render();
  }catch(e){toast(bdErr(e))}
  btn.disabled=false;btn.textContent=t0;
}
/* ---------- property details (everything saved, no credit) ---------- */
const openDet=new Set(),detCache={};
async function loadDet(id){
  const r=rows.find(x=>x.id===id),box=document.getElementById("det-"+id);if(!r||!box)return;
  const B=BDS();
  if(detCache[id]){box.querySelector(".detbody").innerHTML=recordFacts(r)+(B?B.panel(detCache[id].p,detCache[id].st,{head:detCache[id].head}):"");return}
  const m=await mcp();let p=null,st=null,pAt="",sAt="",pTool="";
  if(m&&B&&r.address){try{const a=await B.latest(m,addrOf(r),"property");if(a){p=a.data;pAt=a.at;pTool=a.tool}}catch(_){}
    try{const b=await B.latest(m,addrOf(r),"skiptrace");if(b){st=b.data;sAt=b.at}}catch(_){}}
  const head=[pAt&&`BatchData property data saved ${esc(when(pAt))}${pTool&&pTool!=="lookup_property"?` (from ${esc(pTool.replace(/_/g," "))})`:""}`,sAt&&`skip trace saved ${esc(when(sAt))}`].filter(Boolean).join(" · ")||(m?"No BatchData answer is saved for this address yet.":"Open the dashboard in claude.ai to load saved BatchData answers.");
  detCache[id]={p,st,head};
  const box2=document.getElementById("det-"+id);if(box2)box2.querySelector(".detbody").innerHTML=recordFacts(r)+(B?B.panel(p,st,{head}):"");
}
function recordFacts(r){
  const L=[];const add=(k,v)=>{if(v!=null&&v!=="")L.push(`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)};
  add("County record",r.countyNote);add("County value",r.countyValue!=null?`${usd(r.countyValue)}${r.fmv?` · FMV ${usd(r.fmv)}`:""}`:"");add("Legal",r.legal);add("Land use",r.landUse);
  add("Flood",r.flood&&(r.flood.zone?`Zone ${r.flood.zone}${r.flood.sfha?" (flood hazard area)":""}`:""));add("Owner of record",r.ownerOfRecord);add("Mailing",r.mailing);
  add("Phone",r.phone);add("Email",r.email);add("Listing",[r.listingStatus,r.listPrice!=null?usd(r.listPrice):"",r.dom!=null?`${r.dom} days on market`:""].filter(Boolean).join(" · "));
  add("Escrow (taxes)",r.escrow!=null?usd(r.escrow)+"/mo":"");add("Source",[r.source,r.foundAt&&("found "+when(r.foundAt))].filter(Boolean).join(", "));
  return L.length?`<section class="bdp-sec"><h4>On this lead</h4><dl class="bdp-dl">${L.join("")}</dl></section>`:"";
}
function facts(r){
  const b=r.bd||{},f=[];const put=(h)=>{if(h)f.push(h)};
  const bb=[r.beds!=null&&`${r.beds} bd`,r.baths!=null&&`${r.baths} ba`,r.sqft&&`${Number(r.sqft).toLocaleString()} sq ft`,r.yearBuilt&&`built ${r.yearBuilt}`,r.acres&&`${r.acres} ac`].filter(Boolean).join(" / ");put(bb&&`<span>${esc(bb)}</span>`);
  if(b.estimatedValue!=null)put(`<span>Est. value <b>${usd(b.estimatedValue)}</b>${b.equityPercent!=null?` · equity ${b.equityPercent}%`:""}</span>`);
  const cv=r.countyValue??b.appraised;if(cv)put(`<span>County <b>${usd(cv)}</b> · FMV ${usd(r.fmv||b.fmv||DealAdvisor.fmv(cv))}</span>`);
  if(r.lender||r.loanBalance!=null)put(`<span>Loan ${esc(r.lender||"")} ${usd(num(r.loanBalance))}${pctRate(r.rate)!=null?` @ ${pctRate(r.rate)}%`:""}</span>`);
  if(b.ownerOccupied===false||r.homestead==="no")put(`<span>Absentee owner</span>`);else if(b.ownerOccupied===true||r.homestead==="yes")put(`<span>Owner lives there</span>`);
  if(r.phone)put(`<span>☎ ${esc(r.phone)}</span>`);if(r.email)put(`<span>✉ ${esc(r.email)}</span>`);if(r.litigator)put(`<span class="warn">TCPA litigator: mail only</span>`);
  if(r.flood&&r.flood.zone)put(`<span${r.flood.sfha?' class="warn"':""}>Flood zone ${esc(r.flood.zone)}</span>`);
  if(r.listingStatus)put(`<span>${esc(r.listingStatus)}${r.listPrice?` ${usd(r.listPrice)}`:""}</span>`);
  return f.length?`<div class="facts">${f.join("")}</div>`:"";
}
function detHtml(r){
  if(!openDet.has(r.id))return"";
  return `<div class="det" id="det-${esc(r.id)}"><div class="detbar">${readOnly?"":`<button type="button" data-relook="${esc(r.id)}" title="Spends 1 BatchData credit and saves the new answer beside the old one">Refresh from BatchData (1 credit)</button><button type="button" data-reskip="${esc(r.id)}" title="Spends 1 BatchData credit">New skip trace (1 credit)</button>`}</div><div class="detbody"><p class="note">Loading saved data…</p></div></div>`;
}

/* ---------- deal rules ---------- */
const BBN=["closing","cashToSeller","wrapPricePct","buyerDownPct","wrapRate","wrapYears","minSpread","assignFee","minEquityPct"];
function renderBB(){
  BBN.forEach(k=>{if(document.activeElement!==$("bb-"+k))$("bb-"+k).value=bb[k]});
  if(document.activeElement!==$("bb-counties"))$("bb-counties").value=(bb.counties||[]).join(", ");
  $("bb-kinds").innerHTML=Object.entries(SHORT).map(([k,l])=>`<button type="button" class="chip" data-bbk="${k}" aria-pressed="${bb.kinds.includes(k)}">${esc(l)}</button>`).join("");
  $("bb-kinds").querySelectorAll("[data-bbk]").forEach(b=>b.onclick=()=>{const k=b.dataset.bbk;bb.kinds=bb.kinds.includes(k)?bb.kinds.filter(x=>x!==k):[...bb.kinds,k];renderBB()});
  $("bbSaved").textContent=bbSaved?`Saved ${new Date(bbSaved).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}`:"Defaults (not saved yet)";
  $("bbSave").disabled=readOnly||!dbRef;
}
BBN.forEach(k=>$("bb-"+k).addEventListener("input",e=>{const v=parseFloat(e.target.value);if(isFinite(v)&&v>=0){bb[k]=v;render()}}));
$("bb-counties").addEventListener("input",e=>{bb.counties=[...new Set(e.target.value.split(",").map(x=>x.trim().replace(/\s+county$/i,"")).filter(Boolean))]});
$("bbBtn").onclick=()=>{const f=$("bbBox");f.hidden=!f.hidden;$("bbBtn").setAttribute("aria-expanded",String(!f.hidden));if(!f.hidden)f.scrollIntoView({behavior:"smooth",block:"start"})};
$("bbSave").onclick=async()=>{
  if(!dbRef)return;if(!bb.kinds.length){toast("Pick at least one lead kind.");return}if(!bb.counties.length){toast("List at least one county.");return}
  const clean={...bb};BBN.forEach(k=>clean[k]=Math.max(0,+clean[k]||0));clean.wrapYears=Math.max(5,Math.round(clean.wrapYears));
  try{await dbRef.doc("config/rules").set({...clean,updatedAt:new Date().toISOString()});toast("Deal rules saved")}catch{toast("Couldn't save. Try again.")}
};
$("bbReset").onclick=()=>{bb={...DEF_BB,kinds:[...DEF_BB.kinds],counties:[...DEF_BB.counties]};renderBB();render();toast("Defaults loaded. Tap Save deal rules to keep them.")};

/* ---------- scan ---------- */
$("findBtn").onclick=()=>{const f=$("finder");f.hidden=!f.hidden;$("findBtn").setAttribute("aria-expanded",String(!f.hidden));if(!f.hidden)f.scrollIntoView({behavior:"smooth",block:"start"})};
function when(s){return s?new Date(s).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):""}
function renderRun(){
  const box=$("runState"),btn=$("searchBtn");btn.disabled=readOnly;
  if(!run){box.textContent="No scans yet.";return}
  if(run.status==="queued"||run.status==="running"){
    const stale=Date.now()-new Date(run.startedAt||run.requestedAt||0).getTime()>75*60*1000;
    if(!stale){box.innerHTML=`<span class="pill warn">Scanning</span> ${esc(run.status==="running"?`Since ${when(run.startedAt)}. New leads appear below as they're added.`:`Requested ${when(run.requestedAt)}. Starting up.`)}`;btn.disabled=true;return}
    box.innerHTML=`<span class="pill warn">No response</span> ${esc(`The scan requested ${when(run.requestedAt||run.startedAt)} hasn't reported back. You can start another.`)}`;return;
  }
  if(run.status==="done"){box.innerHTML=`<span class="pill ok">${run.added??0} added</span> ${esc(`${when(run.finishedAt)}. ${run.message||""}`)}`;
    const nr=Array.isArray(run.notReadable)?run.notReadable.slice(0,40):[];
    if(nr.length)box.innerHTML+=`<details style="margin-top:6px"><summary>${nr.length} source${nr.length===1?"":"s"} the scan couldn't read: open them yourself</summary><ul style="margin:6px 0 0;padding-left:18px">${nr.map(s=>{const t=String(s);const m=t.match(/https:\/\/\S+/);const u=m?m[0].replace(/[).,]+$/,""):"";const name=u?t.replace(u,"").replace(/[:\s]+$/,""):t;return `<li>${u?`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(name||u)}</a>`:esc(name)}</li>`}).join("")}</ul></details>`;}
  else if(run.status==="failed")box.innerHTML=`<span class="pill bad">Didn't finish</span> ${esc(`${when(run.finishedAt)}. ${run.message||"The scan stopped."}`)}`;
}
async function runFail(message){try{await dbRef.doc("runs/latest").update({status:"failed",finishedAt:new Date().toISOString(),message})}catch{}toast(message);$("searchBtn").disabled=false}
$("searchBtn").onclick=async()=>{
  if(!dbRef){toast("Scanning needs the dashboard's database, which isn't available in this view.");return}
  $("searchBtn").disabled=true;const now=new Date().toISOString();
  try{await dbRef.doc("runs/latest").set({status:"queued",requestedAt:now,added:null,message:""})}catch{toast("Couldn't start the scan. Try again.");$("searchBtn").disabled=false;return}
  const m=await mcp();
  if(!m){await runFail("This view can't start scans. Open the dashboard in claude.ai, or ask Claude in chat to run the foreclosure scan.");return}
  try{await m.callTool("Claude Code Remote","fire_trigger",{trigger_id:SCAN_TASK,text:"Run requested from Possible Wraps."});toast("Scan started")}
  catch(e){const c=e&&e.code;
    const msg=c==="server_not_connected"||c==="selection_required"?"Starting a scan needs the Claude Code Remote connection. Allow it when the page asks, then try again."
      :c==="not_in_manifest"||c==="approval_required"||c==="not_granted"?"The scan needs your permission to start. Tap Scan now again and choose Allow."
      :c==="tool_error"?"The scan task couldn't start. It may be paused; check Scheduled tasks."
      :c==="server_unavailable"||c==="upstream_error"?"No response from the scan service. It may still start; watch this line before trying again."
      :"The scan couldn't start. Try again in a moment.";
    if(c==="server_unavailable"||c==="upstream_error"){toast(msg);return}
    await runFail(msg)}
};

/* ---------- Deal Advisor ---------- */
let advSel=null;
var advisor=window.DealAdvisor?DealAdvisor.mount({
  app:"wraps", appLabel:"Possible Wraps (North Texas pre-foreclosures and tax-sale / HOA redemption leads, exited by wrap-around mortgage or assignment)", track:"wraps", stages:STAGES, stageKey:"stage", nextKey:"date", notesKey:"notes",
  fields:[{key:"address",label:"Street address",type:"text"},{key:"city",label:"City",type:"text"},{key:"zip",label:"ZIP",type:"text"},{key:"county",label:"County",type:"text"},
    {key:"kind",label:"Kind",options:Object.keys(KINDS)},{key:"owner",label:"Owner",type:"text"},{key:"mailing",label:"Owner mailing address",type:"text"},{key:"homestead",label:"Homestead (yes/no)",options:["yes","no",""]},
    {key:"saleDate",label:"Sale date",type:"date"},{key:"deedRecorded",label:"Tax/HOA deed recorded",type:"date"},{key:"lender",label:"Lender / trustee / HOA",type:"text"},
    {key:"value",label:"Value / ARV ($)",type:"number"},{key:"repairs",label:"Repairs ($)",type:"number"},{key:"loanBalance",label:"Loan balance ($)",type:"number"},{key:"payment",label:"Loan payment ($/mo)",type:"number"},
    {key:"rate",label:"Loan rate (%)",type:"number"},{key:"arrears",label:"Mortgage arrears ($)",type:"number"},{key:"taxesOwed",label:"Back taxes ($)",type:"number"},{key:"hoaOwed",label:"HOA owed ($)",type:"number"},
    {key:"bid",label:"Tax/HOA sale price ($)",type:"number"},{key:"redeem",label:"Redemption payoff ($)",type:"number"},{key:"cashToSeller",label:"Cash to seller ($)",type:"number"},{key:"next",label:"Next step",type:"text"}],
  getDb:()=>dbRef, getMcp:async()=>claude.use("mcp").catch(()=>null), toast,
  ready:()=>!!col&&rows.length>0,
  current:()=>{const r=rows.find(x=>x.id===advSel);return r?{id:r.id,title:[r.address,r.city,"TX"].filter(Boolean).join(", ")}:null},
  getField:k=>{const r=rows.find(x=>x.id===advSel);return r?r[k]:null},
  select:id=>{advSel=id},
  context:id=>{const r=rows.find(x=>x.id===id);if(!r)return{};const s=size(r),c=clock(r);
    return{lead:r,dealRules:bb,clock:c,sizing:{verdict:VERDICT[s.verdict],tests:s.tests.map(t=>`${t.st.toUpperCase()}: ${t.label}${t.why?" ("+t.why+")":""}`),cashToTakeDeed:s.entry,redemption:s.red,cure:s.cure,equityAfterCosts:s.equity,wrap:s.wrap,assignment:s.assign},
      kinds:KINDS,howToUse:"Harvey takes the deed from owners facing foreclosure by curing the mortgage arrears and/or back taxes (subject to the existing loan), or buys a former owner's redemption right after a tax sale or HOA foreclosure and pays the redemption. Exit: assign the contract for a fee, or resell on a wrap-around mortgage (buyer's down payment to Harvey plus a monthly spread over the existing payment). Texas: no redemption after a mortgage foreclosure; tax sale 2 years homestead/ag (180 days otherwise, Tax Code 34.21); HOA 180 days (Property Code 209.011). Flag: Property Code 5.016 lien notice 7 days before the contract; Finance Code ch. 159 (a residential wrap needs a licensed/registered originator or an exemption); the loan's due-on-sale clause; title insurance; consent before any call or text. Recommend wrap vs assignment with the numbers above. No legal advice: say what to confirm with the title attorney."}},
  apply:async(id,patch)=>{
    if(readOnly||!col)throw new Error("You have view-only access here.");
    const r=rows.find(x=>x.id===id);if(!r)throw new Error("That lead is gone.");
    const note=patch.__note;delete patch.__note;
    const body={};for(const [k,v] of Object.entries(patch))body[k]=NUMF.has(k)?num(v):String(v);
    if(note)body.notes=(r.notes?String(r.notes).trimEnd()+"\n\n":"")+note;
    body.updated=new Date().toISOString();
    await col.doc(id).update(body);
  },
  hubIds:async id=>{try{const s=await dbRef.doc("hubmap/"+id).get();return s.exists?s.data():null}catch(_){return null}},
  findByHub:async hid=>{try{const s=await dbRef.collection("hubmap").get();const d=s.docs.find(x=>(x.data()||{}).hubId===hid);if(d&&rows.some(r=>r.id===d.id)){advSel=d.id;return d.id}return null}catch(_){return null}},
}):null;

/* ---------- start ---------- */
if(window.DealAdvisor&&DealAdvisor.bd)DealAdvisor.bd.css();
renderBB();render();
(async()=>{
  const db=window.claude?await window.claude.use("db"):null;
  if(!db){$("status").textContent="Sign in to claude.ai to view and update leads.";readOnly=true;$("addBtn").hidden=true;render();return}
  col=db.collection("leads");dbRef=db;
  db.doc("config/rules").onSnapshot(s=>{if(s.exists){const d=s.data();bb={...DEF_BB,...d,kinds:[...(d.kinds||DEF_BB.kinds)],counties:[...(d.counties||DEF_BB.counties)]};bbSaved=d.updatedAt||null}renderBB();render()},()=>{});
  db.doc("runs/latest").onSnapshot(s=>{run=s.exists?s.data():null;renderRun()},()=>{});
  let ready=false;
  const kindOf=d=>KINDS[d.kind]?d.kind:"pre";
  const hub=hubSyncStart({
    db, track:"wraps", app:"wraps", collection:"leads", label:"Possible Wraps", trackLabel:"Possible Wraps", deadStage:"Dead",
    ready:()=>ready, getRecords:()=>rows, onStatus:t=>{$("hubStatus").textContent=t},
    toHub:r=>{const s=size(r),c=clock(r);return{name:r.name||r.address||"Lead", address:r.address||"", zip:r.zip||"", county:r.county||"", city:r.city||"", state:"TX", prop_type:"", stage:STAGES.includes(r.stage)?r.stage:"Found", next_touch:r.date||"", asking:null,
      notes:[KINDS[r.kind]||"", c&&c.label, r.owner&&"Owner: "+r.owner, r.lender&&"Lender/trustee: "+r.lender, s.value!=null&&`Value $${Math.round(s.value).toLocaleString()}`, `Cash to take the deed ~$${Math.round(s.entry).toLocaleString()}`, `Best exit: ${VERDICT[s.verdict]}`, r.next&&"Next: "+r.next, r.url, r.notes].filter(Boolean).join("\n"),
      source:"Possible Wraps", value:s.value, data:{kind:r.kind||"", saleDate:r.saleDate||"", deedRecorded:r.deedRecorded||"", deadline:c&&c.date||"", homestead:r.homestead||"", owner:r.owner||"", loanBalance:num(r.loanBalance), payment:num(r.payment), arrears:num(r.arrears), taxesOwed:num(r.taxesOwed), hoaOwed:num(r.hoaOwed), bid:num(r.bid), redeem:num(r.redeem), verdict:VERDICT[s.verdict]}}},
    patchFromHub:(r,h)=>{
      const p={},fill=(k,v)=>{if(v!=null&&v!==""&&(r[k]==null||r[k]===""))p[k]=v};
      if(STAGES.includes(h.stage)&&h.stage!==(r.stage||"Found"))p.stage=h.stage;
      if(h.next_touch&&h.next_touch!==r.date)p.date=h.next_touch;
      fill("city",h.city);fill("address",h.address);fill("zip",hubZip5(h.zip));fill("county",h.county);
      if(h.value!=null&&r.value==null)p.value=Number(h.value);
      if(Object.keys(p).length)p.updated=new Date().toISOString();
      return p;
    },
    fromHub:h=>{let d={};try{d=JSON.parse(h.data||"{}")||{}}catch(_){}
      return{name:h.name||h.address||"Back office lead",address:h.address||"",zip:hubZip5(h.zip),county:h.county||"",city:h.city||"",state:"TX",kind:kindOf(d),
        owner:d.owner||"",homestead:d.homestead||"",saleDate:d.saleDate||"",deedRecorded:d.deedRecorded||"",value:h.value!=null?Number(h.value):null,
        loanBalance:d.loanBalance??null,payment:d.payment??null,arrears:d.arrears??null,taxesOwed:d.taxesOwed??null,hoaOwed:d.hoaOwed??null,bid:d.bid??null,redeem:d.redeem??null,
        stage:STAGES.includes(h.stage)?h.stage:"Found",date:h.next_touch||"",next:"",url:"",notes:h.notes||"",source:"Back office",foundAt:new Date().toISOString(),updated:new Date().toISOString()}},
  });
  $("hubBtn").onclick=()=>hub.sync();
  col.onSnapshot(s=>{rows=s.docs.map(d=>({id:d.id,...d.data()}));ready=true;hub.soon();$("status").textContent=`${rows.length} lead${rows.length===1?"":"s"} · soonest deadline first · filter by exit, stage, kind or county`;render()},
    ()=>{$("status").textContent="The dashboard lost its connection. Reload to reconnect."});
})();
</script>
