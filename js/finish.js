/* Step 2 of the cash-offer intake (finish.html). Dec 29, 2026.
 * Reads the lead with its private token (?t=), asks for the rest of the old homepage form, and takes optional photos.
 * Photos are resized here (longest side 1600 px, JPEG) before upload, then the Worker emails them to Harvey's Gmail.
 * API: GET /api/lead/<t>, POST /api/lead/<t>/details, POST /api/lead/<t>/photo (one per call), POST /api/lead/<t>/photos/send.
 */
(function () {
  var T = function (s) { return window.hllT ? window.hllT(s) : s; };
  var LANG = function () { return window.hllLang ? window.hllLang() : "en"; };
  var $ = function (id) { return document.getElementById(id); };
  var token = (new URLSearchParams(location.search).get("t") || "").trim();
  var MAX = 12, MAX_BYTES = 1400000;
  var info = null, picks = []; // {file, url, status: "ready" | "sending" | "sent" | "failed", el}

  function show(id) {
    ["fx-loading", "fx-bad", "fx-form-card", "fx-done"].forEach(function (x) { $(x).hidden = x !== id; });
    window.scrollTo(0, 0);
  }
  function bad(msg) { $("fx-bad-msg").textContent = msg; show("fx-bad"); }

  // Text that includes the visitor's name or reference is set here, and again after a language switch.
  function render() {
    if (!info) return;
    var es = LANG() === "es", first = info.first || "";
    document.querySelectorAll("[data-greet]").forEach(function (el) {
      el.textContent = first ? (es ? "¡Gracias, " + first + "!" : "Thank you, " + first + "!") : (es ? "¡Gracias!" : "Thank you!");
    });
    document.querySelectorAll("[data-ref]").forEach(function (el) { el.textContent = info.ref; });
    document.querySelectorAll("[data-addr]").forEach(function (el) { el.textContent = info.address || ""; });
    var left = MAX - (info.photos || 0), note = $("fx-photo-note");
    if (info.photos) {
      note.hidden = false;
      note.textContent = es ? "Ya recibimos " + info.photos + " foto(s). Puede agregar " + Math.max(0, left) + " más."
        : "We already have " + info.photos + " photo(s) from you. You can add " + Math.max(0, left) + " more.";
    }
    if (info.done) {
      $("fx-submit").innerHTML = '<i class="fas fa-paper-plane"></i> ' + (es ? "Guardar cambios" : "Save my changes");
    }
  }
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("[data-lang-toggle]")) setTimeout(render, 0);
  });

  // "Who referred you?": affiliates from the back office, then "Other" + a name (same as the old homepage form).
  var refSel = $("referrer"), refGrp = $("referrer-other-group"), refOther = $("referrer-other");
  var syncRef = function () { var on = refSel.value === "other"; refGrp.hidden = !on; refGrp.style.display = on ? "" : "none"; refOther.required = on; if (!on) refOther.value = ""; };
  refSel.addEventListener("change", syncRef);
  var affiliates = fetch("/api/affiliates").then(function (r) { return r.json(); }).then(function (j) {
    var list = (j && j.affiliates) || [], otherOpt = refSel.querySelector('option[value="other"]');
    list.forEach(function (a) { var o = document.createElement("option"); o.value = a.id; o.textContent = a.name; refSel.insertBefore(o, otherOpt); });
  }).catch(function () {});
  syncRef();
  var heardSel = $("heard-from"), heardGrp = $("heard-other-group"), heardOther = $("heard-other");
  var syncHeard = function () { var on = heardSel.value === "other"; heardGrp.hidden = !on; heardGrp.style.display = on ? "" : "none"; if (!on) heardOther.value = ""; };
  heardSel.addEventListener("change", syncHeard);
  syncHeard();

  // Wait for the page (and the language switch in js/i18n.js) to be ready before writing any text.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load); else load();
  function load() {
  if (!/^[a-z2-9]{20,40}$/.test(token)) { bad(T("This link isn't valid.")); return; }
  fetch("/api/lead/" + token, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !j.ok) { bad((j && j.message) || T("This link isn't valid.")); return; }
    info = j;
    if (j.saved) affiliates.then(function () {
      var f = $("details-form");
      Object.keys(j.saved).forEach(function (k) { var el = f.elements[k]; if (el && j.saved[k] != null) el.value = j.saved[k]; });
      syncRef(); syncHeard();
      if (j.saved.referrer_other) refOther.value = j.saved.referrer_other;
      if (j.saved.heard_other) heardOther.value = j.saved.heard_other;
    });
    render();
    show("fx-form-card");
  }).catch(function () { bad(T("Network error. Please call us at 214-702-1519 or try again later.")); });
  }

  // ---- photos ----
  $("photo-input").addEventListener("change", function (e) {
    var room = MAX - (info ? info.photos || 0 : 0) - picks.filter(function (p) { return p.status !== "removed"; }).length;
    Array.prototype.slice.call(e.target.files || []).forEach(function (file) {
      if (!/^image\//.test(file.type) && !/\.(heic|heif)$/i.test(file.name)) return;
      if (room <= 0) return;
      room--;
      var p = { file: file, url: URL.createObjectURL(file), status: "ready" };
      var el = document.createElement("div"); el.className = "fx-thumb";
      var img = document.createElement("img"); img.alt = ""; img.src = p.url; img.onerror = function () { el.classList.add("noimg"); };
      var x = document.createElement("button"); x.type = "button"; x.className = "fx-x"; x.setAttribute("aria-label", T("Remove photo")); x.innerHTML = "&times;";
      x.onclick = function () { if (p.status === "sending" || p.status === "sent") return; p.status = "removed"; el.remove(); };
      var st = document.createElement("span"); st.className = "fx-st";
      el.appendChild(img); el.appendChild(x); el.appendChild(st);
      $("fx-thumbs").appendChild(el); p.el = el; picks.push(p);
    });
    if (room <= 0) { var n = $("fx-photo-note"); n.hidden = false; n.textContent = T("That's the most photos we can take on this page."); }
    e.target.value = "";
  });

  function shrink(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          var q = 0.82;
          var tryBlob = function () {
            c.toBlob(function (b) {
              if (b && b.size > MAX_BYTES && q > 0.5) { q -= 0.12; tryBlob(); return; }
              URL.revokeObjectURL(url);
              resolve(b && b.size <= MAX_BYTES ? new File([b], (file.name || "photo").replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" }) : null);
            }, "image/jpeg", q);
          };
          tryBlob();
        } catch (e) { URL.revokeObjectURL(url); resolve(file.size <= MAX_BYTES ? file : null); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file.size <= MAX_BYTES && /^image\/(jpeg|png|webp|gif)$/.test(file.type) ? file : null); };
      img.src = url;
    });
  }

  function post(path, body, isJson) {
    return fetch("/api/lead/" + token + path, isJson
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { method: "POST", body: body }).then(function (r) { return r.json().catch(function () { return { ok: false }; }); });
  }

  // ---- submit ----
  $("details-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target;
    if (!f.reportValidity()) return;
    var btn = $("fx-submit"), prog = $("fx-progress");
    var fd = new FormData(f), data = { lang: LANG() };
    fd.forEach(function (v, k) { data[k] = v; });
    btn.disabled = true; prog.textContent = T("Saving…");
    post("/details", data, true).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.message) || T("There was an error. Please try again."));
      var todo = picks.filter(function (p) { return p.status === "ready" || p.status === "failed"; }), i = 0, sent = 0, failed = 0;
      var next = function () {
        if (i >= todo.length) return Promise.resolve();
        var p = todo[i++];
        p.status = "sending"; p.el.classList.add("sending");
        prog.textContent = (LANG() === "es" ? "Enviando foto " : "Sending photo ") + i + (LANG() === "es" ? " de " : " of ") + todo.length + "…";
        return shrink(p.file).then(function (small) {
          if (!small) throw new Error("unreadable");
          var b = new FormData(); b.append("photo", small, small.name); b.append("hll_hp", fd.get("hll_hp") || "");
          return post("/photo", b, false);
        }).then(function (res) {
          if (!res || !res.ok) throw new Error((res && res.message) || "");
          p.status = "sent"; p.el.classList.remove("sending"); p.el.classList.add("sent"); sent++;
        }).catch(function () {
          p.status = "failed"; p.el.classList.remove("sending"); p.el.classList.add("failed"); failed++;
        }).then(next);
      };
      return next().then(function () {
        if (sent) post("/photos/send", {}, true);
        if (failed) {
          btn.disabled = false;
          prog.textContent = LANG() === "es"
            ? "Sus datos se guardaron, pero " + failed + " foto(s) no se pudieron enviar (marcadas en rojo). Pruebe otra foto o toque Enviar de nuevo."
            : "Your details are saved, but " + failed + " photo(s) couldn't be sent (marked in red). Try a different photo or tap Send again.";
          return;
        }
        render(); show("fx-done");
      });
    }).catch(function (err) {
      btn.disabled = false;
      prog.textContent = err && err.message ? err.message : T("Network error. Please call us at 214-702-1519 or try again later.");
    });
  });
})();
