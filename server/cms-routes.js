// Central CMS stories on the server side of the site: the JSON routes, article-page metadata and the sitemap.
// Shared by the Express server (`npm start`) and the Vercel functions in api/, so both behave the same.
// No framework imports: handlers only use res.status / res.setHeader / res.send, which Express and Vercel both provide.
import { getCmsArticles, getCmsArticle } from "./cms.js";
import { renderRouteHtml } from "./seo.js";
import { mergeCmsArticles } from "../src/data/merge-cms.js";

/** Edge cache for a page that shows a CMS story: regenerated at least every 60 s (CMS stories expire after 5 days). */
export const CMS_PAGE_CACHE = "public, s-maxage=60, stale-while-revalidate=60";

function sendJson(res, status, body) {
  res.status(status);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.send(JSON.stringify(body));
}

/** GET /api/cms/articles: published CMS stories in this site's shape, newest first ([] when off or unreachable). */
export async function sendCmsArticles(_req, res, cms = { getCmsArticles }) {
  sendJson(res, 200, await cms.getCmsArticles());
}

/** GET /api/cms/articles/:slug: one published CMS story, or 404. */
export async function sendCmsArticle(_req, res, slug, cms = { getCmsArticle }) {
  const story = await cms.getCmsArticle(slug);
  if (!story) return sendJson(res, 404, { error: "Story not found." });
  sendJson(res, 200, story);
}

/** The slug in an /article/<slug> path (read the way server/seo.js reads it), or "" for any other path. */
export function articleSlugFromPath(reqPath) {
  const match = /^\/?article\/([^/?#]+)/.exec(String(reqPath || "").split(/[?#]/)[0]);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return "";
  }
}

/**
 * renderRouteHtml (server/seo.js), except that an /article/<slug> that isn't one of ours is looked up in the
 * Central CMS: its page gets 200 with its own title, description and canonical (this site's URL) instead of 404.
 * Our own story always wins, and the CMS is only asked for article paths we don't have.
 * Returns { status, html, cms }, where `cms` says whether the page shows a CMS story.
 */
export async function renderRouteHtmlWithCms(template, reqPath, { getArticle, getArticles }, cms = { getCmsArticle }) {
  const slug = articleSlugFromPath(reqPath);
  const story = slug && !getArticle(slug) ? await cms.getCmsArticle(slug) : null;
  const lookup = story ? (s) => (s === slug ? story : getArticle(s)) : getArticle;
  return { ...renderRouteHtml(template, reqPath, { getArticle: lookup, getArticles }), cms: Boolean(story) };
}

/** Our stories plus the CMS ones, for the sitemap. Ours win a slug clash; with no CMS stories `local` is returned as is. */
export async function withCmsArticles(local, cms = { getCmsArticles }) {
  return mergeCmsArticles(local, await cms.getCmsArticles());
}
