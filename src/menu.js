// The site menu, in one place. Every public page shows the same links in the same order as the homepage (Harvey, Dec 29, 2026).
//  - Pages made by the Worker (offer, find, sign, order) use siteHeader(). The blog uses menuItems().
//  - Static pages: after changing MENU run `node src/menu-sync.mjs`, which rewrites the list in every *.html file.
// The back office keeps its own menu.
export const MENU = [
  ["/#home", "Home", "Inicio"], ["/#services", "Services", "Servicios"], ["/funding.html", "Investor Funding", "Inversionistas"],
  ["/#how-it-works", "How It Works", "Cómo Funciona"], ["/blog", "Blog", "Blog"], ["/#faq", "FAQ", "Preguntas"],
  ["/#contact", "Contact", "Contacto"], ["/find", "Find My Offer", "Ver Mi Oferta"],
];
export const menuItems = () => MENU.map(([u, t]) => `<li class="nav-item"><a href="${u}" class="nav-link">${t}</a></li>`).join("\n");

const CSS = `.sm{position:sticky;top:0;z-index:900;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.12);font:500 15px/1.4 Inter,system-ui,sans-serif}
.sm *{box-sizing:border-box}.sm-in{max-width:1200px;height:70px;margin:0 auto;padding:0 14px;display:flex;align-items:center;gap:12px;position:relative}
.sm-logo{flex:none;width:136px;height:66px;overflow:hidden;display:block}.sm-logo img{display:block;width:136px;height:66px;object-fit:cover;background:none;padding:0;max-width:none}
.sm ul{list-style:none;margin:0 auto;padding:0;display:flex;gap:4px}.sm li{margin:0}.sm li a{display:block;padding:8px 9px;color:#1f2937;text-decoration:none;white-space:nowrap}.sm li a:hover{color:#2563eb}
.sm-tel{color:#2563eb;font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap}
.sm-lang{background:#2563eb;color:#fff;font-size:14px;font-weight:600;text-decoration:none;border-radius:999px;padding:7px 14px}
.sm-btn{display:none;width:44px;height:44px;border:0;background:none;cursor:pointer;padding:10px;color:#1f2937}
.sm a:focus-visible,.sm-btn:focus-visible{outline:3px solid #93c5fd;outline-offset:2px}
@media(max-width:1140px){.sm-btn{display:block}.sm-tel{margin-left:auto}.sm ul{display:none;position:absolute;top:70px;left:0;right:0;flex-direction:column;background:#fff;padding:14px 24px 20px;box-shadow:0 12px 20px -8px rgba(0,0,0,.25);max-height:calc(100vh - 70px);overflow:auto}.sm.open ul{display:flex}.sm li a{padding:11px 6px;font-size:16px}}
@media(max-width:420px){.sm-in{gap:6px;padding:0 6px}.sm-lang{padding:7px 11px;font-size:13px}.sm-tel{font-size:12px}}
@media print{.sm{display:none}}`;

// langHref: link that switches the page's language (only on pages that have both).
export function siteHeader(lang = "en", langHref = "") {
  const es = lang === "es", i = es ? 2 : 1;
  return `<style>${CSS}</style><div class="sm" role="banner"><nav class="sm-in" aria-label="${es ? "Menú" : "Menu"}"><a class="sm-logo" href="/"><img src="/images/Menu-Logo.png" alt="House Lot &amp; Land Sales Co. LLC"></a>
<ul id="sm-list">${MENU.map((m) => `<li><a href="${m[0]}">${m[i]}</a></li>`).join("")}</ul><a class="sm-tel" href="tel:+12147021519">214-702-1519</a>${langHref ? `<a class="sm-lang" href="${langHref}">${es ? "English" : "Español"}</a>` : ""}
<button type="button" class="sm-btn" aria-controls="sm-list" aria-expanded="false" aria-label="${es ? "Abrir el menú" : "Open the menu"}" onclick="this.setAttribute('aria-expanded',this.closest('.sm').classList.toggle('open'))"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button></nav></div>`;
}
