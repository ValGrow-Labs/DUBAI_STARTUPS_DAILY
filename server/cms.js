// Central CMS stories for the public site, mapped to this site's story shape.
// Server-only. No framework imports, so `node --test` can load it. Off unless CENTRAL_CMS_URL is set.
import { createCmsClient, inlinesToText } from "./cms-client.js";
import { CATEGORY_SLUGS } from "../src/data/categories.js";

/** This website's slug in the Central CMS. */
export const CMS_SITE = "dubai-startups-daily";

/** CMS category slug -> nearest site section. Anything else falls back to DEFAULT_CATEGORY. */
export const CMS_CATEGORIES = {
  ecosystem: "startup-news",
  funding: "funding-investment",
  launches: "startup-news",
};
export const DEFAULT_CATEGORY = "startup-news";

const AUTHOR_ROLE = "Staff writer";
const DUBAI_OFFSET_MS = 4 * 60 * 60 * 1000; // Asia/Dubai is UTC+4 all year (no daylight saving)
const BLOCK_KIND = { p: "p", h2: "h", h3: "h", quote: "q" };
const text = (v) => (typeof v === "string" ? v.trim() : "");

export function mapCategory(category) {
  const slug = typeof category?.slug === "string" ? category.slug : "";
  if (CATEGORY_SLUGS.includes(slug)) return slug;
  return CMS_CATEGORIES[slug] || DEFAULT_CATEGORY;
}

/** The YYYY-MM-DD day in Dubai for an ISO timestamp (today when it isn't a date). */
export function dubaiDate(iso) {
  const t = Date.parse(iso);
  return new Date((Number.isFinite(t) ? t : Date.now()) + DUBAI_OFFSET_MS).toISOString().slice(0, 10);
}

/** The site's own block format ({ t: "p" | "h" | "q", x }) as plain text, for anything that reads `blocks`. */
function plainBlocks(blocks) {
  return blocks
    .map((b) => {
      if (Array.isArray(b.items)) {
        const lines = b.items.map((item, i) => `${b.type === "ol" ? `${i + 1}.` : "•"} ${inlinesToText(item)}`);
        return { t: "p", x: lines.join("\n") };
      }
      return { t: BLOCK_KIND[b.type] || "p", x: inlinesToText(b.inlines || []) };
    })
    .filter((b) => b.x.trim());
}

/** CmsArticle (from cms-client.js) -> this site's story. `cmsBlocks` carries the rich body for the article page. */
export function toSiteArticle(a) {
  const blocks = Array.isArray(a.blocks) ? a.blocks : [];
  const image = typeof a.imageUrl === "string" && /^https:\/\/\S+$/i.test(a.imageUrl) ? a.imageUrl : "";
  return {
    id: `cms-${a.id}`,
    cms: true,
    slug: a.slug,
    title: a.title,
    dek: a.excerpt || "",
    category: mapCategory(a.category),
    author: a.author || "Staff",
    authorRole: AUTHOR_ROLE,
    date: dubaiDate(a.publishedAt),
    publishedAt: a.publishedAt,
    readTime: Math.min(60, Math.max(1, Math.round(Number(a.readMinutes) || 1))),
    image,
    imageCaption: image ? a.imageAlt || "" : "",
    tags: Array.isArray(a.tags) ? a.tags.filter((t) => typeof t === "string" && t).slice(0, 12) : [],
    featured: false,
    trending: false,
    blocks: plainBlocks(blocks),
    cmsBlocks: blocks,
    // Page metadata, defaulted like our own stories (server/validate.js). No canonicalUrl: the canonical is our own URL.
    seoTitle: text(a.seoTitle) || a.title,
    metaDescription: text(a.metaDescription) || a.excerpt || "",
  };
}

/** Options are passed to createCmsClient (baseUrl, fetchImpl, timeoutMs, log...). */
export function createCmsArticles(options = {}) {
  const client = createCmsClient({ ...options, site: CMS_SITE });
  return {
    enabled: client.enabled,
    /** Published CMS stories, newest first; [] when the CMS is off or unreachable. */
    async getCmsArticles(limit = 50) {
      return (await client.listArticles(limit)).map(toSiteArticle);
    },
    /** One published CMS story, or null. */
    async getCmsArticle(slug) {
      const a = await client.getArticle(slug);
      return a ? toSiteArticle(a) : null;
    },
  };
}

// One client (and cache) for the current CENTRAL_CMS_URL, shared by every route. Made on first use, so .env is loaded by then.
let shared = null;
const source = () => {
  const baseUrl = process.env.CENTRAL_CMS_URL;
  if (!shared || shared.baseUrl !== baseUrl) shared = { baseUrl, cms: createCmsArticles({ baseUrl }) };
  return shared.cms;
};

export const getCmsArticles = (limit) => source().getCmsArticles(limit);
export const getCmsArticle = (slug) => source().getCmsArticle(slug);
