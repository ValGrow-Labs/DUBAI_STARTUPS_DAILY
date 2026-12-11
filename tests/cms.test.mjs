// Tests for the Central CMS adapter (server/cms.js) and the public-list merge (src/data/merge-cms.js).
import test from "node:test";
import assert from "node:assert/strict";
import {
  CMS_SITE,
  DEFAULT_CATEGORY,
  mapCategory,
  dubaiDate,
  toSiteArticle,
  createCmsArticles,
} from "../server/cms.js";
import { mergeCmsArticles } from "../src/data/merge-cms.js";
import { validateArticle } from "../server/validate.js";
import { CATEGORY_SLUGS } from "../src/data/categories.js";

/** A CmsArticle as the shared client returns it. */
function cmsArticle(over = {}) {
  return {
    id: "047245fd-02bb-4025-b75d-fd3e7d8a153b",
    slug: "huma-invests-in-narvo",
    title: "Huma makes strategic investment in Abu Dhabi deeptech startup NARVO",
    excerpt: "UK-based AI unicorn Huma has backed Masdar City deeptech company NARVO.",
    blocks: [
      { type: "p", inlines: [{ text: "Huma has invested in " }, { text: "NARVO", bold: true }, { text: "." }] },
      { type: "h2", inlines: [{ text: "About NARVO" }] },
      { type: "quote", inlines: [{ text: "We are building here.", italic: true }] },
      { type: "ul", items: [[{ text: "AI" }], [{ text: "Robotics" }]] },
      { type: "p", inlines: [{ text: "Source: " }, { text: "Wamda", href: "https://www.wamda.com/x" }] },
    ],
    author: "Dubai Startups Daily Staff",
    publishedAt: "2026-12-11T13:48:18.391Z",
    updatedAt: "2026-12-11T12:16:13.946Z",
    category: { slug: "funding", name: "Funding" },
    tags: ["Deeptech", "Abu Dhabi"],
    imageUrl: null,
    imageAlt: null,
    seoTitle: "Huma Invests in Abu Dhabi Deeptech Startup NARVO",
    metaDescription: "AI unicorn Huma makes a strategic investment in NARVO.",
    readMinutes: 2,
    source: { name: "Wamda", url: "https://www.wamda.com/x" },
    ...over,
  };
}

