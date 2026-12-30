// Two-step cash-offer intake (Dec 29, 2026). Harvey: the homepage form was "a little too demanding"; visitors should
// feel welcomed, not overwhelmed.
//  Step 1, homepage (POST /api/lead in src/worker.js): name, phone, email, property address, consent. The lead is saved
//          with its HL- reference and a private finish_token, and the browser goes straight to /finish?t=<token>.
//  Step 2, /finish (finish.html + js/finish.js), through these routes:
//    GET  /api/lead/<token>               what the page needs to greet the visitor (first name, ref, address, saved answers)
//    POST /api/lead/<token>/details       the rest of the old form (type, condition, timeline, referrer, how heard, details)
//    POST /api/lead/<token>/photo         one photo (optional, up to MAX_PHOTOS), kept in D1 table lead_photos
//    POST /api/lead/<token>/photos/send   emails the photos not yet sent to Harvey's Gmail (Email Service binding EMAIL)
//  The hourly "Website leads" task emails each lead a confirmation with the finish link (so they can finish later),
//  and copies step 2 to the Deal Desk (leads.step2_at > step2_synced_at). The Worker's cron (every 20 minutes) sends
//  any photos left unsent, e.g. when the visitor closed the page right after uploading.
// All POSTs here are new business and refused during Shabbat (NEW_BUSINESS in src/worker.js).

import { referrerFromLead, recordReferral } from "./affiliates.js";

const MAX_PHOTOS = 12;
const MAX_PHOTO_BYTES = 1_450_000; // after the browser's resize; base64 must stay under D1's row limit
const PHOTO_TYPES = /^image\/(jpeg|png|webp|heic|heif|gif)$/;
const EMAIL_BATCH_BYTES = 15_000_000; // raw bytes per email (base64 adds a third; the message limit is 25 MiB)
const TOKEN_DAYS = 60;
const PHOTO_TO_DEFAULT = "houselotandland+photos@gmail.com";
const PHOTO_FROM = { email: "photos@houselotandland.org", name: "House Lot & Land Website" };

const TYPES = { "single-family": "Single Family Home", "multi-family": "Multi-Family", condo: "Condo/Townhouse", land: "Land/Lot", commercial: "Commercial", other: "Other" };
const CONDITIONS = { excellent: "Excellent", good: "Good", fair: "Fair", poor: "Poor", distressed: "Distressed" };
const TIMELINES = { asap: "ASAP (within 30 days)", "1-3-months": "1-3 months", "3-6-months": "3-6 months", "6-plus-months": "6+ months" };

export function newFinishToken() {
  const a = "abcdefghijkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(28));
  return Array.from(b, (x) => a[x % a.length]).join("");
}
export function finishUrl(token, lang) {
  return `https://houselotandland.org/finish?t=${token}${lang === "es" ? "&lang=es" : ""}`;
}

