// Blog: /blog, /blog/<slug>, /blog/feed.xml, /blog/sitemap.xml.
// Release is by the clock: a post shows only when it is approved and its time (9 AM, 12 PM or 3 PM Dallas time) has passed.
// There is no job that can fail or run late. Posts come from src/blog/week-*.md through src/blog/build.py.
import { POSTS } from "./posts.js";
import { menuItems } from "../menu.js";

const SITE = "https://houselotandland.org", TZ = "America/Chicago", PER_PAGE = 12;
const TOPICS = {
  selling: ["Selling a house", "fa-house"], land: ["Land & lots", "fa-map"], "homestead-trust": ["Homestead Trust", "fa-shield-halved"],
  funding: ["Investor funding", "fa-sack-dollar"], "curb-appeal": ["Curb Appeal", "fa-leaf"], "property-watch": ["Property Watch", "fa-eye"], contracts: ["Contracts", "fa-file-signature"],
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const day = (at) => new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: TZ });

export function livePosts(now, posts = POSTS) {
  return posts.filter((p) => p.approved && Date.parse(p.at) <= now).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function handleBlog(request, env, url) {
  if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405 });
  const now = env.BLOG_NOW ? Date.parse(env.BLOG_NOW) : Date.now(); // BLOG_NOW: local testing only
  const live = livePosts(now), path = url.pathname.replace(/\/+$/, "");
  if (path === "/blog") return index(live, url);
  if (path === "/blog/feed.xml") return xml(feed(live), "application/rss+xml");
  if (path === "/blog/sitemap.xml") return xml(sitemap(live), "application/xml");
  const p = live.find((x) => "/blog/" + x.slug === path);
  return p ? article(p, live) : page({ title: "Post not found", desc: "", path: "/blog", noindex: true, main: `<section class="bl-top"><div class="px-wrap"><h1>We couldn't find that post</h1><p><a class="btn-gold" href="/blog">See all posts</a></p></div></section>` }, 404);
}

const card = (p) => `<article class="bl-card"><div class="bl-meta"><span class="bl-topic"><i class="fas ${TOPICS[p.topic][1]}"></i> ${esc(TOPICS[p.topic][0])}</span></div>
<h2><a href="/blog/${p.slug}">${esc(p.title)}</a></h2><p>${esc(p.desc)}</p><div class="bl-date">${day(p.at)} · ${p.minutes} min read</div></article>`;

function index(live, url) {
  const topic = Object.hasOwn(TOPICS, url.searchParams.get("topic") || "") ? url.searchParams.get("topic") : "";
  const list = topic ? live.filter((p) => p.topic === topic) : live;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE)), n = Math.min(pages, Math.max(1, parseInt(url.searchParams.get("page"), 10) || 1));
  const link = (t, pg) => { const q = new URLSearchParams(); if (t) q.set("topic", t); if (pg > 1) q.set("page", pg); return "/blog" + (q.size ? "?" + q : ""); };
  const chips = [["", "All posts"], ...Object.entries(TOPICS).filter(([k]) => live.some((p) => p.topic === k)).map(([k, v]) => [k, v[0]])]
    .map(([k, t]) => `<a href="${link(k, 1)}"${k === topic ? ' aria-current="page"' : ""}>${esc(t)}</a>`).join("");
  const pager = pages > 1 ? `<nav class="bl-pager" aria-label="Pages">${n > 1 ? `<a href="${link(topic, n - 1)}">Newer posts</a>` : "<span></span>"}<span>Page ${n} of ${pages}</span>${n < pages ? `<a href="${link(topic, n + 1)}">Older posts</a>` : "<span></span>"}</nav>` : "";
  const name = topic ? TOPICS[topic][0] : "";
  return page({
    title: name ? `${name} | Blog` : "Blog: homes, land and property in North Texas", path: link(topic, n),
    desc: "Plain-English help for North Texas property owners: selling a house, land, homestead trusts, investor funding, curb appeal and vacant homes.",
    main: `<section class="bl-top"><div class="px-wrap"><h1>${name ? esc(name) : "Straight answers about homes and land"}</h1><p>Practical, plain-English help for North Texas property owners and investors.</p></div></section>
<section class="bl-list"><div class="px-wrap">${live.length ? `<nav class="bl-chips" aria-label="Topics">${chips}</nav>` : ""}
${list.length ? `<div class="bl-grid">${list.slice((n - 1) * PER_PAGE, n * PER_PAGE).map(card).join("\n")}</div>${pager}` : `<p class="bl-empty">New posts are on the way. Please check back soon.</p>`}</div></section>`,
  });
}

