// Central CMS content for Dubai Startups Daily (server side only).
// Maps approved, published, unexpired articles from the central platform to this site's article
// shape. With CENTRAL_CMS_API_URL unset every function returns local content unchanged.
import { fetchCentralArticle, fetchCentralArticles, mergeBySlug } from "./central-cms.js";

const KNOWN_CATEGORIES = new Set(["startup-news", "funding-investment", "business-news", "technology-ai",
  "founder-stories", "insights-analysis"]);
// Default until the owner maps CMS categories to this site's sections (decision W-DSD-1).
const DEFAULT_CATEGORY = "startup-news";

export function centralToSiteArticle(a) {
  const words = a.paragraphs.join(" ").split(/\s+/).filter(Boolean).length;
  return {
    slug: a.slug,
    title: a.title,
    dek: a.excerpt ?? a.paragraphs[0] ?? "",
    category: a.category && KNOWN_CATEGORIES.has(a.category.slug) ? a.category.slug : DEFAULT_CATEGORY,
    author: a.author ?? "Dubai Startups Daily Desk",
    authorRole: "Newsroom",
    date: a.publishedAt.slice(0, 10),
    readTime: Math.max(1, Math.round(words / 200)),
    image: a.featuredImage ?? "/og-default.png",
    imageCaption: a.imageAlt ?? "",
    tags: a.tags.map((t) => t.name),
    featured: false,
    trending: false,
    blocks: a.paragraphs.map((x) => ({ t: "p", x })),
    seoTitle: a.seoTitle ?? a.title,
    metaDescription: a.metaDescription ?? a.excerpt ?? "",
    focusKeyword: "",
    updatedAt: a.updatedAt ?? a.publishedAt,
    source: "central-cms",
  };
}

/** Local articles first; central articles whose slug is not already used locally are appended. */
export async function withCentralArticles(localArticles, opts) {
  const central = (await fetchCentralArticles(opts)).map(centralToSiteArticle);
  return mergeBySlug(localArticles, central);
}

export async function getCentralSiteArticle(slug, opts) {
  const a = await fetchCentralArticle(slug, opts);
  return a ? centralToSiteArticle(a) : null;
}
