/* HLL bulk select */
// Select several records and delete them at once (Harvey, Dec 29, 2026: "Don't want to do it one by one.").
// Source: src/dashboards/bulk.js, injected by rebuild.py into the Sub-To Pipeline, Creative Finance Tracker, OTC Tax Parcel Finder
// and Possible Wraps (the Deal Desk has its own, with "ignore future calls"). Each delete is the dashboard's normal one-record
// delete, so its back office sync removes the master-list deal the same way a single Delete does.
// makeBulk({list, before, items, idOf, noun, nouns, del, canWrite}) -> {paint(shownIds, allIds)}; call paint at the end of each render.
function makeBulk(o){
  const picked = new Set(); let shown = [], all = [], busy = false;
  if(!document.getElementById("hll-bulk-css")){
    const st = document.createElement("style"); st.id = "hll-bulk-css";
    st.textContent = `.hll-bulk{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0;font-size:13.5px}
.hll-bulk button{font:inherit;font-size:13px;padding:5px 11px;border-radius:8px;border:1px solid rgba(127,127,127,.45);background:transparent;color:inherit;cursor:pointer}
.hll-bulk button.hb-danger{border-color:#c0392b;color:#c0392b}.hll-bulk button.hb-danger.hb-solid{background:#c0392b;color:#fff}
.hll-bulk button:disabled{opacity:.5;cursor:default}.hll-bulk .hb-ask{display:inline-flex;gap:8px;align-items:center;padding:4px 10px;border-radius:8px;background:rgba(192,57,43,.1)}
.hll-pick{display:inline-flex;align-items:center;margin-right:8px;cursor:pointer}.hll-pick input{width:17px;height:17px;margin:0;cursor:pointer}
td.hll-pickcell{width:30px;text-align:center}.hll-picked{outline:2px solid #c0392b;outline-offset:-2px}`;
    document.head.append(st);
  }
  const bar = document.createElement("div"); bar.className = "hll-bulk"; bar.hidden = true;
  bar.innerHTML = `<strong data-b="count"></strong><button type="button" data-b="page">Select page</button><button type="button" data-b="all"></button>
    <button type="button" data-b="none">Clear</button><button type="button" class="hb-danger" data-b="del">Delete selected</button>
    <span class="hb-ask" data-b="ask" hidden><span data-b="q"></span><button type="button" class="hb-danger hb-solid" data-b="yes">Delete</button><button type="button" data-b="no">Keep them</button></span>
    <span data-b="msg" aria-live="polite"></span>`;
  const B = k => bar.querySelector(`[data-b="${k}"]`);
  (o.before || o.list).before(bar);
  const plural = n => `${n} ${n === 1 ? o.noun : o.nouns}`;
  function sync(){
    for(const id of [...picked]) if(!all.includes(id)) picked.delete(id);
    const n = picked.size, can = o.canWrite();
    bar.hidden = !can || (!shown.length && !n);
    B("count").textContent = n ? `${n} selected` : "";
    B("page").hidden = !shown.length || shown.every(id => picked.has(id));
    B("all").hidden = all.length <= shown.length || all.every(id => picked.has(id)); B("all").textContent = `Select all ${all.length}`;
    B("none").hidden = B("del").hidden = !n; if(!n) B("ask").hidden = true;
    B("del").disabled = B("yes").disabled = busy;
    o.list.querySelectorAll(o.items).forEach(el => { const id = o.idOf(el), cb = el.querySelector(".hll-pick input"); if(cb){ cb.checked = picked.has(id); el.classList.toggle("hll-picked", cb.checked); } });
  }
  function paint(shownIds, allIds){
    shown = shownIds; all = allIds;
    if(o.canWrite()) o.list.querySelectorAll(o.items).forEach(el => {
      const id = o.idOf(el); if(!id || el.querySelector(".hll-pick")) return;
      const lab = document.createElement("label"); lab.className = "hll-pick"; lab.title = "Select";
      lab.innerHTML = `<input type="checkbox" aria-label="Select this ${o.noun}">`;
      lab.addEventListener("click", e => e.stopPropagation());
      lab.querySelector("input").addEventListener("change", e => { e.target.checked ? picked.add(id) : picked.delete(id); B("msg").textContent = ""; sync(); });
      if(el.tagName === "TR"){ const td = document.createElement("td"); td.className = "hll-pickcell"; td.append(lab); el.prepend(td); }
      else (el.querySelector(o.slot || ".name") || el).prepend(lab);
    });
    sync();
  }
  B("page").onclick = () => { shown.forEach(id => picked.add(id)); sync(); };
  B("all").onclick = () => { all.forEach(id => picked.add(id)); sync(); };
  B("none").onclick = () => { picked.clear(); sync(); };
  B("del").onclick = () => { B("q").textContent = `Delete ${plural(picked.size)} for good?`; B("ask").hidden = false; };
  B("no").onclick = () => { B("ask").hidden = true; };
  B("yes").onclick = async () => {
    const ids = [...picked]; if(!ids.length || busy) return;
    busy = true; B("ask").hidden = true; let done = 0, failed = 0;
    for(const id of ids){
      B("msg").textContent = `Deleting ${done + failed + 1} of ${ids.length}…`; sync();
      try{ await o.del(id); picked.delete(id); done++; }catch(_){ failed++; }
    }
    busy = false;
    B("msg").textContent = `Deleted ${plural(done)}.${failed ? ` ${failed} couldn't be deleted; try again.` : ""} The back office copies are removed on the next sync.`;
    sync();
  };
  return {paint, clear(){ picked.clear(); sync(); }};
}
/* /HLL bulk select */
