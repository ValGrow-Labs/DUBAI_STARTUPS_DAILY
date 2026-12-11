/**
 * Public lists: the site's own stories plus Central CMS stories, newest first.
 * The site's story wins when a slug is in both. Shared by the site and the tests (no imports here).
 */
const newestFirst = (a, b) =>
  a.date !== b.date ? (a.date < b.date ? 1 : -1) : String(b.publishedAt || "").localeCompare(String(a.publishedAt || ""));

export function mergeCmsArticles(local, cms) {
  if (!Array.isArray(cms) || !cms.length) return local;
  const own = new Set(local.map((a) => a.slug));
  const extra = cms.filter((a) => a && typeof a.slug === "string" && !own.has(a.slug));
  if (!extra.length) return local;
  return [...local, ...extra].sort(newestFirst);
}
