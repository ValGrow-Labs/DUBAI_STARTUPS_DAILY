// Dubai Startups Daily: mapping and server-side rendering of Central CMS articles.
// Run: node --test tests/central-content.test.mjs   (no network: a fake fetch is injected)
import { test } from "node:test";
import assert from "node:assert/strict";
import { centralToSiteArticle, withCentralArticles, getCentralSiteArticle } from "../server/central-content.js";
import { renderRouteHtml, getLocalArticlesForSitemap, generateSitemapXml } from "../server/seo.js";

const NOW = new Date("2026-12-10T12:00:00Z");
const ENV = { CENTRAL_CMS_API_URL: "https://cms.example.test" };
const WID = "w-dsd";
const art = (over = {}) => ({ id: "c1", website_id: WID, slug: "central-funding-round", title: "Startup raises seed round",
  excerpt: "A Dubai startup raised a seed round.", content: "<p>Para one.</p><p>Para two.</p>", featured_image: null,
  image_alt: null, author: null, seo_title: null, meta_description: null, canonical_url: null,
  published_at: "2026-12-09T08:00:00Z", updated_at: null, category: { id: "k", name: "Funding", slug: "funding-investment" },
  tags: [], ...over });
const fetchOf = (body) => async () => ({ ok: true, json: async () => body });
const list = (...a) => fetchOf({ website: { id: WID, slug: "dubai-startups-daily" }, articles: a });

test("maps to the site's block format", async () => {
  const [a] = (await withCentralArticles([], { env: ENV, fetchImpl: list(art()), now: NOW }));
  assert.equal(a.category, "funding-investment");
  assert.deepEqual(a.blocks, [{ t: "p", x: "Para one." }, { t: "p", x: "Para two." }]);
  assert.equal(a.date, "2026-12-09");
  assert.equal(a.image, "/og-default.png");
});

test("unknown category uses the documented default", () => {
  const a = centralToSiteArticle({ ...art(), paragraphs: ["x"], tags: [], category: { id: "1", name: "X", slug: "other" },
    publishedAt: "2026-12-09T08:00:00Z", excerpt: null, featuredImage: null, imageAlt: null, author: null,
    seoTitle: null, metaDescription: null, updatedAt: null });
  assert.equal(a.category, "startup-news");
});

test("local stories are unchanged when not configured", async () => {
  const local = getLocalArticlesForSitemap();
  assert.deepEqual(await withCentralArticles(local, { env: {}, now: NOW }), local);
});

test("local slug wins over a central article with the same slug", async () => {
  const local = getLocalArticlesForSitemap();
  const clash = art({ slug: local[0].slug, title: "Central impostor" });
  const merged = await withCentralArticles(local, { env: ENV, fetchImpl: list(clash), now: NOW });
  assert.equal(merged.length, local.length);
  assert.equal(merged.find((a) => a.slug === local[0].slug).title, local[0].title);
});

test("expired central article is excluded from sitemap", async () => {
  const fresh = art();
  const old = art({ id: "c2", slug: "old-story", published_at: "2026-12-01T00:00:00Z" });
  const xml = generateSitemapXml(await withCentralArticles([], { env: ENV, fetchImpl: list(fresh, old), now: NOW }));
  assert.ok(xml.includes("/article/central-funding-round"));
  assert.ok(!xml.includes("/article/old-story"));
});

test("server-rendered HTML carries the central article's metadata", async () => {
  const a = await getCentralSiteArticle("central-funding-round",
    { env: ENV, fetchImpl: fetchOf({ website: { id: WID, slug: "dubai-startups-daily" }, article: art() }), now: NOW });
  const template = "<!doctype html><html><head><title>x</title></head><body><div id=\"root\"></div></body></html>";
  const { status, html } = renderRouteHtml(template, "/article/central-funding-round",
    { getArticle: (slug) => (slug === a.slug ? a : null), getArticles: () => [a] });
  assert.equal(status, 200);
  assert.ok(html.includes("Startup raises seed round"));
});