export async function handleFinishApi(request, env, ctx, token, action, helpers) {
  const { json, clean, HEARD_FROM, MAX_LEN } = helpers;
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (!/^[a-z2-9]{20,40}$/.test(token)) return json({ ok: false, message: "This link isn't valid." }, 404, request);
  const lead = await env.DB.prepare("SELECT * FROM leads WHERE finish_token = ?").bind(token).first();
  const es = (lead && lead.lang === "es");
  if (!lead || Date.now() - Date.parse(lead.created_at) > TOKEN_DAYS * 864e5)
    return json({ ok: false, expired: !!lead, message: lead ? (es ? "Este enlace ya venció. Llámenos al 214-702-1519." : "This link has expired. Please call us at 214-702-1519.") : "This link isn't valid." }, 404, request);

  if (!action && request.method === "GET") {
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM lead_photos WHERE lead_id = ?").bind(lead.id).first()).n;
    const heard = lead.heard_from || "";
    return json({
      ok: true, ref: lead.ref, first: firstName(lead.name), address: lead.property_address, lang: lead.lang || "en",
      done: !!lead.step2_at, photos: n, maxPhotos: MAX_PHOTOS,
      saved: lead.step2_at ? {
        "property-type": keyOf(TYPES, lead.property_type), "property-condition": keyOf(CONDITIONS, lead.property_condition),
        timeline: keyOf(TIMELINES, lead.timeline), referrer: lead.referrer_type === "affiliate" ? lead.referrer_id : lead.referrer_type === "other" ? "other" : "none",
        referrer_other: lead.referrer_type === "other" ? lead.referrer_name : "",
        heard_from: heard.startsWith("Other") ? "other" : keyOf(HEARD_FROM, heard), heard_other: heard.startsWith("Other: ") ? heard.slice(7) : "",
        "property-details": stepDetails(lead.details),
      } : null,
    }, 200, request, { "cache-control": "no-store" });
  }
  if (request.method !== "POST") return json({ ok: false, message: "Method not allowed" }, 405, request);

  if (action === "details") {
    let b; try { b = await request.json(); } catch { return json({ ok: false, message: "Could not read the form. Please try again." }, 400, request); }
    if (clean(b.hll_hp)) return json({ ok: true }, 200, request);
    const type = TYPES[clean(b["property-type"], 30)], cond = CONDITIONS[clean(b["property-condition"], 30)], tl = TIMELINES[clean(b.timeline, 30)];
    const bad = !type ? (es ? "Elija el tipo de propiedad." : "Please choose the property type.")
      : !cond ? (es ? "Elija la condición de la propiedad." : "Please choose the property's condition.")
      : !tl ? (es ? "Díganos cuándo necesita vender." : "Please tell us when you need to sell.")
      : !clean(b.referrer, 60) ? (es ? "Díganos quién le recomendó, o elija \"Nadie me recomendó\"." : "Please tell us who referred you, or choose \"No one referred me\".") : "";
    if (bad) return json({ ok: false, message: bad }, 400, request);
    const referrer = await referrerFromLead(env.DB, b, es);
    if (referrer && referrer.error) return json({ ok: false, message: referrer.error }, 400, request);
    const hv = clean(b.heard_from, 30), heardFrom = hv === "other" ? (clean(b.heard_other, 120) ? "Other: " + clean(b.heard_other, 120) : "Other") : (HEARD_FROM[hv] || "");
    const typed = clean(b["property-details"], MAX_LEN.details);
    const details = [typed, heardFrom && `Heard about us: ${heardFrom}`, referrer && `Referred by: ${referrer.name}${referrer.type === "affiliate" ? " (affiliate)" : " (not an affiliate)"}`]
      .filter(Boolean).join("\n\n").slice(0, MAX_LEN.details + 200);
    const now = new Date().toISOString();
    await env.DB.prepare(`UPDATE leads SET property_type = ?, property_condition = ?, timeline = ?, details = ?, heard_from = ?,
        referrer_type = ?, referrer_id = ?, referrer_name = ?, step2_at = ? WHERE id = ?`)
      .bind(type, cond, tl, details, heardFrom || null, referrer ? referrer.type : null, referrer ? referrer.id : null, referrer ? referrer.name : null, now, lead.id).run();
    // A referral is recorded once per lead (the first time a referrer is named).
    if (referrer && !lead.referrer_type && lead.status !== "test") await recordReferral(env.DB, referrer, { id: lead.id, ref: lead.ref, name: lead.name, phone: lead.phone, property_address: lead.property_address });
    return json({ ok: true, ref: lead.ref }, 200, request);
  }

  if (action === "photo") {
    let fd; try { fd = await request.formData(); } catch { return json({ ok: false, message: es ? "No pudimos leer la foto." : "We couldn't read that photo." }, 400, request); }
    if (clean(fd.get("hll_hp"))) return json({ ok: true }, 200, request);
    const f = fd.get("photo");
    if (!f || typeof f === "string") return json({ ok: false, message: es ? "Elija una foto." : "Please choose a photo." }, 400, request);
    if (!PHOTO_TYPES.test(f.type || "")) return json({ ok: false, message: es ? "Solo se aceptan fotos (JPG o PNG)." : "Only photos (JPG or PNG) can be added." }, 400, request);
    if (f.size > MAX_PHOTO_BYTES) return json({ ok: false, message: es ? "Esa foto es demasiado grande." : "That photo is too large." }, 413, request);
    const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM lead_photos WHERE lead_id = ?").bind(lead.id).first()).n;
    if (n >= MAX_PHOTOS) return json({ ok: false, message: es ? `Puede enviar hasta ${MAX_PHOTOS} fotos.` : `You can send up to ${MAX_PHOTOS} photos.` }, 400, request);
    const buf = new Uint8Array(await f.arrayBuffer());
    const id = "ph_" + crypto.randomUUID(), name = safeName(f.name, n + 1, f.type);
    await env.DB.prepare("INSERT INTO lead_photos (id, lead_id, ref, created_at, name, type, bytes, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, lead.id, lead.ref, new Date().toISOString(), name, f.type, buf.length, b64(buf)).run();
    // A later visit that only adds photos bumps step2_at so the hourly task notes the new count on the Deal Desk.
    await env.DB.prepare("UPDATE leads SET photos = ?, step2_at = CASE WHEN step2_at IS NULL THEN NULL ELSE ? END WHERE id = ?").bind(n + 1, new Date().toISOString(), lead.id).run();
    return json({ ok: true, count: n + 1 }, 200, request);
  }

  if (action === "photos/send") {
    // Answer right away; the email goes out in the background (the cron retries anything that fails).
    ctx.waitUntil(sendLeadPhotos(env, lead).catch((e) => console.log("photo email", e && e.message)));
    return json({ ok: true }, 200, request);
  }
  return json({ ok: false, message: "Not found" }, 404, request);
}

// Emails a lead's unsent photos to Harvey, as few messages as the size limit allows. Returns how many were sent.
export async function sendLeadPhotos(env, lead) {
  if (!env.EMAIL) return 0;
  const rows = (await env.DB.prepare("SELECT id, name, type, bytes FROM lead_photos WHERE lead_id = ? AND emailed_at IS NULL ORDER BY created_at").bind(lead.id).all()).results;
  if (!rows.length) return 0;
  const total = (await env.DB.prepare("SELECT COUNT(*) AS n FROM lead_photos WHERE lead_id = ?").bind(lead.id).first()).n;
  const batches = []; let cur = [], size = 0;
  for (const r of rows) { if (cur.length && size + r.bytes > EMAIL_BATCH_BYTES) { batches.push(cur); cur = []; size = 0; } cur.push(r); size += r.bytes; }
  if (cur.length) batches.push(cur);
  let sent = 0;
  for (const [i, batch] of batches.entries()) {
    const ids = batch.map((r) => r.id);
    const data = (await env.DB.prepare(`SELECT id, data FROM lead_photos WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results;
    const byId = Object.fromEntries(data.map((d) => [d.id, d.data]));
    const part = batches.length > 1 ? ` (${i + 1} of ${batches.length})` : "";
    const street = String(lead.property_address || "").split(",")[0] || "property";
    try {
      await env.EMAIL.send({
        from: PHOTO_FROM, to: env.PHOTO_TO || PHOTO_TO_DEFAULT,
        replyTo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email || "") ? lead.email : undefined,
        subject: `${lead.status === "test" ? "TEST " : ""}Photos: ${street} (Ref ${lead.ref}), ${batch.length} photo${batch.length === 1 ? "" : "s"}${part}`,
        text: [
          `Photos sent from the website intake page for Ref ${lead.ref}.`, "",
          `Name: ${lead.name}`, `Phone: ${lead.phone}`, `Email: ${lead.email}`, `Property: ${lead.property_address}`,
          ...(lead.property_type ? [`Type: ${lead.property_type}`] : []),
          ...(lead.property_condition ? [`Condition: ${lead.property_condition}`] : []),
          ...(lead.timeline ? [`Timeline: ${lead.timeline}`] : []),
          ...(lead.step2_at || lead.heard_from ? [`Heard about us: ${lead.heard_from || "(not answered)"}`] : []),
          ...(lead.step2_at || lead.referrer_type ? [`Referred by: ${lead.referrer_type ? `${lead.referrer_name}${lead.referrer_type === "affiliate" ? " (affiliate)" : " (not an affiliate)"}` : "No one"}`] : []),
          ...(stepDetails(lead.details).trim() ? ["", "Anything else we should know:", stepDetails(lead.details).trim()] : []),
          "", `${batch.length} photo${batch.length === 1 ? "" : "s"} attached${part}; ${total} on file for this lead.`,
          "Reply to this email to answer the seller.",
        ].join("\n"),
        attachments: batch.map((r) => ({ content: unb64(byId[r.id]), filename: r.name, type: r.type, disposition: "attachment" })),
      });
      await env.DB.prepare(`UPDATE lead_photos SET emailed_at = ?, email_error = NULL WHERE id IN (${ids.map(() => "?").join(",")})`).bind(new Date().toISOString(), ...ids).run();
      sent += batch.length;
    } catch (e) {
      const msg = String((e && (e.code || e.message)) || e).slice(0, 300);
      await env.DB.prepare(`UPDATE lead_photos SET tries = tries + 1, email_error = ? WHERE id IN (${ids.map(() => "?").join(",")})`).bind(msg, ...ids).run();
    }
  }
  return sent;
}

// Cron: photos still unsent 10+ minutes after upload (visitor left before the page asked for the email, or a send failed,
// e.g. before Email Service was set up). Retried every run for 14 days; tries/email_error show what went wrong.
export async function sendPendingPhotos(env) {
  if (!env.EMAIL) return;
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString(), floor = new Date(Date.now() - 14 * 864e5).toISOString();
  const leads = (await env.DB.prepare(`SELECT DISTINCT l.* FROM lead_photos p JOIN leads l ON l.id = p.lead_id
    WHERE p.emailed_at IS NULL AND p.created_at < ? AND p.created_at > ? LIMIT 20`).bind(since, floor).all()).results;
  for (const lead of leads) await sendLeadPhotos(env, lead);
}

function firstName(n) { return String(n || "").trim().split(/\s+/)[0] || ""; }
function keyOf(map, label) { return Object.keys(map).find((k) => map[k] === label) || ""; }
function stepDetails(d) { return String(d || "").split("\n\n").filter((p) => !/^(Heard about us|Referred by): /.test(p)).join("\n\n"); }
function safeName(n, i, type) {
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/gif": "gif" }[type] || "jpg";
  const base = String(n || "").replace(/\.[^.]*$/, "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "photo";
  return `${String(i).padStart(2, "0")}-${base}.${ext}`;
}
function unb64(s) {
  const bin = atob(s), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
function b64(u8) {
  let s = ""; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
