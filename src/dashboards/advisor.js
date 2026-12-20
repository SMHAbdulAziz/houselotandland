/* Deal Advisor: a chat with Claude about one deal, shared by the Deal Desk, Sub-To Pipeline and Creative Finance Tracker.
   Inlined into each dashboard (claude.ai artifacts). Runs on the viewer's Claude plan through the `sample` capability
   (images declared). Claude sees the deal, the dashboard's own numbers, the property's other tracks in the back office,
   the saved conversation and anything attached (photos, screenshots, PDFs, text/CSV/email files). It never changes
   anything by itself: proposed changes come back in a ```hll-actions block and wait for Harvey's click.
   The conversation is saved per record in the dashboard's db at advisor/<record id>.
   Deep link from the back office: <artifact url>#advise-<hub deal id with "_" as "-">  (e.g. #advise-d-2cmis2zb5nyi).
   Source of truth: houselotandland repo, src/dashboards/advisor.js. Keep the three dashboards' copies identical. */
window.DealAdvisor = (function(){
  "use strict";
  const DB_ID = "41cd2c24-fb52-41ae-95b9-748ee75b2d31", CF = "Cloudflare Developer Platform";
  const GMAIL = "Gmail", GDRIVE = "Google Drive", GDOCS = "Google Docs";
  const BUSINESS_GOOGLE = "houselotandland@gmail.com"; // House Lot & Land Gmail drafts belong in this account
  // Docs (Harvey, Dec 19, 2026, while the houselotandland Drive connection is down): made in harvey.searcy@gmail.com's Drive, in the folder
  // "HLLS Co LLC", which is shared with houselotandland@gmail.com. Docs in either account are accepted; the folder is found or made on first use.
  const DRIVE_GOOGLE = "harvey.searcy@gmail.com", DRIVE_OK = [DRIVE_GOOGLE, BUSINESS_GOOGLE], HLLS_FOLDER = "HLLS Co LLC";
  // Harvey's signature: "HLLS signature.jpg" in houselotandland@gmail.com's Drive, stored at 624x349 (300 dpi at print size); shown at 2.08 x 1.2 in (Dec 7, 2026). docHtml puts it right under "Respectfully,"
  // with no space above or below, then his name and title, as in that letter. Private: never put it on a public page.
  const SIGNATURE_IMG = {w:200, h:115, src:"__HLL_SIGNATURE__"};
  // Harvey's company contact block and signature: every letter and email uses these, never placeholders.
  const LETTERHEAD = ["House Lot & Land Sales Co. LLC", "400 N. Ervay St #130131", "Dallas, TX 75313", "214-702-1519 | houselotandland@gmail.com"];
  const SIGNATURE = ["Respectfully,", "Harvey Searcy, President", "House Lot & Land Sales Co. LLC", "Phone: 214-702-1519"];
  const MODEL = "claude-opus-5-5";
  const TRACKS = {
    wholesale: {label:"Wholesale (Deal Desk)", stages:["Lead","Analyzing","Offer sent","Under contract","Marketing","Assigned","Closed","Dead"]},
    subto: {label:"Sub-To (take over the existing loan)", stages:["New","Contacted","Appointment","Offer sent","Under contract","Closed","Dead"]},
    creative: {label:"Creative finance (seller financing, JV, terms)", stages:["New lead","Contacted","Terms requested","Underwriting","Offer out","Under contract","Closed","Dead"]},
    wraps: {label:"Possible Wraps (pre-foreclosure / tax-sale and HOA redemption, wrap or assign)", stages:["Found","Researching","Contacted","Offer out","Under contract","Assigned","Wrapped","Dead"]},
  };
  const MAX_TURNS = 24, MAX_STORED = 9000, MAX_FILE_TEXT = 16000;
  // Harvey's market value: FMV = county appraisal-district value ÷ 0.8. Shown beside BatchData's Est. value, never instead of it (same as fmvFromAppraised in js/hub-keys.js).
  const FMV_RATIO = 0.8;
  const fmv = v => { const n = Number(String(v ?? "").replace(/[$,\s]/g, "")); return n > 0 ? Math.round(n / FMV_RATIO) : null; };
  // Save a county appraised value (and its FMV) on the master-list property, so the back office and the other dashboards see it.
  async function saveAppraised(mcp, hubPid, value, source){
    const v = Number(String(value ?? "").replace(/[$,\s]/g, ""));
    if(!mcp || !hubPid || !(v > 0)) return false;
    await mcp.callTool(CF, "d1_database_query", {account_id:"b546a5d4a61b012d3cff5074f03760b0", database_id:DB_ID, params:[String(v), String(fmv(v)), String(source || "BatchData"), new Date().toISOString(), hubPid],
      sql:"UPDATE properties SET data = json_set(COALESCE(data, '{}'), '$.appraisedValue', CAST(? AS REAL), '$.fmv', CAST(? AS REAL), '$.appraisedSource', ?), updated_at = ? WHERE id = ?"});
    return true;
  }
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,10); };
  const weekOut = () => { const d = new Date(); d.setDate(d.getDate() + 7); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,10); };

  const RULES = (cfg) => `You are the Deal Advisor inside House Lot & Land Sales Co. LLC's ${cfg.appLabel}. You work for Harvey Searcy, the owner (Dallas-Fort Worth, Texas; buys nationwide). He is the principal and decides; you advise him like a sharp, frugal real estate investor and acquisitions manager who knows his business.

THE BUSINESS
- Tracks (exit strategies) in his system:
  • wholesale: put the property under contract below value and assign it to a cash buyer for a fee (Deal Desk; default fee about $15,000, minimum about $7,500; cash offers start near 70% of ARV minus repairs and fee). Offer options he uses: assignable cash offer, option to purchase, seller-finance terms. He prefers the option with the least cash out of his pocket. On land or 3+ acre deals he likes keeping some acreage free.
  • subto: buy "subject to" the existing mortgage: take over the seller's payments, keep the loan in place, then rent and hold, JV rent-hold, or assign. Needs a below-market or workable loan, PITI the rent can cover, equity or a motivated seller (pre-foreclosure, probate/inherited, tired landlord, expired listing). Due-on-sale risk is managed with reserves.
  • creative: seller financing / terms / JV / partnerships, mostly income property (RV parks, mobile home parks, storage, apartments) but any property where terms beat cash.
  • pass: not worth pursuing.
- Partnering: when another investor or wholesaler brings a deal, find out whether they own it or control it (assignable contract, price, closing date), and consider a JV or double close instead of paying retail.
- Rules he never breaks: closed for all new business from sunset Friday to sunset Saturday (Shabbat); never call or text anyone without recorded consent (texts only through his bridge); offers and agreements go out only by his click; never collect SSNs, tax IDs or bank/account numbers; no legal or tax advice (say when an attorney, title company or CPA should confirm); in Texas the wholesaler disclosure (Occupations Code §1101.0045) applies to assigned contracts; buyer entity: "House Lot & Land Sales Co. LLC, a Texas-based limited liability company". He is frugal: flag anything that costs money (data credits, inspections, travel) and suggest the cheapest way to learn the same thing.

HOW TO ANSWER
- Lead with the answer: recommended track and exit, in one or two sentences, then why, with the numbers worked out (show the arithmetic briefly). Then risks and red flags, then the questions to ask or documents to get next. Be direct and specific; no filler. Use short headings and bullets; tables only for comparisons.
- Values: "Est. value" is BatchData's automated estimate. Harvey also uses his own market value, FMV = county appraisal-district value ÷ 0.8 (shown as fmv / appraisedValue with the deal). Report FMV beside Est. value whenever the appraised value is known, never in place of it, and say which one each calculation uses (the dashboard's own math uses Est. value / ARV). If a screenshot or document shows the county appraised (market) value, propose it as the "appraised" update so FMV is computed.
- Compare data sources: public records/BatchData vs. what a seller, agent or investor claims vs. photos/documents. Point out every mismatch (beds, baths, square feet, owner name, liens, listing status, price) and what it might mean (unpermitted addition, outdated records, wrong owner, middleman).
- When images are attached, say briefly what you see that matters (condition, repairs, rooms, roof, foundation clues, the text in a screenshot), because later turns will not include the images again.
- Reference code: every deal has one (shown as REFERENCE CODE with the deal, like HL-SMEGG). Every email, letter or text you draft about this property must carry it exactly as given: in an email subject as "(Ref HL-XXXXX)" after the property address and again on its own line above the signature as "Reference: HL-XXXXX"; in a text as "Ref HL-XXXXX". Spanish: "(Ref HL-XXXXX)" and "Referencia: HL-XXXXX". Never make up or change a code.
- Company contact block (use it exactly at the top of every letter; never write placeholders like [Your street address], [Phone] or [Email]):
${LETTERHEAD.join("\n")}
- Sign every email and letter with these lines (the "Reference: HL-XXXXX" line goes just above them):
${SIGNATURE.join("\n")}
- Excitement (Harvey's standing rule, Dec 6, 2026, from advice at the Dallas REIA): every letter or email to a property owner, seller, broker or wholesaler opens by plainly expressing Harvey's excitement about the property and the chance to work together (for example "I'm genuinely excited to be writing to you about…" or "I'm excited about the possibility of working with you on…"). Make it sound natural and specific to the property, vary the wording from letter to letter, keep it to the first sentence or two (the offers come right after it, not inside it). When the owner has died, is in foreclosure or another hardship, lead with care for their situation first, then say he is glad (not excited) to help.
- Real offers in every letter (Harvey's standing rule, Dec 6, 2026: "These people need to see excitement and dollar signs"): every letter or email to a property owner or seller puts real, contingent offers with dollar amounts in front of them right after the opening, using what is already on file. Never write "before I put numbers in writing" or ask for information instead of making an offer.
  • Use this dashboard's own numbers, never invented ones: Deal Desk = deskAnalysis.offers (A assignable cash: price, close in the days shown, as-is, no repairs or cleaning, Texas title company, we pay our closing costs; B option to purchase: option consideration now, exclusive option days, price; C seller finance: price, down at closing, then the monthly payment at the rate and years shown, "you earn interest instead of paying it"); Sub-To Pipeline = analyzerResults/analyzerInputs (cash to seller, taking over the loan payments with the balance and monthly payment, arrears cured); Creative tracker = the listing's price and the terms the analysis supports (down, rate, years, monthly payment); any other dashboard = its analysis. If the numbers you think are right differ from the dashboard's, show Harvey both in your reply and use his dashboard's figures in the draft unless he says otherwise.
  • Offer the 2 or 3 options that fit this owner (for example monthly income first for an older owner with lots of equity or a failed listing, cash first for a distressed or inherited property, taking over payments for someone behind on the loan), each on its own bullet as "Option 1: <name>: $<amount>" with one line on how they get paid. Lead with the option that gives the seller the biggest number. Round to the nearest $500 the way the dashboard does.
  • Right after the options, one short plain paragraph of contingencies: the offers are based on public records and the information on hand, and depend on seeing the inside of the property, confirming [the facts that matter for this deal: units, rents, square footage, liens, title], clear title, and a signed purchase agreement; this letter is not a contract. Then: "These offers are good for 30 days from the date of this letter." (the same 30 days as his online offer pages).
  • When a key number is missing (no value/ARV, no loan balance for a sub-to), do not guess: say in your reply which number is missing and how to get it cheaply, and propose that update first; draft the letter with the options you can price.
  • Hardship or a death: care first, then the same real offers, worded gently.
  • Keep the wholesaler / assignment disclosure paragraph whenever an assignable option is offered.
  Use brackets only for something truly unknown about the other party (for example a recipient's name), and say what is missing.
- Never invent facts or comps. If you are estimating, say so. If information is missing, say what is missing and how to get it.
- Today is ${today()}.

PROPOSING CHANGES
If the deal record should change (corrected property facts, numbers, notes, stage, next follow-up date, or adding the property to another track), end your reply with ONE fenced block exactly like this, and only include what should change:
\`\`\`hll-actions
{"updates": {"<field>": <value>}, "note": "<one or two lines to add to the deal notes>", "stage": "<stage>", "nextTouch": "YYYY-MM-DD", "addTrack": "<track>", "email": {"to": ["name@example.com"], "subject": "...", "body": "..."}, "doc": {"title": "...", "body": "..."}, "why": "<one short sentence>"}
\`\`\`
- "updates" keys must come from this list (use numbers for numeric fields): ${cfg.fields.map(f => f.key + (f.type === "number" ? " (number)" : f.type === "date" ? " (YYYY-MM-DD)" : f.options ? " (one of: " + f.options.join(" | ") + ")" : "")).join(", ")}.
- "stage" must be one of: ${(cfg.stages || []).join(" | ")}.
- "addTrack" may be "wholesale", "subto", "creative" or "wraps" (not this dashboard's own track, "${cfg.track}"); it adds the property to that track in the back office so it appears on that dashboard too.
- "email" saves a draft in Harvey's Gmail (it is never sent; he sends it himself). "to" holds plain email addresses (leave it empty if unknown); "body" is plain text, no Markdown, with the reference line and signature. Use it whenever he asks you to draft, write or prepare an email; show the email in your reply too. For several emails use "emails": [ {...}, {...} ].
- Follow-up after a draft (Harvey's rule, Dec 6, 2026): whenever you propose a letter ("doc") or an email draft, the next touch is set automatically to one week after the draft date, so do not propose a different "nextTouch" with it and mention in your reply that the follow-up is set for ${weekOut()}.
- "doc" creates a Google Doc in his Google Drive, ready to print: "title" includes the property and "(Ref HL-XXXXX)"; optional "label" is the short document type for the page footer (for example "Offer Letter", "Follow-up Letter"; the footer reads "HLLS | <label> - (Ref HL-XXXXX) | page N of M" and is added for you, so never write a footer in the body); "body" is the full document as plain text: exactly one blank line between paragraphs (and between the letterhead, date, recipient address, Re: line, greeting, each body paragraph, reference line and closing), no blank lines inside the letterhead or an address block, a list placed right after the line that introduces it, "• " or "1. " for list items, **bold** allowed (bold the company name and the Re: line in letters). Write the closing exactly as "Respectfully," then, on the very next lines with no blank line, "Harvey Searcy, President", "House Lot & Land Sales Co. LLC", "Phone: 214-702-1519"; the layout puts Harvey's handwritten signature between "Respectfully," and his name. Use it for letters, offers summaries, checklists or anything he wants printed or kept as a document. Show the text in your reply too.
- To change a document you made earlier, send a new "doc" with the complete revised text and "(revised)" at the end of the title (his Google Docs connection is on another account, so docs are never edited in place); tell him the earlier version can be deleted. Do not use "docEdit".
- You CAN draft Gmail emails and create or edit Google Docs this way; never tell Harvey you can't.
- Harvey reviews each change and clicks Apply; nothing changes until he does. Do not mention the block in your prose beyond "I've proposed updates below." Leave the block out when nothing should change.`;

  /* ---------- tiny Markdown renderer (escaped first) ---------- */
  function inline(s){
    return s.replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }
  function md(src){
    const lines = esc(src).split("\n"), out = []; let list = null, table = null, para = [];
    const flushP = () => { if(para.length){ out.push("<p>" + inline(para.join("<br>")) + "</p>"); para = []; } };
    const flushL = () => { if(list){ out.push(`<${list.t}>` + list.items.map(i => "<li>" + inline(i) + "</li>").join("") + `</${list.t}>`); list = null; } };
    const flushT = () => { if(table){ const rows = table.filter(r => !/^\s*\|?\s*:?-{2,}/.test(r)).map(r => r.replace(/^\s*\||\|\s*$/g, "").split("|").map(c => inline(c.trim())));
      if(rows.length) out.push('<div class="da-tw"><table><thead><tr>' + rows[0].map(c => "<th>" + c + "</th>").join("") + "</tr></thead><tbody>" + rows.slice(1).map(r => "<tr>" + r.map(c => "<td>" + c + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>");
      table = null; } };
    for(const raw of lines){
      const l = raw.replace(/\s+$/, "");
      if(/^\s*\|.*\|\s*$/.test(l)){ flushP(); flushL(); (table = table || []).push(l); continue; } else flushT();
      let m;
      if(!l.trim()){ flushP(); flushL(); continue; }
      if((m = l.match(/^(#{1,4})\s+(.*)$/))){ flushP(); flushL(); out.push(`<h4>${inline(m[2])}</h4>`); continue; }
      if((m = l.match(/^\s*[-*•]\s+(.*)$/))){ flushP(); if(!list || list.t !== "ul"){ flushL(); list = {t:"ul", items:[]}; } list.items.push(m[1]); continue; }
      if((m = l.match(/^\s*\d+[.)]\s+(.*)$/))){ flushP(); if(!list || list.t !== "ol"){ flushL(); list = {t:"ol", items:[]}; } list.items.push(m[1]); continue; }
      if(/^\s*(-{3,}|\*{3,})\s*$/.test(l)){ flushP(); flushL(); out.push("<hr>"); continue; }
      if(list && /^\s{2,}\S/.test(l)){ list.items[list.items.length-1] += " " + l.trim(); continue; }
      flushL(); para.push(l);
    }
    flushP(); flushL(); flushT();
    return out.join("");
  }
  // Split a reply into prose and the actions block (also hides a half-written block while streaming).
  function splitReply(text){
    const i = text.indexOf("```hll-actions");
    if(i < 0) return {prose:text, actions:null};
    const prose = text.slice(0, i).trimEnd(), rest = text.slice(i + 14), j = rest.indexOf("```");
    if(j < 0) return {prose, actions:null, partial:true};
    let actions = null; try{ actions = JSON.parse(rest.slice(0, j).trim()); }catch(_){ actions = null; }
    const after = rest.slice(j + 3).trim();
    return {prose: after ? prose + "\n\n" + after : prose, actions};
  }

  /* ---------- files ---------- */
  let pdfjs = null;
  function loadPdfJs(){
    if(pdfjs) return pdfjs;
    pdfjs = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
      s.onload = () => { const lib = window.pdfjsLib; if(!lib) return rej(new Error("pdf")); lib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"; res(lib); };
      s.onerror = () => { pdfjs = null; rej(new Error("pdf")); };
      document.head.appendChild(s);
    });
    return pdfjs;
  }
  async function readPdf(file, wantPages){
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({data: new Uint8Array(file._buf ? file._buf.slice(0) : await file.arrayBuffer()), isEvalSupported:false}).promise;
    let text = "";
    for(let p = 1; p <= Math.min(doc.numPages, 40) && text.length < MAX_FILE_TEXT; p++){
      const pg = await doc.getPage(p); const tc = await pg.getTextContent();
      text += `\n[page ${p}]\n` + tc.items.map(i => i.str + (i.hasEOL ? "\n" : " ")).join("");
    }
    const images = [];
    for(let p = 1; p <= Math.min(doc.numPages, wantPages); p++){
      const pg = await doc.getPage(p); const vp = pg.getViewport({scale:1}); const scale = Math.min(2, 1400 / Math.max(vp.width, vp.height));
      const v2 = pg.getViewport({scale}); const c = document.createElement("canvas"); c.width = v2.width; c.height = v2.height;
      await pg.render({canvasContext:c.getContext("2d"), viewport:v2}).promise;
      const b = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85)); if(b) images.push(new File([b], `${file.name} p${p}.jpg`, {type:"image/jpeg"}));
    }
    return {text: text.trim(), pages: doc.numPages, images};
  }
  const TEXT_RE = /\.(txt|csv|tsv|md|json|eml|html?|xml|rtf|log)$/i;

  /* ---------- styles ---------- */
  const CSS = `
.da-root{--da-bg:#fff;--da-ink:#151b26;--da-muted:#5a6577;--da-line:#d6dce5;--da-acc:#2b4c7e;--da-acc-ink:#fff;--da-soft:#e8eef7;--da-me:#2b4c7e;--da-me-ink:#fff;--da-ok:#1e7a46;--da-warn:#9a5b00;
  font:14.5px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--da-ink)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .da-root{--da-bg:#171d27;--da-ink:#e5eaf2;--da-muted:#98a3b5;--da-line:#2a3342;--da-acc:#86a8dc;--da-acc-ink:#0e1420;--da-soft:#1e2a3d;--da-me:#2f4b75;--da-me-ink:#fff;--da-ok:#5cc58a;--da-warn:#e2a64a}}
:root[data-theme="dark"] .da-root{--da-bg:#171d27;--da-ink:#e5eaf2;--da-muted:#98a3b5;--da-line:#2a3342;--da-acc:#86a8dc;--da-acc-ink:#0e1420;--da-soft:#1e2a3d;--da-me:#2f4b75;--da-me-ink:#fff;--da-ok:#5cc58a;--da-warn:#e2a64a}
.da-fab{position:fixed;right:18px;bottom:18px;z-index:9000;border:0;border-radius:999px;padding:12px 18px;background:var(--da-acc);color:var(--da-acc-ink);font:600 14.5px/1 system-ui,sans-serif;box-shadow:0 8px 24px -8px rgba(0,0,0,.45);cursor:pointer}
.da-fab[hidden]{display:none}
.da-panel{position:fixed;top:0;right:0;bottom:0;width:min(480px,100vw);z-index:9001;background:var(--da-bg);border-left:1px solid var(--da-line);box-shadow:-12px 0 32px -16px rgba(0,0,0,.4);display:flex;flex-direction:column}
.da-panel[hidden]{display:none}
.da-root *,.da-root *::before,.da-root *::after{box-sizing:border-box}
.da-root button,.da-root textarea{font:inherit;letter-spacing:normal;text-transform:none;margin:0;box-shadow:none;width:auto;min-height:0;height:auto}
.da-head{flex:none;display:flex;align-items:flex-start;gap:10px;padding:14px 16px 10px;border-bottom:1px solid var(--da-line)}
.da-head .da-t{flex:1;min-width:0}.da-head b{display:block;font-size:16px}.da-head small{display:block;color:var(--da-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.da-root .da-btn{display:inline-block;line-height:1.3;border:1px solid var(--da-line);background:transparent;color:var(--da-ink);border-radius:9px;padding:6px 10px;font:inherit;font-size:13px;cursor:pointer}
.da-root .da-btn:hover{background:var(--da-soft)}.da-root .da-btn.pri{background:var(--da-acc);color:var(--da-acc-ink);border-color:var(--da-acc)}.da-btn:disabled{opacity:.55;cursor:default}
.da-x{border:0;background:transparent;color:var(--da-muted);font-size:22px;line-height:1;cursor:pointer;padding:2px 4px}
.da-log{flex:1 1 auto;min-height:0;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.da-msg{max-width:100%;overflow-wrap:anywhere}.da-msg.me{align-self:flex-end;max-width:88%;background:var(--da-me);color:var(--da-me-ink);border-radius:14px 14px 4px 14px;padding:8px 12px;white-space:pre-wrap}
.da-msg.ai{border-left:3px solid var(--da-acc);padding:2px 0 2px 12px}.da-msg.ai p{margin:.35em 0}.da-msg.ai h4{margin:.8em 0 .3em;font-size:14.5px}.da-msg.ai ul,.da-msg.ai ol{margin:.3em 0;padding-left:1.3em}.da-msg.ai code{background:var(--da-soft);border-radius:4px;padding:0 4px}
.da-msg.sys{align-self:center;color:var(--da-muted);font-size:12.5px;text-align:center}
.da-files{font-size:12px;opacity:.85;margin-top:4px}
.da-tw{overflow:auto;max-width:100%}.da-root .da-msg table{width:auto;min-width:0;max-width:none;table-layout:auto;border-collapse:collapse;font-size:13px;margin:.4em 0;background:none}.da-root .da-msg th,.da-root .da-msg td{border:1px solid var(--da-line);padding:4px 7px;text-align:left;vertical-align:top;white-space:normal;font:inherit;font-size:13px;letter-spacing:normal;text-transform:none;color:var(--da-ink);background:none;position:static}.da-root .da-msg th{font-weight:600}
.da-think{color:var(--da-muted);font-style:italic}
.da-act{border:1px solid var(--da-line);border-radius:12px;padding:10px 12px;background:var(--da-soft)}
.da-act h5{margin:0 0 6px;font-size:13.5px}.da-act label{display:flex;font-weight:400;color:var(--da-ink);gap:8px;align-items:flex-start;font-size:13.5px;margin:4px 0}.da-act input{margin-top:3px;width:auto;flex:none}
.da-act .da-why{color:var(--da-muted);font-size:12.5px;margin:0 0 6px}.da-act .da-row{display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap}.da-act .da-done{color:var(--da-ok);font-size:13px}
.da-chips{flex:none;display:flex;flex-wrap:wrap;gap:6px;padding:0 16px 8px}.da-chip{border:1px solid var(--da-line);border-radius:999px;padding:4px 10px;background:transparent;color:var(--da-ink);font-size:12.5px;cursor:pointer}.da-chip:hover{background:var(--da-soft)}
.da-comp{flex:none;margin:0;display:block;border-top:1px solid var(--da-line);padding:10px 16px 14px}
.da-att{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}.da-att span{display:inline-flex;gap:6px;align-items:center;font-size:12px;border:1px solid var(--da-line);border-radius:8px;padding:3px 6px}.da-att button{border:0;background:none;color:var(--da-muted);cursor:pointer;padding:0}
.da-root .da-comp textarea{display:block;width:100%;min-height:64px;height:64px;max-height:200px;resize:vertical;border:1px solid var(--da-line);border-radius:10px;padding:8px 10px;background:transparent;color:var(--da-ink);font:inherit}
.da-comp .da-bar{display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap}.da-comp .da-bar .da-sp{flex:1}.da-comp .da-note{font-size:12px;color:var(--da-muted)}
.da-drop{outline:2px dashed var(--da-acc);outline-offset:-8px}
.da-err{color:var(--da-warn);font-size:13px}
@media (max-width:560px){.da-fab{right:12px;bottom:12px;padding:11px 15px}}`;

  function mount(cfg){
    if(!document.getElementById("da-style")){ const st = document.createElement("style"); st.id = "da-style"; st.textContent = CSS; document.head.appendChild(st); }
    const root = document.createElement("div"); root.className = "da-root";
    root.innerHTML = `<button class="da-fab" type="button">✦ Deal Advisor</button>
      <aside class="da-panel" hidden aria-label="Deal Advisor">
        <div class="da-head"><div class="da-t"><b>Deal Advisor</b><small class="da-sub">Pick a deal to start</small></div>
          <button class="da-btn da-new" type="button" title="Start a new conversation on this deal">New chat</button><button class="da-x" type="button" aria-label="Close">×</button></div>
        <div class="da-log" aria-live="polite"></div>
        <div class="da-chips"></div>
        <form class="da-comp"><div class="da-att"></div>
          <textarea placeholder="Ask about this deal, paste an email or numbers, or drop photos, screenshots and PDFs…"></textarea>
          <div class="da-bar"><button class="da-btn da-file" type="button">📎 Attach</button><input type="file" multiple hidden accept="image/*,.pdf,.txt,.csv,.tsv,.md,.json,.eml,.html,.htm,.xml">
            <span class="da-sp da-note"></span><button class="da-btn da-stop" type="button" hidden>Stop</button><button class="da-btn pri da-send" type="submit">Send</button></div></form>
      </aside>`;
    document.body.appendChild(root);
    const q = s => root.querySelector(s);
    const fab = q(".da-fab"), panel = q(".da-panel"), log = q(".da-log"), sub = q(".da-sub"), chips = q(".da-chips"), form = q(".da-comp"), ta = q("textarea"),
      fileIn = q("input[type=file]"), attBox = q(".da-att"), note = q(".da-comp .da-note"), sendBtn = q(".da-send"), stopBtn = q(".da-stop");
    const S = {recId:null, turns:[], files:[], busy:false, ctl:null, sample:null, limits:null, loadedFor:null, mcp:null};

    const CHIPS = [
      ["Best track & exit", "What's the best track and exit strategy for this deal, and what would you offer? Work the numbers."],
      ["Check the data", "Compare everything we know about this property (public records, what the seller/agent/investor said, the listing) and flag every mismatch and what it means."],
      ["What to ask next", "What questions should I ask, and what documents should I get, before making an offer?"],
      ["Draft a reply", "Draft my reply to the latest message from the seller or the person who sent this deal. Keep it short, in my voice, with the reference code."],
    ];
    chips.innerHTML = CHIPS.map(([l], i) => `<button type="button" class="da-chip" data-i="${i}">${esc(l)}</button>`).join("");

    async function getSample(){
      if(S.sample) return S.sample;
      try{ S.sample = await window.claude.use("sample"); }catch(_){ S.sample = null; }
      if(S.sample && !S.limits){ try{ S.limits = await S.sample.limits(); }catch(_){ S.limits = null; } }
      return S.sample;
    }
    async function getMcp(){ if(S.mcp) return S.mcp; try{ S.mcp = cfg.getMcp ? await cfg.getMcp() : await window.claude.use("mcp"); }catch(_){ S.mcp = null; } return S.mcp; }
    // Move BatchData answers a scheduled search left in this dashboard's db into the shared store (bd_raw). Quiet; retries while the page loads.
    (function flushSoon(tries){ setTimeout(async () => { const d = cfg.getDb && cfg.getDb(); if(!d){ if(tries > 0) flushSoon(tries - 1); return; }
      try{ const m = await getMcp(); if(m) await flushLocal(d, m); }catch(_){ } }, 9000); })(6);
    const rowsOf = r => { let p = r && r.payload; if(typeof p === "string"){ try{ p = JSON.parse(p); }catch(_){ return []; } }
      const a = Array.isArray(p) ? p : (p && (p.result || p.results)) || []; if(Array.isArray(a) && a[0] && Array.isArray(a[0].results)) return a[0].results;
      return Array.isArray(a) ? a.filter(x => x && typeof x === "object" && !("success" in x && "meta" in x)) : []; };
    async function d1(sql, params){ const m = await getMcp(); if(!m) throw new Error("The back office connection isn't available in this view.");
      return rowsOf(await m.callTool(CF, "d1_database_query", {account_id:"b546a5d4a61b012d3cff5074f03760b0", database_id:DB_ID, sql, params:(params || []).map(v => v == null ? "" : String(v))})); }
    const db = () => cfg.getDb && cfg.getDb();

    /* ----- conversation storage ----- */
    async function loadThread(id){
      S.turns = []; const d = db(); if(!d) return;
      try{ const s = await d.doc("advisor/" + id).get(); if(s.exists){ const v = s.data(); S.turns = Array.isArray(v.turns) ? JSON.parse(JSON.stringify(v.turns)) : []; /* the store hands back frozen data: copy it so the chat can be added to and marked */ } }catch(_){}
    }
    let saving = Promise.resolve();
    function saveThread(){
      const d = db(), id = S.recId; if(!d || !id) return;
      const turns = S.turns.slice(-MAX_TURNS * 2).map(t => ({...t, content: String(t.content || "").slice(0, MAX_STORED)}));
      saving = saving.then(() => d.doc("advisor/" + id).set({turns, updatedAt:new Date().toISOString(), app:cfg.app})).catch(() => {});
    }

    /* ----- rendering ----- */
    function actionCard(t, idx){
      const a = t.actions; if(!a || typeof a !== "object") return "";
      const rec = cfg.current(), items = [];
      const fields = Object.fromEntries(cfg.fields.map(f => [f.key, f]));
      const curVal = k => { const v = cfg.getField ? cfg.getField(k) : rec && rec.data && rec.data[k]; return v == null || v === "" ? "—" : String(v); };
      if(a.updates && typeof a.updates === "object") for(const [k0, v] of Object.entries(a.updates)){
        const k = fields[k0] ? k0 : fields["inputs." + k0] ? "inputs." + k0 : null; // accept analyzer inputs named without the prefix
        if(k && v != null && String(v) !== "") items.push({kind:"u", k, v, label:`${fields[k].label}: ${curVal(k)} → ${v}`}); }
      if(a.stage && (cfg.stages || []).includes(a.stage)) items.push({kind:"stage", v:a.stage, label:`Stage → ${a.stage}`});
      if(a.nextTouch && /^\d{4}-\d{2}-\d{2}$/.test(a.nextTouch) && cfg.nextKey) items.push({kind:"next", v:a.nextTouch, label:`Next follow-up → ${a.nextTouch}`});
      if(a.note && cfg.notesKey) items.push({kind:"note", v:String(a.note).slice(0, 1500), label:`Add to notes: “${String(a.note).slice(0, 300)}${String(a.note).length > 300 ? "…" : ""}”`});
      if(a.addTrack && TRACKS[a.addTrack] && a.addTrack !== cfg.track) items.push({kind:"track", v:a.addTrack, label:`Add this property to the ${TRACKS[a.addTrack].label.split(" (")[0]} track (back office and that dashboard)`});
      const emails = (Array.isArray(a.emails) ? a.emails : a.email ? [a.email] : []).filter(m => m && typeof m === "object" && (m.subject || m.body));
      emails.forEach(m => { const to = [].concat(m.to || []).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(x)));
        items.push({kind:"email", v:{to, subject:String(m.subject || ""), body:String(m.body || "")}, label:`Save a Gmail draft${to.length ? " to " + to.join(", ") : ""}: “${String(m.subject || "(no subject)").slice(0, 140)}” (not sent)`}); });
      const docs = (Array.isArray(a.docs) ? a.docs : a.doc ? [a.doc] : []).filter(d => d && typeof d === "object" && d.body);
      docs.forEach(d => items.push({kind:"doc", v:{title:String(d.title || (rec ? rec.title : "Document")).slice(0, 200), body:String(d.body)}, label:`Create a Google Doc: “${String(d.title || "Document").slice(0, 140)}”`}));
      const de = a.docEdit && typeof a.docEdit === "object" ? a.docEdit : null;
      if(de && /^[A-Za-z0-9_-]{20,}$/.test(String(de.docId || "")) && ((Array.isArray(de.replace) && de.replace.length) || de.append)){
        const reps = (Array.isArray(de.replace) ? de.replace : []).filter(r => r && r.find);
        items.push({kind:"docEdit", v:{docId:String(de.docId), replace:reps.map(r => ({find:String(r.find), with:String(r.with ?? "")})), append:de.append ? String(de.append) : ""},
          label:`Edit the Google Doc: ${reps.length ? reps.length + " change" + (reps.length > 1 ? "s" : "") : ""}${reps.length && de.append ? " and " : ""}${de.append ? "add text at the end" : ""}`}); }
      // Harvey's rule (Dec 6, 2026): drafting a letter or email sets the next touch one week after the draft date.
      if(items.some(it => it.kind === "doc" || it.kind === "email") && cfg.nextKey){
        for(let i = items.length - 1; i >= 0; i--) if(items[i].kind === "next") items.splice(i, 1);
        items.push({kind:"nextDraft", v:"", label:`Next follow-up → ${weekOut()} (one week after the draft; set once the draft is made)`});
      }
      if(!items.length) return "";
      t._items = items;
      const links = (t.links || []).filter(l => /^https:\/\//.test(l.url)).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join(" · ");
      if(t.applied) return `<div class="da-act"><h5>Proposed changes</h5><p class="da-done">✓ ${esc(t.applied)}</p>${links ? `<p class="da-done">${links}</p>` : ""}</div>`;
      return `<div class="da-act" data-idx="${idx}"><h5>Proposed changes</h5>${a.why ? `<p class="da-why">${esc(a.why)}</p>` : ""}
        ${items.map((it, j) => `<label><input type="checkbox" data-j="${j}" checked> <span>${esc(it.label)}</span></label>`).join("")}
        <div class="da-row"><button type="button" class="da-btn pri da-apply">Apply selected</button><button type="button" class="da-btn da-skip">Dismiss</button><span class="da-err"></span></div></div>`;
    }
    function render(streamText){
      const rec = cfg.current();
      sub.textContent = rec ? rec.title : "Pick a deal on this dashboard to start";
      const parts = [];
      if(!S.turns.length && !streamText) parts.push(`<div class="da-msg sys">${rec ? "Ask anything about this deal. I can see its details and numbers; attach photos, screenshots, PDFs or paste emails for me to weigh in. I'll propose changes for you to approve." : "Open a deal, then ask me about it."}</div>`);
      S.turns.forEach((t, i) => {
        if(t.hidden) return;
        if(t.role === "user") parts.push(`<div class="da-msg me">${esc(t.display || t.content)}${t.files && t.files.length ? `<div class="da-files">📎 ${esc(t.files.join(", "))}</div>` : ""}</div>`);
        else if(t.role === "assistant"){ let card = ""; try{ card = actionCard(t, i); }catch(_){} parts.push(`<div class="da-msg ai">${md(splitReply(t.content).prose)}</div>${card}`); }
        else if(t.role === "note") parts.push(`<div class="da-msg sys">${esc(t.content)}</div>`);
      });
      if(streamText != null) parts.push(`<div class="da-msg ai">${streamText ? md(splitReply(streamText).prose) : `<span class="da-think">Thinking…</span>`}</div>`);
      log.innerHTML = parts.join("");
      log.scrollTop = log.scrollHeight;
      const can = !!rec && !S.busy;
      sendBtn.disabled = !can; ta.disabled = !rec; q(".da-file").disabled = !can; q(".da-new").disabled = !rec || S.busy || !S.turns.length;
      chips.hidden = !rec || S.busy;
      sendBtn.hidden = S.busy; stopBtn.hidden = !S.busy;
    }
    function renderFiles(){
      attBox.innerHTML = S.files.map((f, i) => `<span>${/^image\//.test(f.type) ? "🖼" : /pdf$/i.test(f.name) ? "📄" : "📝"} ${esc(f.name)} <button type="button" data-rm="${i}" aria-label="Remove">×</button></span>`).join("");
      const im = S.limits && S.limits.images;
      note.textContent = S.files.length ? `${S.files.length} file${S.files.length > 1 ? "s" : ""} attached` : im ? "Photos, screenshots, PDFs, text and CSV files" : "PDFs, text and CSV files";
    }
    function addFiles(list){
      const im = S.limits && S.limits.images;
      for(const f of Array.from(list || [])){
        const isImg = /^image\//.test(f.type), isPdf = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name), isText = /^text\//.test(f.type) || /json|xml|message\/rfc822/.test(f.type) || TEXT_RE.test(f.name);
        if(isImg && !im){ toast("Photos can't be sent from this view. Open the dashboard in claude.ai."); continue; }
        if(isImg && im && im.mediaTypes && !im.mediaTypes.includes(f.type)){ toast(`${f.name}: use JPG, PNG, WebP or GIF.`); continue; }
        if(!isImg && !isPdf && !isText){ toast(`${f.name}: I can read photos, PDFs, and text, CSV or email files. Save spreadsheets as CSV.`); continue; }
        if(f.size > 25 * 1024 * 1024){ toast(`${f.name} is too large (25 MB max).`); continue; }
        if(S.files.length >= 12){ toast("Up to 12 files at a time."); break; }
        S.files.push(f); f._reading = readNow(f);
      }
      renderFiles();
    }
    // Read the file's bytes as soon as it's attached (10-second limit). A file the computer can't hand over (for example
    // one stored in iCloud or Google Drive that isn't downloaded) is dropped with a message, instead of freezing Send later.
    const limit = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
    async function readNow(f){
      try{ f._buf = await limit(f.arrayBuffer(), 10000); }
      catch(_){ const i = S.files.indexOf(f); if(i >= 0) S.files.splice(i, 1); renderFiles();
        note.textContent = `Couldn't open ${f.name}. If it's in iCloud or Google Drive, download it to your computer first, or paste its text instead.`; }
    }
    const toast = msg => { if(cfg.toast) cfg.toast(msg); else note.textContent = msg; };

    /* ----- open / select ----- */
    async function open(id){
      panel.hidden = false; fab.hidden = true;
      if(id && cfg.select && (!cfg.current() || cfg.current().id !== id)) cfg.select(id);
      await sync();
      getSample().then(renderFiles);
      setTimeout(() => ta.focus({preventScroll:true}), 50);
    }
    async function sync(){
      const rec = cfg.current(), id = rec ? rec.id : null;
      if(id !== S.recId){
        if(S.busy && S.ctl) S.ctl.abort();
        S.recId = id; S.turns = []; S.files = []; renderFiles(); render();
        if(id){ await loadThread(id); if(S.recId === id) render(); }
      } else render();
    }
    function close(){ panel.hidden = true; fab.hidden = false; }
    fab.onclick = () => open();
    q(".da-x").onclick = close;
    q(".da-new").onclick = () => { if(S.busy) return; S.turns = []; saveThread(); render(); };
    q(".da-file").onclick = () => fileIn.click();
    fileIn.onchange = () => { addFiles(fileIn.files); fileIn.value = ""; };
    attBox.onclick = e => { const b = e.target.closest("[data-rm]"); if(b){ S.files.splice(+b.dataset.rm, 1); renderFiles(); } };
    ta.addEventListener("paste", e => { const fs = Array.from(e.clipboardData && e.clipboardData.files || []); if(fs.length){ e.preventDefault(); addFiles(fs); } });
    ta.addEventListener("keydown", e => { if(e.key === "Enter" && (e.metaKey || e.ctrlKey)){ e.preventDefault(); form.requestSubmit(); } });
    panel.addEventListener("dragover", e => { if(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")){ e.preventDefault(); panel.classList.add("da-drop"); } });
    panel.addEventListener("dragleave", e => { if(e.target === panel) panel.classList.remove("da-drop"); });
    panel.addEventListener("drop", e => { e.preventDefault(); panel.classList.remove("da-drop"); addFiles(e.dataTransfer.files); });
    chips.onclick = e => { const b = e.target.closest("[data-i]"); if(!b) return; ta.value = CHIPS[+b.dataset.i][1]; form.requestSubmit(); };
    stopBtn.onclick = () => { if(S.ctl) S.ctl.abort(); };

    /* ----- reference code: the dashboard's own (Deal Desk), else one already on the property in the back office, else a stable
       code made from the property id (same algorithm as the Deal Desk's makeRef), saved to the hub deal so every draft reuses it ----- */
    const RA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const makeRef = id => { let h = 2166136261; for(const ch of String(id)){ h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } h >>>= 0; let r = ""; for(let i = 0; i < 5; i++){ r += RA[h % RA.length]; h = Math.floor(h / RA.length); } return "HL-" + r; };
    const REF_OK = /^HL-[A-HJ-NP-Z2-9]{5}$/i, refCache = {};
    async function refFor(rec, ids){
      if(refCache[rec.id]) return refCache[rec.id];
      let ref = cfg.ownRef ? cfg.ownRef(rec.id) : null;
      try{
        if(ids && ids.hubPid){
          if(!ref){ const rows = await d1(`SELECT ref FROM deals WHERE property_id = ? AND ref LIKE 'HL-%' ORDER BY CASE track WHEN 'wholesale' THEN 0 ELSE 1 END, created_at LIMIT 1`, [ids.hubPid]);
            ref = rows[0] && REF_OK.test(rows[0].ref) ? rows[0].ref.toUpperCase() : makeRef(ids.hubPid); }
          if(ids.hubId) await d1(`UPDATE deals SET ref = ? WHERE id = ? AND (ref IS NULL OR ref = '')`, [ref, ids.hubId]);
        }
      }catch(_){}
      ref = ref || makeRef(rec.id);
      return (refCache[rec.id] = ref);
    }

    /* ----- context for Claude ----- */
    async function contextText(rec){
      let ctx = "";
      try{ ctx = JSON.stringify(cfg.context(rec.id), (k, v) => typeof v === "string" && v.length > 4000 ? v.slice(0, 4000) + "…" : v, 1); }catch(_){ ctx = "{}"; }
      if(ctx.length > 30000) ctx = ctx.slice(0, 30000) + "…";
      let hub = "", ids = null;
      try{ ids = cfg.hubIds ? await cfg.hubIds(rec.id) : null; }catch(_){}
      const ref = await refFor(rec, ids);
      try{
        if(ids && ids.hubPid){
          const rows = await d1(`SELECT d.track, d.stage, d.next_touch, d.asking, d.updated_at, c.name AS contact, c.consent, c.opt_out
            FROM deals d LEFT JOIN contacts c ON c.id = d.contact_id WHERE d.property_id = ?`, [ids.hubPid]);
          const acts = await d1(`SELECT at, kind, summary FROM activities WHERE property_id = ? ORDER BY at DESC LIMIT 12`, [ids.hubPid]);
          hub = `\n\nBACK OFFICE (master list) for this property:\nTracks: ${rows.map(r => `${r.track} (${r.stage}${r.next_touch ? ", next touch " + r.next_touch : ""}${r.contact ? ", contact " + r.contact + (r.opt_out == 1 ? " OPTED OUT" : r.consent == 1 ? " (text consent on file)" : " (no text consent)") : ""})`).join("; ") || "none"}\nRecent activity:\n${acts.map(a => `- ${String(a.at).slice(0,10)} ${a.kind}: ${a.summary}`).join("\n") || "- none"}`;
        } else hub = "\n\nBACK OFFICE: this record isn't linked to the master list yet (it links on the next back office sync).";
      }catch(_){ hub = ""; }
      return `REFERENCE CODE for this property: ${ref}\n\nCURRENT DEAL on the ${cfg.appLabel} (record id ${rec.id}):\n${ctx}${hub}`;
    }

    /* ----- send ----- */
    form.onsubmit = async e => {
      e.preventDefault();
      // Send never fails silently: every early exit says why.
      const rec = cfg.current();
      if(!rec){ toast("Pick a deal on this dashboard first, then ask about it."); return; }
      if(S.busy){ note.textContent = "Still working on the last answer. Press Stop to cancel it."; return; }
      const text = ta.value.trim(); if(!text && !S.files.length){ ta.focus(); note.textContent = "Type a question or attach a file."; return; }
      note.textContent = "Connecting to Claude…"; sendBtn.disabled = true;
      let sample = null;
      try{ sample = await getSample(); }finally{ sendBtn.disabled = false; note.textContent = ""; }
      if(!sample){ S.sample = null; toast("Claude isn't available to this dashboard right now. Reload the page, and allow Claude if claude.ai asks."); return; }
      S.busy = true;
      const ctl = S.ctl = new AbortController();
      let shown = "", timedOut = false;
      // If Claude never starts answering, stop waiting after 2 minutes instead of leaving Send stuck.
      const watchdog = setTimeout(() => { if(!shown){ timedOut = true; ctl.abort(); } }, 120000);
      // Stop and the 2-minute timeout always end the wait, even if the request ignores the abort.
      const ended = new Promise((_, rej) => ctl.signal.addEventListener("abort", () => rej(Object.assign(new Error("cancelled"), {code:"cancelled", text: shown || ""})), {once:true}));
      ended.catch(() => {});
      const within = (p, ms) => Promise.race([p, ended, limit(new Promise(() => {}), ms)]);
      try{
      const files = S.files.slice(); S.files = []; renderFiles();
      // Show the question and "Thinking…" right away; attachments are read after.
      const userTurn = {role:"user", content:"", display:text || "(attached files)", files:files.map(f => f.name), at:new Date().toISOString()};
      S.turns.push(userTurn); ta.value = ""; render("");
      const imLim = S.limits && S.limits.images, maxImg = imLim ? imLim.maxCount || 0 : 0;
      const images = [], fileNotes = [], names = [];
      try{
        for(const f of files){
          names.push(f.name);
          if(/^image\//.test(f.type)){ if(images.length < maxImg){ images.push(f); fileNotes.push(`[Image attached: ${f.name}]`); } else fileNotes.push(`[Image ${f.name} not sent: too many images in one message]`); continue; }
          try{ await within(f._reading || Promise.resolve(), 15000); }catch(err){ if(ctl.signal.aborted) throw err; }
          if(!f._buf){ fileNotes.push(`[${f.name} could not be opened]`); continue; }
          if(/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)){
            note.textContent = `Reading ${f.name}…`;
            try{ const r = await within(readPdf(f, Math.max(0, Math.min(3, maxImg - images.length))), 45000);
              images.push(...r.images);
              fileNotes.push(`--- PDF: ${f.name} (${r.pages} page${r.pages > 1 ? "s" : ""}${r.images.length ? `, first ${r.images.length} attached as images` : ""}) ---\n${r.text.slice(0, MAX_FILE_TEXT) || "(no text layer: likely a scan; see the page images)"}`); }
            catch(err){ if(ctl.signal.aborted) throw err; fileNotes.push(`[PDF ${f.name} could not be read here; ask Harvey to paste its text if it matters]`); }
            continue;
          }
          fileNotes.push(`--- File: ${f.name} ---\n${new TextDecoder().decode(f._buf).slice(0, MAX_FILE_TEXT)}`);
        }
      }catch(err){ if(ctl.signal.aborted) throw err; }
      note.textContent = "";
      userTurn.content = [text || "(See the attached files.)", ...fileNotes].join("\n\n");
      const myRec = rec.id;
      let ctx = ""; try{ ctx = await within(contextText(rec), 30000); }catch(err){ if(ctl.signal.aborted) throw err; }
      const hist = S.turns.filter(t => t.role === "user" || t.role === "assistant").slice(-MAX_TURNS).map(t => ({role:t.role, content:String(t.content || "").slice(0, 20000) || "(empty)"}));
      while(hist.length && hist[0].role !== "user") hist.shift();
      const input = [{role:"user", content: RULES(cfg) + "\n\n" + ctx}, ...hist];
      try{
        const opts = {signal:ctl.signal, cache:false, modelTier:"complex", model:MODEL, onText: ({text:t}) => { shown = t; if(S.recId === myRec) render(t); }};
        if(images.length) opts.images = images;
        const r = await Promise.race([sample(input, opts), ended]);
        if(S.recId !== myRec) return;
        const sp = splitReply(r.text);
        S.turns.push({role:"assistant", content:r.text, actions:sp.actions || null, at:new Date().toISOString(), truncated:!!r.truncated});
        if(r.truncated) S.turns.push({role:"note", content:"That answer was cut short. Ask me to continue."});
      }catch(err){
        const c = err && err.code;
        if(S.recId === myRec){
          if(err && err.text) S.turns.push({role:"assistant", content:err.text + "\n\n*(interrupted)*", at:new Date().toISOString()});
          const msg = timedOut ? "No answer from Claude after 2 minutes. Try again; if it keeps happening, reload the page." : c === "cancelled" ? "Stopped." : c === "not_granted" || c === "sampling_disabled" ? "Claude isn't allowed for this dashboard. Allow it when claude.ai asks, then try again."
            : c === "rate_limited" ? "You've hit a Claude usage limit for now. Try again in a little while." : c === "prompt_too_large" ? "That's too much text at once. Start a New chat or attach less."
            : c === "image_rejected" ? "One of the images couldn't be used. Try a JPG or PNG under 20 MB." : c === "refused" ? "Claude declined that request. Rephrase it and try again."
            : c === "images_unavailable" ? "Images can't be sent from this view; text works." : `Something went wrong reaching Claude${c ? " (" + c + ")" : ""}. Try again.`;
          S.turns.push({role:"note", content:msg});
        }
      }
      clearTimeout(watchdog);
      if(S.recId === myRec){ saveThread(); }
      }catch(err){ S.turns.push({role:"note", content: timedOut ? "Reading the attachments took too long. Try again, or paste the text instead of attaching." : ctl.signal.aborted ? "Stopped." : `Something went wrong preparing that message${err && err.message ? ": " + err.message : ""}. Try again.`}); note.textContent = ""; }
      finally{ clearTimeout(watchdog); S.turns.forEach(t => { if(t.role === "user" && !t.content) t.content = t.display; }); S.busy = false; S.ctl = null; render(); }
    };

    /* ----- applying proposed changes ----- */
    log.addEventListener("click", async e => {
      const card = e.target.closest(".da-act[data-idx]"); if(!card) return;
      const t = S.turns[+card.dataset.idx]; if(!t) return;
      if(e.target.closest(".da-skip")){ t.applied = "Dismissed"; saveThread(); render(); return; }
      if(!e.target.closest(".da-apply")) return;
      const rec = cfg.current(); const errEl = card.querySelector(".da-err");
      if(!rec || rec.id !== S.recId){ errEl.textContent = "Open this deal again first."; return; }
      let picked = (t._items || []).filter((_, j) => { const cb = card.querySelector(`input[data-j="${j}"]`); return cb && cb.checked; });
      if(t.partDone) picked = picked.filter(it => !["u", "stage", "next", "note"].includes(it.kind)); // field changes and the note already went in on an earlier click: never add them twice
      const extKey = it => it.kind + ":" + JSON.stringify(it.v).slice(0, 400);
      picked = picked.filter(it => !["email", "doc", "docEdit"].includes(it.kind) || !(t.extDone || []).includes(extKey(it)));
      if(!picked.length){ errEl.textContent = "Tick at least one change."; return; }
      const patch = {}, done = [];
      for(const it of picked){
        if(it.kind === "u"){ const f = cfg.fields.find(x => x.key === it.k); let v = it.v;
          if(f.type === "number"){ v = parseFloat(String(v).replace(/[$,%\s]/g, "")); if(!isFinite(v)) continue; }
          else if(f.options && !f.options.includes(String(v))) continue; else v = String(v);
          patch[it.k] = v; done.push(`${f.label} ${v}`); }
        if(it.kind === "stage"){ patch[cfg.stageKey] = it.v; done.push(`stage ${it.v}`); }
        if(it.kind === "next"){ patch[cfg.nextKey] = it.v; done.push(`next touch ${it.v}`); }
        if(it.kind === "note"){ const have = String((cfg.getField && cfg.getField(cfg.notesKey)) || "");
          if(have.includes(it.v)) done.push("note already there"); else { patch.__note = `[${today()} Deal Advisor] ${it.v}`; done.push("note added"); } }
      }
      const track = picked.find(it => it.kind === "track");
      card.querySelectorAll("button").forEach(b => b.disabled = true); errEl.textContent = "Saving…";
      try{
        const apv = patch.appraised; // adapters may consume it
        if(Object.keys(patch).length){ await cfg.apply(rec.id, patch); t.partDone = done.slice(); saveThread(); }
        if(apv != null){ try{ const ids = cfg.hubIds ? await cfg.hubIds(rec.id) : null; if(ids && ids.hubPid) await saveAppraised(await getMcp(), ids.hubPid, apv, "From the Deal Advisor"); }catch(_){} }
        if(track){ await addTrack(rec, track.v); done.push(`added to ${TRACKS[track.v].label.split(" (")[0]}`); }
        let drafted = false;
        for(const it of picked.filter(x => ["email", "doc", "docEdit"].includes(x.kind))){
          const r = await runExternal(it);
          t.extDone = [...(t.extDone || []), extKey(it)]; t.links = [...(t.links || []), ...(r.url ? [{label:r.label, url:r.url}] : [])];
          done.push(r.done); saveThread(); if(it.kind !== "docEdit") drafted = true;
        }
        if(drafted && picked.some(x => x.kind === "nextDraft") && !t.nextDraftDone){
          const nd = weekOut(); await cfg.apply(rec.id, {[cfg.nextKey]: nd}); t.nextDraftDone = nd; done.push(`next touch ${nd}`); saveThread();
        }
        if(t.partDone && !done.length) done.push(...t.partDone); else if(t.partDone && picked.every(it => !["u", "stage", "next", "note"].includes(it.kind))) done.unshift(...t.partDone);
        t.applied = "Applied: " + done.join(", ");
        S.turns.push({role:"user", content:`(I applied these changes: ${done.join("; ")}.)`, hidden:true, at:new Date().toISOString()});
        saveThread(); render(); toast("Deal updated");
      }catch(err){ errEl.textContent = (t.partDone ? `Saved: ${t.partDone.join(", ")}. Still to do: ` : "") + ((err && err.message) || "Couldn't apply. Try again."); card.querySelectorAll("button").forEach(b => b.disabled = false); }
    });
    const payloadOf = r => { let p = r && (r.payload ?? r); if(typeof p === "string"){ try{ p = JSON.parse(p); }catch(_){ } } return p || {}; };
    // Letter layout (Harvey's Dec 5, 2026 sample): one blank line between paragraphs, no extra space inside a paragraph,
    // a list sits right under the line that introduces it, and Harvey's signature image right under the closing (Dec 6, 2026 Chaney letter).
    // Closing line: the signature goes right under it, and the name and title follow with no blank line.
    const CLOSING = /^(respectfully|sincerely|regards|best regards|thank you),?$/i;
    function docHtml(text){
      const P = (h, extra) => `<p style="margin:0;line-height:1.15${extra || ""}">${h}</p>`, GAP = P("&nbsp;");
      const blocks = String(text).replace(/\r/g, "").split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
      const out = [];
      blocks.forEach((b, n) => {
        const lines = b.split("\n").map(l => l.trimEnd());
        const isUl = lines.every(l => /^(•|-|\*)\s+/.test(l)), isOl = lines.every(l => /^\d+[.)]\s+/.test(l));
        const prevIntro = n > 0 && /:\s*$/.test(blocks[n - 1]);
        const prevClosing = n > 0 && CLOSING.test(blocks[n - 1].split("\n").pop().trim());
        if(n > 0 && !((isUl || isOl) && prevIntro) && !prevClosing) out.push(GAP);
        if(isUl || isOl){
          const tag = isUl ? "ul" : "ol", re = isUl ? /^(•|-|\*)\s+/ : /^\d+[.)]\s+/;
          out.push(`<${tag} style="margin:0">` + lines.map(l => `<li style="margin:0">${inline(esc(l.replace(re, "")))}</li>`).join("") + `</${tag}>`);
          return;
        }
        lines.forEach(l => {
          out.push(P(inline(esc(l)) || "&nbsp;"));
          if(CLOSING.test(l.trim())) out.push(P(`<img src="${SIGNATURE_IMG.src}" width="${SIGNATURE_IMG.w}" height="${SIGNATURE_IMG.h}" alt="Signature">`));
        });
      });
      return `<html><body style="font-family:'Times New Roman';font-size:12pt">${out.join("\n")}</body></html>`;
    }
    // Letters as Word files (Dec 7, 2026): Drive converts the .docx into a Google Doc and keeps what an HTML import can't:
    // Harvey's footer (line above, centered Arial bold 10 pt "HLLS | <type> - (Ref HL-XXXXX) | page N of M", live page fields,
    // as in his Wycliff letter) and the signature at 2.08 x 1.2 in. Same paragraph rules as docHtml.
    function docLabel(title, body, label){
      const ref = (String(title) + " " + String(body)).match(/HL-[A-Z0-9]{5}/);
      const type = label || (/offer letter/i.test(title) ? "Offer Letter" : /letter/i.test(title) ? "Letter" : "Document");
      return `HLLS | ${type}${ref ? ` - (Ref ${ref[0]})` : ""}`;
    }
    function docDocx(text, title, label){
      const X = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
      const SP = '<w:spacing w:before="0" w:after="0" w:line="276" w:lineRule="auto"/>';
      const runs = s => String(s).split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(t => /^\*\*[^*]+\*\*$/.test(t)
        ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${X(t.slice(2, -2))}</w:t></w:r>` : `<w:r><w:t xml:space="preserve">${X(t)}</w:t></w:r>`).join("");
      const P = (inner, ind) => `<w:p><w:pPr>${SP}${ind || ""}</w:pPr>${inner || ""}</w:p>`;
      const IND = '<w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs><w:ind w:left="720" w:hanging="360"/>';
      const EMU = 914400, cx = Math.round(2.08 * EMU), cy = Math.round(1.2 * EMU);
      const IMG = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Signature"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="signature.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
      const blocks = String(text).replace(/\r/g, "").split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
      const out = [];
      blocks.forEach((b, n) => {
        const lines = b.split("\n").map(l => l.trimEnd());
        const isUl = lines.every(l => /^(•|-|\*)\s+/.test(l)), isOl = lines.every(l => /^\d+[.)]\s+/.test(l));
        const prevIntro = n > 0 && /:\s*$/.test(blocks[n - 1]);
        const prevClosing = n > 0 && CLOSING.test(blocks[n - 1].split("\n").pop().trim());
        if(n > 0 && !((isUl || isOl) && prevIntro) && !prevClosing) out.push(P(""));
        lines.forEach((l, i) => {
          const bul = l.match(/^(•|-|\*)\s+(.*)$/), num = l.match(/^(\d+)[.)]\s+(.*)$/);
          if(bul) out.push(P(`<w:r><w:t xml:space="preserve">•</w:t></w:r><w:r><w:tab/></w:r>` + runs(bul[2]), IND));
          else if(num) out.push(P(`<w:r><w:t xml:space="preserve">${num[1]}.</w:t></w:r><w:r><w:tab/></w:r>` + runs(num[2]), IND));
          else out.push(P(runs(l)));
          if(CLOSING.test(l.trim())) out.push(P(IMG));
        });
      });
      const FR = '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:b/><w:sz w:val="20"/></w:rPr>';
      const ft = s => `<w:r>${FR}<w:t xml:space="preserve">${X(s)}</w:t></w:r>`;
      const fld = c => `<w:r>${FR}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${FR}<w:instrText xml:space="preserve"> ${c} </w:instrText></w:r><w:r>${FR}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${FR}<w:t>1</w:t></w:r><w:r>${FR}<w:fldChar w:fldCharType="end"/></w:r>`;
      const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
      const files = {
        "[Content_Types].xml": H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
        "_rels/.rels": H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        "word/_rels/document.xml.rels": H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/signature.jpeg"/></Relationships>',
        "word/styles.xml": H + `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`,
        "word/footer1.xml": H + `<w:ftr ${W}><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="808080"/></w:pBdr><w:jc w:val="center"/></w:pPr>${ft(docLabel(title, text, label) + " | page ")}${fld("PAGE")}${ft(" of ")}${fld("NUMPAGES")}</w:p></w:ftr>`,
        "word/document.xml": H + `<w:document ${W}><w:body>${out.join("")}<w:sectPr><w:footerReference w:type="default" r:id="rIdF"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
      };
      const enc = new TextEncoder(), parts = Object.entries(files).map(([n, c]) => [n, enc.encode(c)]);
      const sig = String(SIGNATURE_IMG.src).split(",")[1] || "";
      if(sig){ const bin = atob(sig), u = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); parts.push(["word/media/signature.jpeg", u]); }
      return zipStore(parts);
    }
    // Minimal ZIP writer (stored, no compression), returns base64.
    function zipStore(parts){
      const T = zipStore.t || (zipStore.t = Array.from({length:256}, (_, n) => { let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }));
      const crc = u => { let c = 0xFFFFFFFF; for(let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
      const enc = new TextEncoder(), chunks = [], central = []; let off = 0;
      const le = (n, b) => { const a = []; for(let i = 0; i < b; i++) a.push((n >>> (8 * i)) & 0xFF); return a; };
      for(const [name, data] of parts){
        const nm = enc.encode(name), c = crc(data);
        const head = [...le(0x04034b50, 4), ...le(20, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0x21, 2), ...le(c, 4), ...le(data.length, 4), ...le(data.length, 4), ...le(nm.length, 2), ...le(0, 2)];
        chunks.push(new Uint8Array(head), nm, data);
        central.push(new Uint8Array([...le(0x02014b50, 4), ...le(20, 2), ...le(20, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0x21, 2), ...le(c, 4), ...le(data.length, 4), ...le(data.length, 4), ...le(nm.length, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(off, 4)]), nm);
        off += head.length + nm.length + data.length;
      }
      const cdSize = central.reduce((a, u) => a + u.length, 0);
      const all = [...chunks, ...central, new Uint8Array([...le(0x06054b50, 4), ...le(0, 2), ...le(0, 2), ...le(parts.length, 2), ...le(parts.length, 2), ...le(cdSize, 4), ...le(off, 4), ...le(0, 2)])];
      let bin = ""; for(const u of all) for(let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      return btoa(bin);
    }
    // The "HLLS Co LLC" folder in the connected Drive: found by name, else made; shared with houselotandland@gmail.com when the Drive is someone else's.
    let FOLDER = null;
    async function hllsFolder(m){
      if(FOLDER) return FOLDER;
      const list = x => { const p = payloadOf(x) || {}; return p.files || p.items || (Array.isArray(p) ? p : []); };
      const found = list(await m.callTool(GDRIVE, "search_files", {query:`title = '${HLLS_FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false and owner = 'me'`, excludeContentSnippets:true, pageSize:5}));
      let f = found.find(x => x && x.id);
      if(!f){ let made; try{ made = await m.callTool(GDRIVE, "create_file", {title:HLLS_FOLDER, contentMimeType:"application/vnd.google-apps.folder"}); }
        catch(_){ made = await m.callTool(GDRIVE, "create_file", {title:HLLS_FOLDER, mimeType:"application/vnd.google-apps.folder"}); }
        made = payloadOf(made) || {}; f = made.file || made; }
      if(!f || !f.id) throw new Error("Google Drive didn't return the folder");
      const owner = String(f.owner || "").toLowerCase();
      if(owner !== BUSINESS_GOOGLE){ try{ await m.callTool(GDRIVE, "share_file", {fileId:f.id, emailAddress:BUSINESS_GOOGLE, role:"writer"}); }catch(_){ } }
      FOLDER = {id:f.id, owner};
      return FOLDER;
    }
    async function runExternal(it){
      const m = await getMcp(); if(!m) throw new Error("Your Google connections aren't available in this view. Open the dashboard in claude.ai.");
      const why = (err, app) => { const c = err && err.code; if(c === "server_not_connected" || c === "not_connected") return new Error(`Connect ${app} in claude.ai (Settings, Connectors), then apply again.`);
        if(c === "selection_required") return new Error(`You have more than one ${app} connected. When claude.ai asks which one this dashboard should use, pick ${app === "Gmail" ? BUSINESS_GOOGLE : DRIVE_GOOGLE} (reload the dashboard if the question doesn't show), then apply again.`);
        if(c === "not_granted" || c === "capability_disabled") return new Error(`This dashboard isn't allowed to use ${app} yet. Allow it in the dashboard's Permissions, then apply again.`);
        return new Error(`${app} didn't confirm: ${String((err && err.message) || "try again").slice(0, 200)}`); };
      if(it.kind === "email"){
        let r; try{ r = await m.callTool(GMAIL, "create_draft", {...(it.v.to.length ? {to:it.v.to} : {}), subject:it.v.subject, body:it.v.body, includeSignature:false}); }catch(e){ throw why(e, "Gmail"); }
        const p = payloadOf(r), url = p.viewUrl || (p.draft && p.draft.viewUrl) || "https://mail.google.com/mail/#drafts";
        return {done:`Gmail draft saved: “${it.v.subject.slice(0, 80)}”`, label:"Open the draft", url};
      }
      if(it.kind === "doc"){
        // Every House Lot & Land doc goes in the "HLLS Co LLC" folder (found, or made and shared with houselotandland@gmail.com, on first use).
        let folder = null, folderNote = "";
        try{ folder = await hllsFolder(m); }catch(e){ folderNote = ` It couldn't be put in the “${HLLS_FOLDER}” folder (${String((e && e.message) || e).slice(0, 120)}); move it there by hand.`; }
        let r; try{ r = await m.callTool(GDRIVE, "create_file", {title:it.v.title, contentMimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document", base64Content:docDocx(it.v.body, it.v.title, it.v.label), ...(folder ? {parentId:folder.id} : {})}); }catch(e){ throw why(e, "Google Drive"); }
        const p = payloadOf(r), id = p.id || (p.file && p.file.id) || "";
        const url = id ? `https://docs.google.com/document/d/${id}/edit` : (p.viewUrl || "");
        // Account check after the fact: create_file reports the owner. A doc made in any account but Harvey's two stops here, with its link and how to switch.
        const owner = String(p.owner || (p.file && p.file.owner) || "").toLowerCase();
        if(owner && !DRIVE_OK.includes(owner)){
          throw new Error(`This dashboard's Google Drive is set to ${owner}, not ${DRIVE_GOOGLE}, so the doc landed in the wrong Drive${url ? " (" + url + ")" : ""}; delete it there. Open this dashboard's Permissions (the menu at the top of the page), switch Google Drive to ${DRIVE_GOOGLE}, then apply again. If there's no switch there, reload the dashboard and pick ${DRIVE_GOOGLE} when claude.ai asks which Google Drive to use.`);
        }
        return {done:`Google Doc created in ${owner || "your Google Drive"}${folder ? `, folder “${HLLS_FOLDER}”` : ""}: “${it.v.title.slice(0, 80)}” (doc id ${id || "unknown"}).${folderNote}`, label:"Open the doc", url};
      }
      if(it.kind === "docEdit"){
        const requests = it.v.replace.map(x => ({replaceAllText:{containsText:{text:x.find, matchCase:true}, replaceText:x.with}}));
        if(it.v.append) requests.push({insertText:{text:"\n" + it.v.append, endOfSegmentLocation:{}}});
        try{ await m.callTool(GDOCS, "update_doc", {documentId:it.v.docId, requests}); }catch(e){ throw why(e, "Google Docs"); }
        return {done:`Google Doc ${it.v.docId} updated`, label:"Open the doc", url:`https://docs.google.com/document/d/${it.v.docId}/edit`};
      }
      return {done:""};
    }
    async function addTrack(rec, track){
      const ids = cfg.hubIds ? await cfg.hubIds(rec.id) : null;
      if(!ids || !ids.hubPid) throw new Error("This deal isn't linked to the back office yet. Tap “Sync back office”, then apply again.");
      const now = new Date().toISOString(), stage = TRACKS[track].stages[0];
      const rid = "d_" + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
      const exists = await d1("SELECT id FROM deals WHERE property_id = ? AND track = ?", [ids.hubPid, track]);
      if(exists.length){ await exportHandoff(rec.id, exists.map(x => x.id)).catch(() => {}); return; }
      await d1(`INSERT OR IGNORE INTO deals (id, property_id, contact_id, track, stage, ref, next_touch, source, source_app, asking, notes, created_at, updated_at)
        SELECT ?, ?, contact_id, ?, ?, ?, ?, 'Deal Advisor', 'office', asking, ?, ?, ? FROM deals WHERE id = ?`,
        [rid, ids.hubPid, track, stage, await refFor(rec, ids), today(), `Added by the Deal Advisor from the ${cfg.appLabel}.`, now, now, ids.hubId]);
      await d1(`INSERT INTO activities (id, at, property_id, deal_id, kind, summary, by, source) VALUES (?, ?, ?, ?, 'created', ?, 'Deal Advisor', ?)`,
        ["a_" + rid.slice(2), now, ids.hubPid, rid, `Added to ${TRACKS[track].label.split(" (")[0]} by the Deal Advisor`, cfg.app]);
      await exportHandoff(rec.id, [rid]).catch(() => {});
    }

    /* ----- handoff: when a property is added to another track, its data and Advisor chat follow it (Dec 6, 2026) -----
       The source dashboard writes deals.data.handoff (fields in a common shape + the chat) on the new track's hub deal.
       The target dashboard, once its sync has brought the deal in, fills only EMPTY fields (never overwrites Harvey's
       edits), appends the source notes once, and copies the chat only if that record has no Advisor chat of its own. */
    const COLL = {subto:"leads", creative:"listings", desk:"deals", taxotc:"parcels", wraps:"leads"};
    const APP_LABEL = {subto:"Sub-To Pipeline", creative:"Creative Finance Tracker", desk:"Wholesale Deal Desk", taxotc:"OTC Tax Parcel Finder", wraps:"Possible Wraps"};
    const HANDOFF_SINCE = "2026-11-25";
    const numv = v => { const x = Number(String(v ?? "").replace(/[$,\s]/g, "")); return isFinite(x) && x !== 0 ? x : null; };
    const blank = v => v == null || v === 0 || (typeof v === "string" && !v.trim());
    const money0 = v => v ? "$" + Math.round(v).toLocaleString() : "";
    function toCommon(app, r){
      r = r || {};
      if(app === "subto"){ const i = r.inputs || {};
        return {address:r.address, city:r.city, state:r.state, zip:r.zip, county:r.county, propType:r.propType, units:numv(r.units), beds:numv(r.beds), baths:numv(r.baths), sqft:numv(r.sqft),
          asking:numv(r.listPrice), value:numv(i.arv), appraised:numv(r.appraised), owner:r.owner, phone:r.phone, email:r.email, mailing:r.mailing, url:r.sourceUrl, notes:r.notes, signal:r.signal,
          rent:numv(i.rent), loan:{balance:numv(i.balance), rate:numv(i.rate), pi:numv(i.pi), escrow:numv(i.escrow)}}; }
      if(app === "creative") return {name:r.name, address:r.address, city:r.city, state:r.state, zip:r.zip, county:r.county, propType:r.type, unitsText:r.units,
          units:numv((String(r.units || "").match(/\d[\d,]*/) || [""])[0]), asking:numv(r.price), appraised:numv(r.appraised), contactText:r.contact, url:r.url,
          notes:[r.terms && "Terms: " + r.terms, r.cap && "Cap / NOI: " + r.cap, r.next && "Next: " + r.next, r.notes].filter(Boolean).join("\n")};
      if(app === "desk") return {address:r.address, city:r.city, state:r.state, zip:r.zip, county:r.county, beds:numv(r.beds), baths:numv(r.baths), sqft:numv(r.sqft), acres:numv(r.acres),
          asking:numv(r.asking), value:numv(r.arv), appraised:numv(r.enrich && r.enrich.appraisedValue), owner:r.sellerName, phone:r.sellerPhone, email:r.sellerEmail, notes:r.notes};
      if(app === "taxotc") return {address:r.address, city:r.city, state:r.state, zip:r.zip, county:r.county, acres:numv(r.acres), asking:numv(r.price), appraised:numv(r.appraised), url:r.url,
          notes:[r.apn && "APN " + r.apn, r.notes].filter(Boolean).join("\n")};
      if(app === "wraps") return {address:r.address, city:r.city, state:r.state || "TX", zip:r.zip, county:r.county, value:numv(r.value), owner:r.owner, phone:r.phone, mailing:r.mailing, url:r.url,
          signal:{pre:"Pre-foreclosure", taxpre:"Tax sale pending", taxred:"Tax sale: in redemption", hoared:"HOA foreclosure: in redemption"}[r.kind] || "",
          loan:{balance:numv(r.loanBalance), rate:numv(r.rate), pi:numv(r.payment)}, arrears:numv(r.arrears), saleDate:r.saleDate, notes:r.notes};
      return {};
    }
    function fromCommon(app, c, cur, fromLabel){
      const p = {}, set = (k, v) => { if(v != null && v !== "" && blank(cur[k])) p[k] = v; };
      const contact = [c.owner, c.phone, c.email].filter(Boolean).join(", ") || c.contactText || "";
      ["address", "city", "state", "zip", "county"].forEach(k => set(k, c[k]));
      if(app === "subto"){
        ["propType", "units", "beds", "baths", "sqft", "owner", "phone", "email", "mailing", "signal"].forEach(k => set(k, c[k]));
        set("listPrice", c.asking); set("sourceUrl", c.url);
        const i = {...(cur.inputs || {})}; let ch = false; const fi = (k, v) => { if(v && blank(i[k])){ i[k] = v; ch = true; } };
        fi("arv", c.value || c.asking); fi("rent", c.rent); if(c.loan){ fi("balance", c.loan.balance); fi("rate", c.loan.rate); fi("pi", c.loan.pi); fi("escrow", c.loan.escrow); }
        if(ch) p.inputs = i;
      }
      if(app === "creative"){
        if(c.name && (blank(cur.name) || cur.name === cur.address)) p.name = c.name;
        set("units", c.unitsText || (c.units ? String(c.units) : "")); set("price", money0(c.asking)); set("contact", contact); set("url", c.url);
        if(!p.contact && c.owner && !String(cur.contact || "").includes(c.owner)) p.contact = [c.owner, cur.contact, c.email].filter(Boolean).join(", ");
        if(c.propType && blank(cur.type)) p.type = c.propType;
      }
      if(app === "desk"){
        ["beds", "baths", "sqft", "acres"].forEach(k => set(k, c[k]));
        set("asking", c.asking); set("arv", c.value); set("sellerName", c.owner); set("sellerPhone", c.phone); set("sellerEmail", c.email);
      }
      if(app === "taxotc"){ set("acres", c.acres ? String(c.acres) : ""); set("price", c.asking); set("url", c.url); }
      if(app === "wraps"){
        ["owner", "phone", "mailing", "url"].forEach(k => set(k, c[k])); set("value", c.value || c.asking);
        if(c.loan){ set("loanBalance", c.loan.balance); set("payment", c.loan.pi); set("rate", c.loan.rate); }
        set("arrears", c.arrears); set("saleDate", c.saleDate);
        if(blank(cur.kind) && /pre-?foreclosure/i.test(c.signal || "")) p.kind = "pre";
      }
      if(app !== "desk" && c.appraised && blank(cur.appraised)){ p.appraised = c.appraised; p.fmv = fmv(c.appraised); }
      const l = c.loan || {}, rate = l.rate ? (l.rate < 1 ? (l.rate * 100).toFixed(2) : l.rate) + "%" : "";
      const extra = [
        app !== "subto" && c.signal && "Signal: " + c.signal,
        app !== "subto" && app !== "wraps" && c.mailing && "Owner mailing address: " + c.mailing,
        app === "creative" && c.value && "Market value / ARV used there: " + money0(c.value),
        app !== "subto" && c.rent && "Market rent used there: " + money0(c.rent) + "/mo",
        app !== "subto" && app !== "wraps" && (l.balance || l.pi) && `Existing loan: balance ${money0(l.balance) || "unknown"}, rate ${rate || "unknown"}, P&I ${money0(l.pi) || "unknown"}/mo`,
      ].filter(Boolean);
      const body = [String(c.notes || "").trim(), ...extra].filter(Boolean).join("\n");
      const curN = String(cur.notes || "");
      if(body && !curN.includes(body.slice(0, 80))) p.notes = (curN.trim() ? curN.trimEnd() + "\n\n" : "") + `[${today()}] Carried over from the ${fromLabel}:\n` + body;
      if(Object.keys(p).length){ const now = new Date().toISOString(); if(app === "subto") p.updatedAt = now; else if(app !== "desk") p.updated = now; }
      return p;
    }
    function compactChat(turns){
      const keep = ["role", "content", "display", "at", "files", "hidden", "applied"];
      let out = (turns || []).filter(t => t && t.content).map(t => { const o = {}; keep.forEach(k => { if(t[k] != null) o[k] = t[k]; }); o.content = String(o.content).slice(0, 8000); return o; });
      while(out.length > 1 && JSON.stringify(out).length > 90000) out = out.slice(1);
      return out;
    }
    async function rawRecord(id){ const d = db(); if(!d || !COLL[cfg.app]) return null; try{ const s = await d.doc(COLL[cfg.app] + "/" + id).get(); return s.exists ? JSON.parse(JSON.stringify(s.data())) : null; }catch(_){ return null; } }
    async function exportHandoff(recId, dealIds){
      const r = await rawRecord(recId); if(!r || !dealIds.length) return;
      let turns = []; try{ const s = await db().doc("advisor/" + recId).get(); if(s.exists) turns = (s.data() || {}).turns || []; }catch(_){}
      const h = {v:1, from:cfg.app, fromLabel:APP_LABEL[cfg.app] || cfg.appLabel, fromId:recId, at:new Date().toISOString(), pending:1, fields:toCommon(cfg.app, r), chat:compactChat(turns)};
      for(const id of dealIds)
        await d1("UPDATE deals SET data = json_set(COALESCE(data, '{}'), '$.handoff', json(?)) WHERE id = ? AND json_extract(COALESCE(data, '{}'), '$.handoff') IS NULL", [JSON.stringify(h), id]);
    }
    let hubmapCache = null;
    async function localIdFor(hid){
      const d = db(); if(!d) return null;
      try{
        if(cfg.app === "desk"){ const s = await d.collection("deals").get(); const x = s.docs.find(z => (z.data() || {}).hubId === hid || z.id === "hub_" + hid); return x ? x.id : null; }
        if(!hubmapCache) hubmapCache = (await d.collection("hubmap").get()).docs.map(z => ({id:z.id, ...(z.data() || {})}));
        const x = hubmapCache.find(z => z.hubId === hid); return x ? x.id : null;
      }catch(_){ return null; }
    }
    let handoffBusy = false;
    async function handoffTick(){
      if(handoffBusy || !db() || !(cfg.ready && cfg.ready())) return;
      handoffBusy = true; hubmapCache = null;
      try{
        // 1) Send: deals added to another track after this dashboard's deal on the same property, with nothing carried over yet.
        const out = await d1(`SELECT d.id AS nid, s.id AS sid FROM deals d JOIN deals s ON s.property_id = d.property_id AND s.track = ? AND s.created_at < d.created_at
          WHERE d.track != ? AND d.created_at >= ? AND json_extract(COALESCE(d.data, '{}'), '$.handoff') IS NULL LIMIT 20`, [cfg.track, cfg.track, HANDOFF_SINCE]);
        for(const row of out){ const lid = await localIdFor(row.sid); if(lid) await exportHandoff(lid, [row.nid]).catch(() => {}); }
        // 2) Receive: hand-offs waiting for this dashboard's track.
        const inc = await d1("SELECT id, data FROM deals WHERE track = ? AND json_extract(COALESCE(data, '{}'), '$.handoff.pending') = 1 LIMIT 20", [cfg.track]);
        for(const row of inc){
          let h = null; try{ h = (JSON.parse(row.data || "{}") || {}).handoff; }catch(_){}
          if(!h || h.from === cfg.app) continue;
          const lid = await localIdFor(row.id); if(!lid) continue; // this dashboard hasn't brought the deal in yet; next time
          const cur = await rawRecord(lid); if(!cur) continue;
          const patch = fromCommon(cfg.app, h.fields || {}, cur, h.fromLabel || "other dashboard");
          if(Object.keys(patch).length) await db().doc(COLL[cfg.app] + "/" + lid).update(patch);
          let chatCopied = false;
          if(Array.isArray(h.chat) && h.chat.length){
            let has = false; try{ const s = await db().doc("advisor/" + lid).get(); has = s.exists && ((s.data() || {}).turns || []).length > 0; }catch(_){ has = true; }
            if(!has){
              const turns = [{role:"note", content:`Conversation carried over from the ${h.fromLabel} on ${String(h.at || "").slice(0, 10)}. Attachments from there aren't included.`}, ...h.chat];
              await db().doc("advisor/" + lid).set({turns, updatedAt:new Date().toISOString(), app:cfg.app, from:h.from}); chatCopied = true;
              if(S.recId === lid && !S.busy){ await loadThread(lid); render(); }
            }
          }
          await d1("UPDATE deals SET data = json_remove(json_set(data, '$.handoff.pending', 0, '$.handoff.appliedAt', ?, '$.handoff.result', ?), '$.handoff.chat') WHERE id = ?",
            [new Date().toISOString(), `${Object.keys(patch).length} fields${chatCopied ? ", chat copied" : ""}`, row.id]);
        }
      }catch(_){}
      handoffBusy = false;
    }
    setTimeout(handoffTick, 15000); setInterval(handoffTick, 5 * 60 * 1000);

    /* ----- deep link from the back office: #advise-d-xxxx ----- */
    async function fromHash(){
      const m = /^#advise-d-([a-z0-9]+)$/i.exec(location.hash || ""); if(!m) return;
      const hid = "d_" + m[1].toLowerCase();
      for(let i = 0; i < 60 && !(cfg.ready && cfg.ready()); i++) await new Promise(r => setTimeout(r, 500));
      let id = null; try{ id = cfg.findByHub ? await cfg.findByHub(hid) : null; }catch(_){}
      if(id){ await open(id); }
      else { panel.hidden = false; fab.hidden = true; await sync(); S.turns.length || log.insertAdjacentHTML("afterbegin", `<div class="da-msg sys">That deal isn't on this dashboard yet. Tap “Sync back office”, wait a moment, then open the link again.</div>`); }
      try{ window.history.replaceState(null, "", location.pathname + location.search); }catch(_){}
    }
    window.addEventListener("hashchange", fromHash);
    setTimeout(fromHash, 300);

    return { open, close, refresh: () => { if(!panel.hidden) sync(); }, get isOpen(){ return !panel.hidden; } };
  }
  /* ---------- BatchData store (Dec 17, 2026) ----------
     Harvey: "If I'm paying a flat rate on a BatchData query, I want to retain all of the information received before it's sorted/filtered
     for each property. I shouldn't have to pay twice for information I've already gotten."
     Every answer is saved whole in D1 table bd_raw (src/bd_raw.sql), keyed by the master-list address key (propertyKey in js/hub-keys.js),
     before any dashboard picks fields out of it. lookup()/skip() read the store first and only spend a credit when nothing is saved or
     Harvey taps Refresh. saveProps() keeps every record of a search or comps page, including the ones a filter throws away.
     panel() shows everything that was received, grouped, with the full answer underneath. */
  const BDN = "BatchData";
  const SFX = {street:"st",st:"st",drive:"dr",dr:"dr",road:"rd",rd:"rd",avenue:"ave",ave:"ave",av:"ave",lane:"ln",ln:"ln",boulevard:"blvd",blvd:"blvd",court:"ct",ct:"ct",
    place:"pl",pl:"pl",highway:"hwy",hwy:"hwy",parkway:"pkwy",pkwy:"pkwy",trail:"trl",trl:"trl",circle:"cir",cir:"cir",terrace:"ter",ter:"ter",way:"way",freeway:"fwy",fwy:"fwy",
    expressway:"expy",expy:"expy","farm-to-market":"fm","farm to market":"fm",fm:"fm",business:"bus",bus:"bus",bnd:"bnd",bend:"bnd",north:"n",south:"s",east:"e",west:"w",
    n:"n",s:"s",e:"e",w:"w",northeast:"ne",northwest:"nw",southeast:"se",southwest:"sw"};
  const STNAMES = {alabama:"AL",alaska:"AK",arizona:"AZ",arkansas:"AR",california:"CA",colorado:"CO",connecticut:"CT",delaware:"DE","district of columbia":"DC",florida:"FL",georgia:"GA",
    hawaii:"HI",idaho:"ID",illinois:"IL",indiana:"IN",iowa:"IA",kansas:"KS",kentucky:"KY",louisiana:"LA",maine:"ME",maryland:"MD",massachusetts:"MA",michigan:"MI",minnesota:"MN",
    mississippi:"MS",missouri:"MO",montana:"MT",nebraska:"NE",nevada:"NV","new hampshire":"NH","new jersey":"NJ","new mexico":"NM","new york":"NY","north carolina":"NC",
    "north dakota":"ND",ohio:"OH",oklahoma:"OK",oregon:"OR",pennsylvania:"PA","rhode island":"RI","south carolina":"SC","south dakota":"SD",tennessee:"TN",texas:"TX",utah:"UT",
    vermont:"VT",virginia:"VA",washington:"WA","west virginia":"WV",wisconsin:"WI",wyoming:"WY","puerto rico":"PR"};
  // Same rules as js/hub-keys.js (normStreet, zip5, propertyKey). Keep them identical.
  function normStreet(s){ let t = String(s || "").toLowerCase().replace(/farm[\s-]+to[\s-]+market(\s+road)?/g, "fm").replace(/[.,#]/g, " ");
    t = t.replace(/\b(apt|unit|suite|ste|lot|space|spc)\b.*$/, ""); return t.split(/\s+/).filter(Boolean).map(w => SFX[w] || w).join(" ").trim(); }
  const zip5 = z => { const m = String(z || "").match(/\b(\d{5})(?:-\d{4})?\b/); return m ? m[1] : ""; };
  const normSt = s => { const t = String(s || "").trim(); if(!t) return ""; if(/^[A-Za-z]{2}$/.test(t)) return t.toUpperCase(); return STNAMES[t.toLowerCase()] || ""; };
  function bdKey(a){ a = a || {}; const st = normStreet(a.address || a.street); if(!/^\d/.test(st)) return "";
    if(zip5(a.zip)) return `${st}|${zip5(a.zip)}`;
    const c = String(a.city || "").toLowerCase().replace(/[^a-z ]/g, "").trim(); if(!c) return "";
    const s2 = normSt(a.state); return `${st}|${c}${s2 && s2 !== "TX" ? "|" + s2.toLowerCase() : ""}`; }
  const bdParse = r => { const p = r && r.payload; if(p && typeof p === "object") return p; try{ return JSON.parse(p); }catch(_){ return null; } };
  const bdRows = r => { let p = r && r.payload; if(typeof p === "string"){ try{ p = JSON.parse(p); }catch(_){ return []; } }
    const a = Array.isArray(p) ? p : (p && (p.result || p.results)) || []; if(Array.isArray(a) && a[0] && Array.isArray(a[0].results)) return a[0].results;
    return Array.isArray(a) ? a.filter(x => x && typeof x === "object" && !("success" in x && "meta" in x)) : []; };
  async function bq(m, sql, params){ return bdRows(await m.callTool(CF, "d1_database_query", {account_id:"b546a5d4a61b012d3cff5074f03760b0", database_id:DB_ID, sql, params:(params || []).map(v => v == null ? "" : String(v))})); }
  const addrOfProp = p => { const a = (p && p.address) || {}; return {address:a.street || a.streetNoUnit || "", city:a.city || "", state:a.state || "", zip:a.zip || ""}; };
  const bdInput = a => { const o = {property_street:a.address, property_state:normSt(a.state) || "TX"}; if(a.city) o.property_city = a.city; if(zip5(a.zip)) o.property_zip = zip5(a.zip); return o; };
  // Newest saved answer for a property. A full lookup wins over a search or comps record of the same property.
  async function latest(m, addr, kind){
    const keys = [...new Set([bdKey(addr)].filter(Boolean))]; if(!keys.length || !m) return null;
    const rows = await bq(m, `SELECT payload, fetched_at, tool, app FROM bd_raw WHERE addr_key = ? AND kind = ? ORDER BY (tool = 'lookup_property' OR tool = 'skip_trace_property') DESC, fetched_at DESC LIMIT 1`, [keys[0], kind || "property"]);
    if(!rows.length) return null; let data = null; try{ data = JSON.parse(rows[0].payload); }catch(_){ return null; }
    return {data, at:rows[0].fetched_at, tool:rows[0].tool, app:rows[0].app};
  }
  async function save(m, addr, kind, tool, app, data){
    const k = bdKey(addr); if(!k || !m || data == null) return false;
    const at = new Date().toISOString(), body = JSON.stringify(data);
    await bq(m, "INSERT OR REPLACE INTO bd_raw (id, addr_key, kind, tool, app, fetched_at, address, city, state, zip, payload, bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [`${kind}|${k}|${at}`, k, kind, tool, app || "", at, addr.address || addr.street || "", addr.city || "", normSt(addr.state) || "", zip5(addr.zip), body, body.length]);
    return true;
  }
  // Keep every property record of a search or comps answer (each under its own address), before any filter. Returns how many were kept.
  // Accepts the list itself or a whole answer (finds the first list of property records inside it).
  function propList(x, d){ if(!x || typeof x !== "object" || (d || 0) > 5) return null; if(Array.isArray(x)) return x.some(v => v && typeof v === "object" && v.address) ? x : null;
    for(const v of Object.values(x)){ const r = propList(v, (d || 0) + 1); if(r) return r; } return null; }
  async function saveProps(m, list, tool, app){ let n = 0; for(const p of (propList(list) || [])){ try{ if(await save(m, addrOfProp(p), "property", tool, app, p)) n++; }catch(_){ } } return n; }
  // Saved answer first; a credit only when nothing is saved or refresh is true. Saves under the dashboard's address and BatchData's (with ZIP) when they differ.
  async function lookup(m, addr, opts){
    opts = opts || {};
    if(!opts.refresh){ const c = await latest(m, addr, "property").catch(() => null); if(c) return {prop:c.data, at:c.at, tool:c.tool, cached:true}; }
    const res = bdParse(await m.callTool(BDN, "lookup_property", bdInput(addr)));
    const prop = res && (res.property || res);
    if(!prop || !(prop.address || prop.valuation || prop.owner || prop.building)) return {prop:null};
    try{ await save(m, addr, "property", "lookup_property", opts.app, prop); const b = addrOfProp(prop); if(bdKey(b) && bdKey(b) !== bdKey(addr)) await save(m, b, "property", "lookup_property", opts.app, prop); }catch(_){ }
    return {prop, at:new Date().toISOString(), tool:"lookup_property", cached:false};
  }
  async function skip(m, addr, opts){
    opts = opts || {};
    if(!opts.refresh){ const c = await latest(m, addr, "skiptrace").catch(() => null); if(c) return {st:c.data, at:c.at, cached:true}; }
    const st = bdParse(await m.callTool(BDN, "skip_trace_property", bdInput(addr)));
    if(!st) return {st:null};
    try{ await save(m, addr, "skiptrace", "skip_trace_property", opts.app, st); const b = addrOfProp(st.property); if(bdKey(b) && bdKey(b) !== bdKey(addr)) await save(m, b, "skiptrace", "skip_trace_property", opts.app, st); }catch(_){ }
    return {st, at:new Date().toISOString(), cached:false};
  }
  const fmtPhone = n => { const d = String(n || "").replace(/\D/g, "").slice(-10); return d.length === 10 ? `(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}` : String(n || ""); };
  // People from a skip trace, owners first; phones ranked, with do-not-call / TCPA marks kept.
  function persons(st){
    const out = [], seen = new Set();
    const add = p => { if(!p || typeof p !== "object" || seen.has(p)) return; seen.add(p);
      const nm = p.name ? (p.name.full || [p.name.first, p.name.middle, p.name.last].filter(Boolean).join(" ")) : (p.fullName || "");
      const phones = (p.phoneNumbers || p.phones || []).map(x => typeof x === "object" ? {number:fmtPhone(x.number || x.phone), type:x.type || "", dnc:!!x.dnc, tcpa:!!x.tcpa, reachable:x.reachable, rank:x.rank ?? 9, carrier:x.carrier || "", lastReported:x.lastReportedDate || ""} : {number:fmtPhone(x), rank:9})
        .filter(x => x.number).sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9));
      const emails = (p.emails || []).map(x => typeof x === "object" ? x.email : x).filter(Boolean);
      out.push({name:nm, owner:!!p.propertyOwner, litigator:!!p.litigator, deceased:!!p.deceased, age:p.age || (p.dob && p.dob.age) || null, phones, emails,
        mailing:p.mailingAddress ? [p.mailingAddress.street, p.mailingAddress.city, [p.mailingAddress.state, p.mailingAddress.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "",
        relatives:(p.relatives || []).map(r => r && (r.name ? (r.name.full || [r.name.first, r.name.last].filter(Boolean).join(" ")) : "")).filter(Boolean)}); };
    (st && st.persons || []).forEach(add);
    const walk = (o, d) => { if(!o || typeof o !== "object" || d > 6) return; if(Array.isArray(o)) return o.forEach(v => walk(v, d + 1));
      if((Array.isArray(o.phoneNumbers) || Array.isArray(o.phones) || Array.isArray(o.emails)) && (o.name || o.fullName)) add(o); Object.values(o).forEach(v => walk(v, d + 1)); };
    walk(st, 0);
    return out.sort((a, b) => b.owner - a.owner);
  }
  // Fields every dashboard uses, picked from a full answer (nothing here replaces the saved answer itself).
  function summary(p){
    if(!p) return null; const g = (o, k) => k.split(".").reduce((x, y) => x == null ? x : x[y], o);
    const ol = p.openLien || {}, mt = (ol.mortgages || []).slice().sort((a, b) => String(a.recordingDate || "").localeCompare(String(b.recordingDate || ""))), m1 = mt[0] || {};
    const ma = g(p, "owner.mailingAddress") || {}, apv = g(p, "assessment.totalMarketValue") ?? g(p, "assessment.totalAssessedValue");
    return {estimatedValue:g(p, "valuation.estimatedValue") ?? null, valueLow:g(p, "valuation.priceRangeMin") ?? null, valueHigh:g(p, "valuation.priceRangeMax") ?? null,
      confidence:g(p, "valuation.confidenceScore") ?? null, equityPercent:g(p, "valuation.equityPercent") ?? null, equity:g(p, "valuation.equityCurrentEstimatedBalance") ?? null,
      appraised:apv ?? null, appraisedYear:g(p, "assessment.assessmentYear") ?? null, fmv:apv ? fmv(apv) : null,
      lienCount:ol.totalOpenLienCount ?? null, lienBalance:ol.totalOpenLienBalance ?? null,
      loanBalance:m1.currentEstimatedBalance ?? ol.totalOpenLienBalance ?? null, loanRate:m1.currentEstimatedInterestRate ?? m1.interestRate ?? null,
      loanPayment:m1.estimatedPaymentAmount ?? m1.monthlyPayment ?? null, lender:m1.lenderName || "", loanType:[m1.loanType, m1.financingType].filter(Boolean).join(", "), loanRecorded:String(m1.recordingDate || "").slice(0, 10),
      owner:g(p, "owner.fullName") || "", ownerOccupied:g(p, "owner.ownerOccupied") ?? null, ownedSince:String(g(p, "owner.ownershipStartDate") || "").slice(0, 10),
      mailing:[ma.street, ma.city, [ma.state, ma.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "),
      beds:g(p, "building.bedroomCount") ?? null, baths:g(p, "building.bathroomCount") ?? null, sqft:g(p, "building.livingAreaSquareFeet") ?? g(p, "building.totalBuildingAreaSquareFeet") ?? null,
      yearBuilt:g(p, "building.yearBuilt") ?? null, units:g(p, "building.unitCount") ?? null, acres:g(p, "lot.lotSizeAcres") ?? null, lotSqft:g(p, "lot.lotSizeSquareFeet") ?? null,
      propType:[g(p, "general.propertyTypeCategory"), g(p, "general.propertyTypeDetail")].filter(Boolean).join(" / "), apn:g(p, "ids.apn") || "", county:g(p, "address.county") || "", zip:g(p, "address.zip") || "",
      legal:g(p, "legal.legalDescription") || "", taxAmount:g(p, "tax.taxAmount") ?? null, taxYear:g(p, "tax.taxYear") ?? null,
      listingStatus:g(p, "listing.status") || "", listPrice:g(p, "listing.price") ?? null, daysOnMarket:g(p, "listing.daysOnMarket") ?? null, listingUrl:g(p, "listing.listingUrl") || "",
      auctionDate:String(g(p, "foreclosure.auctionDate") || "").slice(0, 10), foreclosureStatus:g(p, "foreclosure.status") || "", trustee:g(p, "foreclosure.trusteeName") || "",
      foreclosingLender:g(p, "foreclosure.currentLenderName") || "", flags:Object.entries(p.quickLists || {}).filter(([, v]) => v === true).map(([k]) => k)};
  }
  // ---- the panel: everything received, grouped, then the whole answer ----
  const pm = v => v == null || v === "" || !isFinite(Number(v)) ? "" : "$" + Math.round(Number(v)).toLocaleString();
  const pd = v => v ? String(v).slice(0, 10) : "";
  const words = k => String(k).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase());
  function rowsHtml(pairs){ const r = pairs.filter(([, v]) => v != null && v !== "" && v !== false && !(Array.isArray(v) && !v.length));
    return r.length ? `<dl class="bdp-dl">${r.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v === true ? "Yes" : esc(Array.isArray(v) ? v.join(", ") : v)}</dd>`).join("")}</dl>` : ""; }
  const sec = (title, inner) => inner ? `<section class="bdp-sec"><h4>${esc(title)}</h4>${inner}</section>` : "";
  function tree(v, depth){
    if(v == null || typeof v !== "object") return `<span class="bdp-v">${esc(v === null ? "—" : v)}</span>`;
    const ents = Array.isArray(v) ? v.map((x, i) => [String(i + 1), x]) : Object.entries(v);
    if(!ents.length) return `<span class="bdp-v">—</span>`;
    return `<ul class="bdp-tree">${ents.map(([k, x]) => x && typeof x === "object"
      ? `<li><details${depth < 1 ? "" : ""}><summary>${esc(Array.isArray(v) ? "#" + k : words(k))}${Array.isArray(x) ? ` (${x.length})` : ""}</summary>${tree(x, depth + 1)}</details></li>`
      : `<li><b>${esc(Array.isArray(v) ? "#" + k : words(k))}:</b> ${tree(x, depth + 1)}</li>`).join("")}</ul>`;
  }
  function panel(p, st, meta){
    css(); meta = meta || {}; const g = (o, k) => k.split(".").reduce((x, y) => x == null ? x : x[y], o); let h = "";
    if(meta.head) h += `<p class="bdp-meta">${meta.head}</p>`;
    if(p){
      const b = p.building || {}, l = p.lot || {}, v = p.valuation || {}, as = p.assessment || {}, ol = p.openLien || {}, o = p.owner || {}, f = p.foreclosure || {}, li = p.listing || {}, t = p.tax || {}, s = p.sale || {};
      const ma = o.mailingAddress || {}, ap = as.totalMarketValue ?? as.totalAssessedValue;
      h += sec("Property", rowsHtml([["Type", [g(p, "general.propertyTypeCategory"), g(p, "general.propertyTypeDetail")].filter(Boolean).join(" / ")], ["Beds / baths", b.bedroomCount != null ? `${b.bedroomCount} bd / ${b.bathroomCount ?? "?"} ba` : ""],
        ["Living area", b.livingAreaSquareFeet ? `${Number(b.livingAreaSquareFeet).toLocaleString()} sq ft` : ""], ["Year built", b.yearBuilt], ["Stories", b.storyCount], ["Units", b.unitCount > 1 ? b.unitCount : ""],
        ["Garage", [b.garage, b.garageSquareFeet && `${b.garageSquareFeet} sq ft`, b.garageParkingSpaceCount && `${b.garageParkingSpaceCount} spaces`].filter(Boolean).join(", ")],
        ["Condition", b.buildingCondition], ["Construction", [b.constructionType, b.exteriorWalls, b.roofCover].filter(Boolean).join(", ")], ["Utilities", [b.waterService && "water " + b.waterService, b.sewer && "sewer " + b.sewer, b.heatingFuelType && "heat " + b.heatingFuelType].filter(Boolean).join(", ")],
        ["Features", b.features], ["Lot", [l.lotSizeSquareFeet && `${Number(l.lotSizeSquareFeet).toLocaleString()} sq ft`, l.lotSizeAcres && `${l.lotSizeAcres} ac`].filter(Boolean).join(" · ")], ["Zoning code", l.zoningCode],
        ["Vacant", g(p, "general.vacant")], ["APN", g(p, "ids.apn")], ["Legal", g(p, "legal.legalDescription")], ["Subdivision", g(p, "legal.subdivisionName")], ["School district", g(p, "general.schoolDistrict")],
        ["County", g(p, "address.county")], ["Map point", g(p, "address.latitude") != null ? `${g(p, "address.latitude")}, ${g(p, "address.longitude")}` : ""]]));
      h += sec("Value and equity", rowsHtml([["Est. value", v.estimatedValue != null ? `${pm(v.estimatedValue)}${v.priceRangeMin ? ` (range ${pm(v.priceRangeMin)}–${pm(v.priceRangeMax)})` : ""}${v.confidenceScore != null ? `, confidence ${v.confidenceScore}` : ""}${v.asOfDate ? `, as of ${pd(v.asOfDate)}` : ""}` : ""],
        ["County value", ap ? `${pm(ap)}${as.assessmentYear ? ` (${as.assessmentYear})` : ""}${as.landMarketValue != null ? `: land ${pm(as.landMarketValue)}, improvements ${pm(as.improvementMarketValue)}` : ""}` : ""],
        ["FMV (county ÷ 0.8)", ap ? pm(fmv(ap)) : ""], ["Equity", v.equityPercent != null ? `${v.equityPercent}%${v.equityCurrentEstimatedBalance != null ? ` (${pm(v.equityCurrentEstimatedBalance)})` : ""}` : ""], ["Loan-to-value", v.ltv != null ? `${v.ltv}%` : ""]]));
      const morts = (ol.mortgages || []).map((x, i) => `<li><b>${esc(x.lenderName || "Lender unknown")}</b>${x.lenderType ? ` (${esc(x.lenderType)})` : ""}: ${esc([x.loanType, x.financingType].filter(Boolean).join(", "))}, ${esc(pm(x.loanAmount))} recorded ${esc(pd(x.recordingDate))}${x.currentEstimatedBalance != null ? `, est. balance ${esc(pm(x.currentEstimatedBalance))}` : ""}${(x.currentEstimatedInterestRate ?? x.interestRate) != null ? `, est. rate ${esc(x.currentEstimatedInterestRate ?? x.interestRate)}%` : ""}${x.estimatedPaymentAmount ? `, est. payment ${esc(pm(x.estimatedPaymentAmount))}/mo` : ""}${x.dueDate ? `, due ${esc(pd(x.dueDate))}` : ""}${x.ltv != null ? `, LTV ${esc(x.ltv)}%` : ""}</li>`).join("");
      h += sec("Open loans", (rowsHtml([["Open liens", ol.totalOpenLienCount != null ? `${ol.totalOpenLienCount}${ol.totalOpenLienBalance != null ? `, total ${pm(ol.totalOpenLienBalance)}` : ""}` : ""], ["Free and clear", g(p, "quickLists.freeAndClear")]]) + (morts ? `<ul class="bdp-list">${morts}</ul>` : "")) || "");
      if(f && Object.keys(f).length) h += sec("Foreclosure", rowsHtml([["Status", f.status], ["Document", [f.documentType, f.documentNumber && "#" + f.documentNumber].filter(Boolean).join(" ")], ["Filed / recorded", [pd(f.filingDate), pd(f.recordingDate)].filter(Boolean).join(" / ")],
        ["Sale (auction)", [pd(f.auctionDate), f.auctionTime, f.auctionLocation, f.auctionCity].filter(Boolean).join(", ")], ["Foreclosing lender", f.currentLenderName], ["Trustee", [f.trusteeName, f.trusteePhone && fmtPhone(f.trusteePhone), f.trusteeAddress].filter(Boolean).join(", ")],
        ["Trustee sale #", f.trusteeSaleNumber], ["Borrower", f.borrowerName], ["Default amount", pm(f.defaultAmount)], ["Opening bid", pm(f.openingBid)]]));
      h += sec("Owner", rowsHtml([["Owner", o.fullName], ["Type", o.ownerStatusType], ["Lives there", o.ownerOccupied === true ? "Yes" : o.ownerOccupied === false ? "No (absentee)" : ""],
        ["Mailing", [ma.street, ma.city, [ma.state, ma.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ")], ["Owned since", pd(o.ownershipStartDate)], ["Years there", o.lengthOfResidenceYears],
        ["Other properties", p.propertyOwnerProfile && p.propertyOwnerProfile.propertiesCount ? `${p.propertyOwnerProfile.propertiesCount} owned, est. ${pm(p.propertyOwnerProfile.propertiesTotalEstimatedValue)} value, ${pm(p.propertyOwnerProfile.propertiesTotalEquity)} equity, ${p.propertyOwnerProfile.mortgagesCount ?? "?"} mortgages (${pm(p.propertyOwnerProfile.mortgagesTotalBalance)})` : ""]]));
      const deeds = (p.deedHistory || []).map(x => `<li>${esc(pd(x.saleDate || x.recordingDate))}: ${esc(x.documentType || "Deed")}${x.salePrice ? ` ${esc(pm(x.salePrice))}` : ""}, ${esc((x.sellers || []).join(" & "))} → ${esc((x.buyers || []).join(" & "))}${x.documentNumber ? ` (doc ${esc(x.documentNumber)})` : ""}</li>`).join("");
      const mhist = (p.mortgageHistory || []).map(x => `<li>${esc(pd(x.recordingDate))}: ${esc(x.lenderName || "")} ${esc(pm(x.loanAmount))} ${esc(x.loanType || "")}${x.interestRate ? ` at ${esc(x.interestRate)}%` : ""}${x.dueDate ? `, due ${esc(pd(x.dueDate))}` : ""}</li>`).join("");
      h += sec("Sales and deeds", rowsHtml([["Last sale", s.lastSale ? `${pd(s.lastSale.saleDate)} ${s.lastSale.price ? pm(s.lastSale.price) : ""} ${s.lastSale.documentType || ""}`.trim() : ""],
        ["Prior sale", s.priorSale ? `${pd(s.priorSale.saleDate)} ${pm(s.priorSale.price)}${s.priorSale.salePriceIsEstimated ? " (estimated)" : ""}` : ""]]) + (deeds ? `<p class="bdp-sub">Deed history</p><ul class="bdp-list">${deeds}</ul>` : "") + (mhist ? `<p class="bdp-sub">Older loans</p><ul class="bdp-list">${mhist}</ul>` : ""));
      if(li && li.status) h += sec("Listing", rowsHtml([["Status", [li.status, li.statusCategory && li.statusCategory !== li.status ? li.statusCategory : ""].filter(Boolean).join(", ")], ["Price", pm(li.price)], ["Days on market", li.daysOnMarket],
        ["Listed", pd(li.originalListingDate)], ["Price range", li.maxListPrice ? `${pm(li.minListPrice)}–${pm(li.maxListPrice)}` : ""], ["Agent", (li.agents || []).map(a => [a.name, fmtPhone(a.primaryPhoneNumber || a.officePhoneNumber)].filter(Boolean).join(" ")).join("; ")],
        ["Brokerage", li.brokerage ? [li.brokerage.name, fmtPhone(li.brokerage.phoneNumber)].filter(Boolean).join(" ") : ""], ["MLS #", li.listingNumber]]) + (/^https:\/\//.test(li.listingUrl || "") ? `<p><a href="${esc(li.listingUrl)}" target="_blank" rel="noopener">Listing ↗</a></p>` : ""));
      const th = ((li && li.taxes) || []).filter(x => x.amount).slice(0, 6).map(x => `${x.year} ${pm(x.amount)}`).join(" · ");
      h += sec("Taxes", rowsHtml([["Property tax", t.taxAmount ? `${pm(t.taxAmount)}${t.taxYear ? ` (${t.taxYear})` : ""}` : ""], ["Exemptions", t.taxExemptions], ["History", th], ["Tax default", g(p, "quickLists.taxDefault")]]));
      const fl = Object.entries(p.quickLists || {}).filter(([, x]) => x === true).map(([k]) => words(k));
      if(fl.length) h += sec("BatchData flags", `<p class="bdp-flags">${fl.map(x => `<span>${esc(x)}</span>`).join("")}</p>`);
    }
    if(st){
      const ps = persons(st);
      h += sec("People and contacts (skip trace)", ps.length ? ps.map(x => `<div class="bdp-person"><b>${esc(x.name || "Unnamed")}</b>${x.owner ? " · owner" : ""}${x.age ? ` · age ${esc(x.age)}` : ""}${x.deceased ? ` · <span class="bdp-warn">listed as deceased</span>` : ""}${x.litigator ? ` · <span class="bdp-warn">TCPA litigator: mail only</span>` : ""}
        ${x.phones.length ? `<div>${x.phones.map(ph => `<span class="bdp-ph${ph.dnc || ph.tcpa ? " no" : ""}">${esc(ph.number)}${ph.type ? ` ${esc(ph.type)}` : ""}${ph.dnc ? " · DNC" : ""}${ph.tcpa ? " · TCPA" : ""}${ph.reachable === false ? " · unreachable" : ""}</span>`).join("")}</div>` : ""}
        ${x.emails.length ? `<div>${x.emails.map(em => `<span class="bdp-ph">${esc(em)}</span>`).join("")}</div>` : ""}${x.mailing ? `<div class="bdp-sub">Mailing: ${esc(x.mailing)}</div>` : ""}${x.relatives.length ? `<div class="bdp-sub">Relatives: ${esc(x.relatives.slice(0, 6).join(", "))}</div>` : ""}</div>`).join("")
        + `<p class="bdp-sub">Call or text only with recorded consent. DNC/TCPA numbers are marked.</p>` : `<p class="bdp-sub">No people came back.</p>`);
    }
    if(p) h += `<details class="bdp-all"><summary>Everything BatchData returned (property)</summary>${tree(p, 0)}</details>`;
    if(st) h += `<details class="bdp-all"><summary>Everything BatchData returned (skip trace)</summary>${tree(st, 0)}</details>`;
    if(!p && !st) h += `<p class="bdp-sub">Nothing from BatchData is saved for this property yet.</p>`;
    return h;
  }
  const PANEL_CSS = `.bdp-meta{font-size:12px;color:var(--muted,#666);margin:0 0 6px}.bdp-sec{margin:8px 0 10px}.bdp-sec h4{margin:0 0 4px;font-size:13px}
.bdp-dl{display:grid;grid-template-columns:minmax(110px,max-content) 1fr;gap:2px 10px;margin:0;font-size:13px}.bdp-dl dt{color:var(--muted,#666)}.bdp-dl dd{margin:0;overflow-wrap:anywhere}
.bdp-list{margin:4px 0;padding-left:18px;font-size:13px}.bdp-sub{font-size:12px;color:var(--muted,#666);margin:4px 0}.bdp-flags span,.bdp-ph{display:inline-block;margin:2px 4px 2px 0;padding:1px 7px;border-radius:10px;font-size:12px;background:rgba(127,127,127,.14)}
.bdp-ph.no{text-decoration:line-through;opacity:.7}.bdp-warn{color:#b3261e;font-weight:600}.bdp-person{margin:6px 0;font-size:13px}.bdp-all{margin-top:8px;font-size:12px}.bdp-all>summary{cursor:pointer;font-weight:600}
.bdp-tree{list-style:none;margin:2px 0;padding-left:14px;border-left:1px solid rgba(127,127,127,.25)}.bdp-tree summary{cursor:pointer}.bdp-v{overflow-wrap:anywhere}`;
  function css(){ if(document.getElementById("bdp-css")) return; const s = document.createElement("style"); s.id = "bdp-css"; s.textContent = PANEL_CSS; document.head.appendChild(s); }
  // A scheduled search without the Cloudflare connection leaves its answers in the dashboard's own db (collection "bdraw");
  // the dashboard moves them into bd_raw when it opens (mount() calls this), then deletes its copies.
  async function flushLocal(db, m){
    if(!db || !m) return 0; let n = 0, snap;
    try{ snap = await db.collection("bdraw").limit(100).get(); }catch(_){ return 0; }
    for(const d of (snap.docs || [])){ const x = d.data() || {};
      try{ const body = typeof x.payload === "string" ? x.payload : JSON.stringify(x.payload ?? null); if(!x.addr_key || body === "null") continue;
        await bq(m, "INSERT OR REPLACE INTO bd_raw (id, addr_key, kind, tool, app, fetched_at, address, city, state, zip, payload, bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [`${x.kind || "property"}|${x.addr_key}|${x.fetched_at || ""}`, x.addr_key, x.kind || "property", x.tool || "", x.app || "", x.fetched_at || new Date().toISOString(), x.address || "", x.city || "", x.state || "", x.zip || "", body, body.length]);
        await db.doc("bdraw/" + d.id).delete(); n++; }catch(_){ } }
    return n;
  }
  const bd = {key:bdKey, latest, save, saveProps, lookup, skip, persons, summary, panel, css, fmtPhone, parse:bdParse, addrOfProp, flushLocal};
  return { mount, md, splitReply, fmv, FMV_RATIO, saveAppraised, bd };
})();