function article(p, live) {
  const others = live.filter((x) => x !== p), more = [...others.filter((x) => x.topic === p.topic), ...others.filter((x) => x.topic !== p.topic)].slice(0, 3);
  const ld = { "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, description: p.desc, datePublished: p.at, mainEntityOfPage: `${SITE}/blog/${p.slug}`,
    author: { "@type": "Organization", name: "House Lot & Land Sales Co. LLC", url: SITE }, publisher: { "@type": "Organization", name: "House Lot & Land Sales Co. LLC", logo: { "@type": "ImageObject", url: `${SITE}/images/logo.png` } } };
  return page({
    title: p.title, desc: p.desc, path: "/blog/" + p.slug, type: "article", ld,
    main: `<article><header class="bl-top"><div class="bl-narrow"><a class="bl-back" href="/blog?topic=${p.topic}"><i class="fas ${TOPICS[p.topic][1]}"></i> ${esc(TOPICS[p.topic][0])}</a>
<h1>${esc(p.title)}</h1><p><time datetime="${p.at}">${day(p.at)}</time> · ${p.minutes} min read</p></div></header>
<div class="bl-narrow bl-body">${p.body}<aside class="bl-cta">${p.cta}</aside><p class="bl-disc"><strong>Disclaimer:</strong> ${p.disclaimer}</p></div></article>
${more.length ? `<section class="bl-list alt"><div class="px-wrap"><h2 class="px-h2">Keep reading</h2><div class="bl-grid">${more.map(card).join("\n")}</div></div></section>` : ""}`,
  });
}

function page({ title, desc, path, main, type = "website", ld, noindex }, status = 200) {
  const url = SITE + path;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)} | House Lot &amp; Land Sales Co. LLC</title>
<meta name="description" content="${esc(desc)}">${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">`}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="${type}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${SITE}/images/logo.png">
<link rel="alternate" type="application/rss+xml" title="House Lot &amp; Land blog" href="/blog/feed.xml">
<link rel="icon" type="image/x-icon" href="/images/favicon.ico">
<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/responsive.css">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Playfair+Display:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
<link rel="stylesheet" href="/css/pages.css"><link rel="stylesheet" href="/css/blog.css">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}
</head>
<body class="px">
<header class="header"><nav class="navbar"><div class="container">
<div class="nav-brand"><div class="logo-crop"><img src="/images/Menu-Logo.png" alt="House Lot & Land Sales Co. LLC" class="logo"></div></div>
<div class="nav-menu" id="nav-menu"><ul class="nav-list">${menuItems()}</ul></div>
<div class="nav-contact"><a href="tel:214-702-1519" class="phone-link"><i class="fas fa-phone"></i><span>214-702-1519</span></a></div>
<div class="nav-toggle" id="nav-toggle"><span class="bar"></span><span class="bar"></span><span class="bar"></span></div>
</div></nav></header>
<main>${main}</main>
<footer class="footer"><div class="container"><div class="footer-content">
<div class="footer-section"><img src="/images/logo.png" alt="House Lot & Land Sales Co. LLC" class="footer-logo"><p>Professional real estate solutions for property owners. We buy houses, lots, and land for cash.</p></div>
<div class="footer-section"><h4>Services</h4><ul><li><a href="/">Sell your property</a></li><li><a href="/homestead-trust.html">Homestead Trust</a></li><li><a href="/curb-appeal.html">Curb Appeal Packages</a></li><li><a href="/contracts.html">Contract Drafting</a></li><li><a href="/property-watch.html">Vacant Property Watch</a></li><li><a href="/funding.html">Investor Funding</a></li></ul></div>
<div class="footer-section"><h4>Contact Info</h4><ul><li><i class="fas fa-phone"></i> 214-702-1519</li><li><i class="fas fa-envelope"></i> houselotandland+website@gmail.com</li></ul></div>
</div><div class="footer-bottom"><p>&copy; House Lot &amp; Land Sales Co. LLC. All rights reserved. · <a href="/terms.html">Terms of Use</a> · <a href="/privacy.html">Privacy Policy</a></p></div></div></footer>
<script src="/js/main.js"></script><script type="module" src="/js/shabbat-banner.js"></script>
</body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": status === 200 ? "public, max-age=60" : "no-store" } });
}

const xml = (body, type) => new Response('<?xml version="1.0" encoding="UTF-8"?>\n' + body, { headers: { "content-type": type + "; charset=utf-8", "cache-control": "public, max-age=60" } });
const feed = (live) => `<rss version="2.0"><channel><title>House Lot &amp; Land blog</title><link>${SITE}/blog</link><description>Plain-English help for North Texas property owners.</description>${live.slice(0, 30).map((p) => `<item><title>${esc(p.title)}</title><link>${SITE}/blog/${p.slug}</link><guid>${SITE}/blog/${p.slug}</guid><pubDate>${new Date(p.at).toUTCString()}</pubDate><description>${esc(p.desc)}</description></item>`).join("")}</channel></rss>`;
const sitemap = (live) => `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE}/blog</loc></url>${live.map((p) => `<url><loc>${SITE}/blog/${p.slug}</loc><lastmod>${p.at}</lastmod></url>`).join("")}</urlset>`;
