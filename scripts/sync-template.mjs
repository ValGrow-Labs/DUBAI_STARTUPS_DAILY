import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderRouteHtml, getLocalArticleBySlug, getLocalArticlesForSitemap } from "../server/seo.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distHtmlPath = path.join(root, "dist", "index.html");

const builtHtml = fs.readFileSync(distHtmlPath, "utf8");

// Enrich static dist/index.html with homepage JSON-LD (Organization + WebSite) and deduplicated meta tags.
const { html: homeHtml } = renderRouteHtml(builtHtml, "/", {
  getArticle: getLocalArticleBySlug,
  getArticles: getLocalArticlesForSitemap,
});
fs.writeFileSync(distHtmlPath, homeHtml, "utf8");
console.log("[build-seo] Synced dist/index.html");