/** One article as the CMS public API returns it. */
function apiArticle(over = {}) {
  return {
    id: "7e698aa4-f431-4938-a4c2-5e9c6fabad99",
    slug: "citi-invests-in-crediblex",
    title: "Citi invests in Abu Dhabi fintech CredibleX",
    excerpt: "CredibleX has closed its Series A round.",
    content: "<p>CredibleX has completed its <strong>Series A</strong>.</p><h2>What the company does</h2><p>Lending.</p>",
    featured_image: null,
    image_alt: null,
    author: "Dubai Startups Daily Staff",
    published_at: "2026-12-11T13:48:18.36963+00:00",
    updated_at: "2026-12-11T12:16:23.456582+00:00",
    category: { id: "c1", name: "Launches", slug: "launches" },
    tags: [{ id: "t1", name: "Fintech", slug: "fintech" }],
    ...over,
  };
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fakeFetch(respond) {
  const urls = [];
  const fn = async (url, init) => {
    urls.push(String(url));
    return respond(String(url), init);
  };
  return { fn, urls };
}

const quiet = { log: () => {} };

/* ---------- mapping ---------- */

test("the site's CMS slug is dubai-startups-daily", () => {
  assert.equal(CMS_SITE, "dubai-startups-daily");
});

test("a CMS article maps to this site's story shape", () => {
  const a = toSiteArticle(cmsArticle());
  assert.equal(a.id, "cms-047245fd-02bb-4025-b75d-fd3e7d8a153b");
  assert.equal(a.cms, true);
  assert.equal(a.slug, "huma-invests-in-narvo");
  assert.equal(a.title, "Huma makes strategic investment in Abu Dhabi deeptech startup NARVO");
  assert.equal(a.dek, "UK-based AI unicorn Huma has backed Masdar City deeptech company NARVO.");
  assert.equal(a.category, "funding-investment");
  assert.equal(a.author, "Dubai Startups Daily Staff");
  assert.equal(a.authorRole, "Staff writer");
  assert.equal(a.date, "2026-12-11");
  assert.equal(a.publishedAt, "2026-12-11T13:48:18.391Z");
  assert.equal(a.readTime, 2);
  assert.equal(a.image, "");
  assert.equal(a.imageCaption, "");
  assert.deepEqual(a.tags, ["Deeptech", "Abu Dhabi"]);
  assert.equal(a.featured, false);
  assert.equal(a.trending, false);
});

test("the body keeps the client's rich blocks and adds a plain-text fallback in the site's block format", () => {
  const src = cmsArticle();
  const a = toSiteArticle(src);
  assert.deepEqual(a.cmsBlocks, src.blocks);
  assert.deepEqual(a.blocks, [
    { t: "p", x: "Huma has invested in NARVO." },
    { t: "h", x: "About NARVO" },
    { t: "q", x: "We are building here." },
    { t: "p", x: "• AI\n• Robotics" },
    { t: "p", x: "Source: Wamda" },
  ]);
});

test("a mapped story passes the site's own validator, apart from the missing picture", () => {
  const { errors } = validateArticle(toSiteArticle(cmsArticle()));
  assert.deepEqual(Object.keys(errors), ["image"]);
  const withImage = validateArticle(
    toSiteArticle(cmsArticle({ imageUrl: "https://cdn.test/a.jpg", imageAlt: "Founders at the office" }))
  );
  assert.deepEqual(withImage.errors, {});
});

test("an https picture is used with its alt text; anything else falls back to no picture", () => {
  const a = toSiteArticle(cmsArticle({ imageUrl: "https://cdn.test/a.jpg", imageAlt: "Founders at the office" }));
  assert.equal(a.image, "https://cdn.test/a.jpg");
  assert.equal(a.imageCaption, "Founders at the office");
  const insecure = toSiteArticle(cmsArticle({ imageUrl: "http://cdn.test/a.jpg", imageAlt: "x" }));
  assert.equal(insecure.image, "");
  assert.equal(insecure.imageCaption, "");
});

test("CMS categories map to the nearest of the site's six sections, with a default", () => {
  assert.equal(mapCategory({ slug: "ecosystem", name: "Ecosystem" }), "startup-news");
  assert.equal(mapCategory({ slug: "funding", name: "Funding" }), "funding-investment");
  assert.equal(mapCategory({ slug: "launches", name: "Launches" }), "startup-news");
  assert.equal(mapCategory({ slug: "technology-ai", name: "Technology & AI" }), "technology-ai");
  assert.equal(mapCategory({ slug: "space-tourism", name: "Space" }), DEFAULT_CATEGORY);
  assert.equal(mapCategory(null), DEFAULT_CATEGORY);
  assert.equal(mapCategory(undefined), DEFAULT_CATEGORY);
  assert.ok(CATEGORY_SLUGS.includes(DEFAULT_CATEGORY));
});

test("dates become the YYYY-MM-DD day in Dubai (UTC+4)", () => {
  assert.equal(dubaiDate("2026-12-10T19:59:00.000Z"), "2026-12-10");
  assert.equal(dubaiDate("2026-12-10T20:00:00.000Z"), "2026-12-11");
  assert.match(dubaiDate("not a date"), /^\d{4}-\d{2}-\d{2}$/);
});

test("missing or odd fields get defaults that keep the pages from crashing", () => {
  const a = toSiteArticle(
    cmsArticle({ excerpt: "", author: "", category: null, tags: undefined, readMinutes: 500, blocks: [], publishedAt: "" })
  );
  assert.ok(CATEGORY_SLUGS.includes(a.category), "category must be one the site knows");
  assert.match(a.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(a.author, "Staff");
  assert.equal(typeof a.authorRole, "string");
  assert.ok(a.authorRole.length > 0);
  assert.equal(a.dek, "");
  assert.deepEqual(a.tags, []);
  assert.deepEqual(a.blocks, []);
  assert.deepEqual(a.cmsBlocks, []);
  assert.equal(a.readTime, 60);
  assert.equal(toSiteArticle(cmsArticle({ readMinutes: 0 })).readTime, 1);
});

/* ---------- reading the CMS ---------- */

test("the list comes from the CMS for this site, mapped to the site's shape", async () => {
  const { fn, urls } = fakeFetch(() => json({ articles: [apiArticle()] }));
  const cms = createCmsArticles({ baseUrl: "https://cms.test", fetchImpl: fn, ...quiet });
  assert.equal(cms.enabled, true);
  const list = await cms.getCmsArticles();
  assert.equal(urls.length, 1);
  assert.match(urls[0], /^https:\/\/cms\.test\/api\/public\/articles\?website=dubai-startups-daily&limit=\d+$/);
  assert.equal(list.length, 1);
  assert.equal(list[0].slug, "citi-invests-in-crediblex");
  assert.equal(list[0].category, "startup-news");
  assert.equal(list[0].date, "2026-12-11");
  assert.deepEqual(list[0].tags, ["Fintech"]);
  assert.equal(list[0].cmsBlocks[0].type, "p");
});

test("one article comes from the CMS, or null when the CMS doesn't have it", async () => {
  const { fn, urls } = fakeFetch((url) =>
    url.includes("/citi-invests-in-crediblex?") ? json({ article: apiArticle() }) : json({ error: "Not found" }, 404)
  );
  const cms = createCmsArticles({ baseUrl: "https://cms.test", fetchImpl: fn, ...quiet });
  const a = await cms.getCmsArticle("citi-invests-in-crediblex");
  assert.equal(a.title, "Citi invests in Abu Dhabi fintech CredibleX");
  assert.equal(a.cms, true);
  assert.match(urls[0], /\/api\/public\/articles\/citi-invests-in-crediblex\?website=dubai-startups-daily$/);
  assert.equal(await cms.getCmsArticle("missing-story"), null);
});

test("with CENTRAL_CMS_URL unset the CMS is off: no requests, empty list, no article", async () => {
  const { fn, urls } = fakeFetch(() => json({ articles: [apiArticle()] }));
  for (const baseUrl of [undefined, "", "   "]) {
    const cms = createCmsArticles({ baseUrl, fetchImpl: fn, ...quiet });
    assert.equal(cms.enabled, false);
    assert.deepEqual(await cms.getCmsArticles(), []);
    assert.equal(await cms.getCmsArticle("citi-invests-in-crediblex"), null);
  }
  assert.equal(urls.length, 0);
});

test("an unreachable CMS gives an empty list and no article, without throwing", async () => {
  const fn = async () => {
    throw new Error("connect ECONNREFUSED 127.0.0.1:9");
  };
  const cms = createCmsArticles({ baseUrl: "http://127.0.0.1:9", fetchImpl: fn, ...quiet });
  assert.deepEqual(await cms.getCmsArticles(), []);
  assert.equal(await cms.getCmsArticle("citi-invests-in-crediblex"), null);
});

/* ---------- merging into the public lists ---------- */

const local = (slug, date, extra = {}) => ({ slug, date, title: slug, ...extra });

test("public lists hold the site's stories plus CMS stories, newest first", () => {
  const own = [local("own-new", "2026-12-12"), local("own-old", "2026-06-01")];
  const cms = [
    { ...local("cms-today", "2026-12-11"), cms: true, publishedAt: "2026-12-11T09:00:00.000Z" },
    { ...local("cms-later", "2026-12-11"), cms: true, publishedAt: "2026-12-11T13:00:00.000Z" },
  ];
  const merged = mergeCmsArticles(own, cms);
  assert.deepEqual(
    merged.map((a) => a.slug),
    ["own-new", "cms-later", "cms-today", "own-old"]
  );
});

test("the site's own story wins when a slug exists in both", () => {
  const own = [local("same-slug", "2026-06-01", { author: "Layla Haddad" })];
  const cms = [{ ...local("same-slug", "2026-12-11"), cms: true, author: "Staff" }];
  const merged = mergeCmsArticles(own, cms);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].author, "Layla Haddad");
  assert.equal(merged[0].cms, undefined);
});

test("with no CMS stories the site's list is returned untouched", () => {
  const own = [local("b", "2026-01-01"), local("a", "2026-06-01")];
  assert.equal(mergeCmsArticles(own, []), own);
  assert.equal(mergeCmsArticles(own, undefined), own);
  assert.equal(mergeCmsArticles(own, null), own);
  assert.equal(mergeCmsArticles(own, { error: "nope" }), own);
});
