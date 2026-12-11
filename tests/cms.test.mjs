// Tests for the Central CMS adapter (server/cms.js), the public-list merge (src/data/merge-cms.js), the server
// routes shared by Express and Vercel (server/cms-routes.js) and the Vercel functions in api/.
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
import {
  CMS_PAGE_CACHE,
  articleSlugFromPath,
  renderRouteHtmlWithCms,
  sendCmsArticle,
  sendCmsArticles,
  withCmsArticles,
} from "../server/cms-routes.js";
import { generateSitemapXml, getLocalArticleBySlug, getLocalArticlesForSitemap } from "../server/seo.js";
import { HTML_TEMPLATE } from "../api/_template.js";
import renderHandler from "../api/render.js";
import sitemapHandler from "../api/sitemap.js";
import cmsListHandler from "../api/cms/articles/index.js";
import cmsArticleHandler from "../api/cms/articles/[slug].js";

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
  assert.equal(a.seoTitle, "Huma Invests in Abu Dhabi Deeptech Startup NARVO");
  assert.equal(a.metaDescription, "AI unicorn Huma makes a strategic investment in NARVO.");
  assert.equal(a.canonicalUrl, undefined, "the canonical is always this site's own URL");
});

test("without an SEO title or meta description the headline and summary are used", () => {
  const a = toSiteArticle(cmsArticle({ seoTitle: "", metaDescription: undefined }));
  assert.equal(a.seoTitle, a.title);
  assert.equal(a.metaDescription, a.dek);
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

/* ---------- server routes (Express and Vercel share these) ---------- */

/** A response object with the methods Express and Vercel both give handlers. */
function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

const CMS_SLUG = "citi-invests-in-crediblex";
const OWN = getLocalArticlesForSitemap()[0];
const ownPages = { getArticle: getLocalArticleBySlug, getArticles: getLocalArticlesForSitemap };

/** A fake CMS for the route helpers: one story, counting calls. */
function fakeCms(story = toSiteArticle(cmsArticle({ slug: CMS_SLUG, title: "Citi invests in CredibleX" }))) {
  const calls = [];
  return {
    calls,
    getCmsArticles: async () => (calls.push("list"), [story]),
    getCmsArticle: async (slug) => (calls.push(slug), slug === story.slug ? story : null),
  };
}

test("GET /api/cms/articles sends the CMS stories as JSON, never cached", async () => {
  const res = mockRes();
  await sendCmsArticles({}, res, fakeCms());
  assert.equal(res.statusCode, 200);
  assert.match(res.headers["content-type"], /^application\/json/);
  assert.equal(res.headers["cache-control"], "no-store");
  assert.deepEqual(JSON.parse(res.body).map((a) => a.slug), [CMS_SLUG]);
});

test("GET /api/cms/articles/:slug sends one story, or 404 when the CMS doesn't have it", async () => {
  const found = mockRes();
  await sendCmsArticle({}, found, CMS_SLUG, fakeCms());
  assert.equal(found.statusCode, 200);
  assert.equal(JSON.parse(found.body).cms, true);
  const missing = mockRes();
  await sendCmsArticle({}, missing, "no-such-story", fakeCms());
  assert.equal(missing.statusCode, 404);
  assert.deepEqual(JSON.parse(missing.body), { error: "Story not found." });
});

test("the article slug is read from /article/<slug> paths only", () => {
  assert.equal(articleSlugFromPath("/article/some-story"), "some-story");
  assert.equal(articleSlugFromPath("/article/some-story/"), "some-story");
  assert.equal(articleSlugFromPath("/article/some-story?ref=x"), "some-story");
  assert.equal(articleSlugFromPath("article/some-story"), "some-story");
  assert.equal(articleSlugFromPath("/article/"), "");
  assert.equal(articleSlugFromPath("/category/startup-news"), "");
  assert.equal(articleSlugFromPath("/"), "");
  assert.equal(articleSlugFromPath("/article/%E0%A4%A"), "", "a malformed escape is not a slug");
});

test("a CMS story's page renders with 200, its own title and description, and this site's canonical", async () => {
  const cms = fakeCms();
  const { status, html, cms: isCms } = await renderRouteHtmlWithCms(HTML_TEMPLATE, `/article/${CMS_SLUG}`, ownPages, cms);
  assert.equal(status, 200);
  assert.equal(isCms, true);
  assert.match(html, /<title>Huma Invests in Abu Dhabi Deeptech Startup NARVO · Dubai Startups Daily<\/title>/);
  assert.match(html, /<meta name="description" content="AI unicorn Huma makes a strategic investment in NARVO\." \/>/);
  assert.match(html, new RegExp(`<link rel="canonical" href="https?://[^"]+/article/${CMS_SLUG}" />`));
  assert.match(html, /<meta property="og:type" content="article" \/>/);
  assert.match(html, /<meta name="robots" content="index, follow" \/>/);
  assert.match(html, /<noscript><article[\s\S]*<h1>Citi invests in CredibleX<\/h1>/);
  assert.deepEqual(cms.calls, [CMS_SLUG]);
});

test("our own story's page and other pages never ask the CMS; an unknown slug is still 404", async () => {
  const cms = fakeCms();
  const own = await renderRouteHtmlWithCms(HTML_TEMPLATE, `/article/${OWN.slug}`, ownPages, cms);
  assert.equal(own.status, 200);
  assert.equal(own.cms, false);
  assert.doesNotMatch(own.html, /Not Found/);
  assert.match(own.html, new RegExp(`<link rel="canonical" href="https?://[^"]+/article/${OWN.slug}" />`));
  for (const p of ["/", "/category/startup-news", "/about", "/no-such-page"]) {
    const page = await renderRouteHtmlWithCms(HTML_TEMPLATE, p, ownPages, cms);
    assert.equal(page.cms, false);
  }
  assert.deepEqual(cms.calls, [], "the CMS is only asked about article slugs we don't have");
  const missing = await renderRouteHtmlWithCms(HTML_TEMPLATE, "/article/no-such-story", ownPages, cms);
  assert.equal(missing.status, 404);
  assert.match(missing.html, /<meta name="robots" content="noindex, nofollow" \/>/);
});

test("the sitemap lists CMS stories too; with none it gets exactly our own list", async () => {
  const local = getLocalArticlesForSitemap();
  const merged = await withCmsArticles(local, fakeCms());
  assert.equal(merged.length, local.length + 1);
  assert.match(generateSitemapXml(merged), new RegExp(`/article/${CMS_SLUG}</loc>`));
  assert.equal(await withCmsArticles(local, { getCmsArticles: async () => [] }), local);
});

/* ---------- the Vercel functions, through the real client with CENTRAL_CMS_URL and a fake fetch ---------- */

let cmsHost = 0;
/** Runs fn with CENTRAL_CMS_URL set to a fresh address (or unset) and the global fetch faked. */
async function withEnvCms(baseUrl, respond, fn) {
  const saved = { url: process.env.CENTRAL_CMS_URL, fetch: globalThis.fetch, warn: console.warn };
  const { fn: fake, urls } = fakeFetch(respond);
  if (baseUrl === undefined) delete process.env.CENTRAL_CMS_URL;
  else process.env.CENTRAL_CMS_URL = baseUrl;
  globalThis.fetch = fake;
  console.warn = () => {};
  try {
    return await fn(urls);
  } finally {
    if (saved.url === undefined) delete process.env.CENTRAL_CMS_URL;
    else process.env.CENTRAL_CMS_URL = saved.url;
    globalThis.fetch = saved.fetch;
    console.warn = saved.warn;
  }
}

const cmsApi = (url) =>
  url.includes("/api/public/articles?")
    ? json({ articles: [apiArticle()] })
    : url.includes(`/api/public/articles/${CMS_SLUG}?`)
      ? json({ article: apiArticle() })
      : json({ error: "Not found" }, 404);

const get = (query = {}) => ({ method: "GET", url: "/", query });
const VERCEL_SITE_URL = (process.env.SITE_URL || process.env.VITE_SITE_URL || "https://dubai-startups-daily.vercel.app").replace(/\/$/, "");

test("Vercel: /api/cms/articles and /api/cms/articles/[slug] serve the CMS stories", async () => {
  await withEnvCms(`https://cms${++cmsHost}.test`, cmsApi, async () => {
    const list = mockRes();
    await cmsListHandler(get(), list);
    assert.equal(list.statusCode, 200);
    assert.deepEqual(JSON.parse(list.body).map((a) => a.slug), [CMS_SLUG]);

    const one = mockRes();
    await cmsArticleHandler(get({ slug: CMS_SLUG }), one);
    assert.equal(one.statusCode, 200);
    assert.equal(JSON.parse(one.body).title, "Citi invests in Abu Dhabi fintech CredibleX");

    const missing = mockRes();
    await cmsArticleHandler(get({ slug: "no-such-story" }), missing);
    assert.equal(missing.statusCode, 404);

    const post = mockRes();
    await cmsListHandler({ method: "POST", query: {} }, post);
    assert.equal(post.statusCode, 405);
  });
});

test("Vercel: render.js gives a CMS story's page 200, its title and a 60 s cache; unknown slugs stay 404", async () => {
  await withEnvCms(`https://cms${++cmsHost}.test`, cmsApi, async (urls) => {
    const page = mockRes();
    await renderHandler(get({ path: `/article/${CMS_SLUG}` }), page);
    assert.equal(page.statusCode, 200);
    assert.match(page.body, /<title>Citi invests in Abu Dhabi fintech CredibleX · Dubai Startups Daily<\/title>/);
    assert.match(page.body, /<meta name="description" content="CredibleX has closed its Series A round\." \/>/);
    assert.equal(page.headers["cache-control"], CMS_PAGE_CACHE);

    const before = urls.length;
    const own = mockRes();
    await renderHandler(get({ path: `/article/${OWN.slug}` }), own);
    assert.equal(own.statusCode, 200);
    assert.equal(own.headers["cache-control"], "public, s-maxage=300, stale-while-revalidate=600");
    assert.equal(urls.length, before, "our own story never asks the CMS");

    const missing = mockRes();
    await renderHandler(get({ path: "/article/no-such-story" }), missing);
    assert.equal(missing.statusCode, 404);
    assert.equal(missing.headers["cache-control"], "no-store");
  });
});

test("Vercel: sitemap.js lists the CMS stories", async () => {
  await withEnvCms(`https://cms${++cmsHost}.test`, cmsApi, async () => {
    const res = mockRes();
    await sitemapHandler(get(), res);
    assert.equal(res.statusCode, 200);
    assert.match(res.body, new RegExp(`/article/${CMS_SLUG}</loc>`));
  });
});

test("Vercel: with CENTRAL_CMS_URL unset nothing asks the CMS and pages are as before", async () => {
  await withEnvCms(undefined, cmsApi, async (urls) => {
    const page = mockRes();
    await renderHandler(get({ path: `/article/${CMS_SLUG}` }), page);
    assert.equal(page.statusCode, 404);

    const sitemap = mockRes();
    await sitemapHandler(get(), sitemap);
    assert.equal(sitemap.body, generateSitemapXml(getLocalArticlesForSitemap(), VERCEL_SITE_URL));

    const list = mockRes();
    await cmsListHandler(get(), list);
    assert.deepEqual(JSON.parse(list.body), []);
    assert.equal(urls.length, 0);
  });
});

test("Vercel: an unreachable CMS gives 404 and an empty list quickly, without throwing", async () => {
  await withEnvCms(
    `https://cms${++cmsHost}.test`,
    async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:9");
    },
    async () => {
      const started = Date.now();
      const page = mockRes();
      await renderHandler(get({ path: `/article/${CMS_SLUG}` }), page);
      assert.equal(page.statusCode, 404);
      const list = mockRes();
      await cmsListHandler(get(), list);
      assert.deepEqual(JSON.parse(list.body), []);
      assert.ok(Date.now() - started < 1000);
    }
  );
});
