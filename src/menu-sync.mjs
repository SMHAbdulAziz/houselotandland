// Writes the menu from src/menu.js into every static page. Run: node src/menu-sync.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const { menuItems, siteHeader } = await import("data:text/javascript," + encodeURIComponent(readFileSync(new URL("menu.js", import.meta.url), "utf8")));
const root = new URL("../", import.meta.url);
for (const f of readdirSync(root).filter((x) => x.endsWith(".html"))) {
  const s = readFileSync(new URL(f, root), "utf8");
  let items = menuItems(); if (f === "index.html") items = items.replaceAll('href="/#', 'href="#'); // stay on the page
  let t = s.replace(/(<ul class="nav-list">)[\s\S]*?(<\/ul>)/, (_, a, b) => `${a}\n${items}\n${b}`);
  t = t.replace(/<!-- menu -->[\s\S]*?<!-- \/menu -->/, () => `<!-- menu -->${siteHeader()}<!-- /menu -->`);
  const has = /nav-list|<!-- menu -->/.test(t);
  if (t !== s) writeFileSync(new URL(f, root), t);
  console.log(f, !has ? "no menu" : t !== s ? "updated" : "ok");
}
