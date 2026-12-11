// Generated from the Central CMS repo file site-client/cms-client.ts on 2026-12-11
// with node:module stripTypeScriptTypes. Do not edit here: change the source there and regenerate.
/**
 * Central CMS client for the five news websites.
 *
 * Copy this file into a site unchanged (a site written in plain JavaScript can strip the types with
 * node:module's stripTypeScriptTypes). It has no dependencies and no framework imports, so it runs in
 * Next.js server code, an Express server and `node --test`. Use it from server code only.
 *
 * Article bodies arrive as HTML. htmlToBlocks turns them into plain data (paragraphs, headings,
 * lists, quotes; bold, italic and web links) for the site to render with its own components, so no
 * HTML from the CMS is ever put into a page as HTML.
 */

                                                                                          
                                                                                       
                                                                       
                                                   

                             
             
               
                
                  
                     
                 
                       
                      
                           
                                                  
                 
                                                
                          
                          
                   
                          
                      
                                                                                           
                                               
 

                                                                                         

                                   
                                                                                  
                              
                                                              
               
                       
                                                                           
                                      
                                                           
                     
                                                    
                   
                                                                                             
                   
                                                                              
                        
                     
                                  
 

                            
                   
                                                                                                  
                                                      
                                                                                                        
                                                       
 

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WEB_URL = /^https?:\/\/\S+$/i;

export function createCmsClient(options                  )            {
  const base = (options.baseUrl ?? "").trim().replace(/\/+$/, "");
  const enabled = base !== "";
  const site = encodeURIComponent(options.site);
  const fetchImpl           = options.fetchImpl ?? ((url, init) => fetch(url, init               ));
  const timeoutMs = options.timeoutMs ?? 3_000;
  const cacheMs = options.cacheMs ?? 60_000;
  const staleMs = options.staleMs ?? 3_600_000;
  const retryAfterMs = options.retryAfterMs ?? 30_000;
  const now = options.now ?? Date.now;
  const log = options.log ?? ((message        ) => console.warn(message));
  const cache = new Map                                        ();
  /** When each request last failed, so a hung CMS costs one timeout per 30 s, not one per page view. */
  const failedAt = new Map                ();
  /** Requests in flight, shared by callers asking at the same moment. */
  const inFlight = new Map                                                   ();

  async function cached   (key        , load                  , fallback   )             {
    const hit = cache.get(key);
    const t = now();
    if (hit && t - hit.at < cacheMs) return hit.value     ;
    const lastResort = ()    => (hit && now() - hit.at < staleMs ? (hit.value     ) : fallback);
    const failed = failedAt.get(key);
    if (failed !== undefined && t - failed < retryAfterMs) return lastResort();

    let pending = inFlight.get(key);
    if (!pending) {
      pending = (async () => {
        try {
          const value = await load();
          cache.set(key, { at: now(), value });
          failedAt.delete(key);
          return { ok: true, value };
        } catch (err) {
          failedAt.set(key, now());
          log(`Central CMS: ${key} failed: ${err instanceof Error ? err.message : String(err)}`);
          return { ok: false };
        } finally {
          inFlight.delete(key);
        }
      })();
      inFlight.set(key, pending);
    }
    const result = await pending;
    return result.ok ? (result.value     ) : lastResort();
  }

  async function getJson(path        )                                                {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`no answer within ${timeoutMs} ms`)), timeoutMs);
    try {
      const res = await fetchImpl(`${base}${path}`, {
        ...options.fetchInit,
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      if (res.status === 404) return { notFound: true, body: null };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.text();
      try {
        return { notFound: false, body: JSON.parse(body) };
      } catch {
        throw new Error("the response is not JSON");
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    enabled,
    async listArticles(limit = 50) {
      if (!enabled) return [];
      const n = Math.min(Math.max(Math.trunc(limit) || 50, 1), 100);
      return cached(
        `articles?limit=${n}`,
        async () => {
          const { notFound, body } = await getJson(`/api/public/articles?website=${site}&limit=${n}`);
          if (notFound) throw new Error(`website "${options.site}" not found`);
          const list = isRecord(body) ? body.articles : undefined;
          if (!Array.isArray(list)) throw new Error("unexpected response");
          return list.map(toArticle).filter((a)                  => a !== null);
        },
        []                
      );
    },
    async getArticle(slug) {
      if (!enabled || typeof slug !== "string" || !SLUG.test(slug)) return null;
      return cached                   (
        `article ${slug}`,
        async () => {
          const { notFound, body } = await getJson(`/api/public/articles/${slug}?website=${site}`);
          if (notFound) return null;
          return toArticle(isRecord(body) ? body.article : null);
        },
        null
      );
    },
  };
}

// ---------------------------------------------------------------------------------------------
// API rows → CmsArticle

function isRecord(value         )                                   {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value         )         {
  return typeof value === "string" ? value.trim() : "";
}

function isoDate(value         )                {
  if (typeof value !== "string") return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function webUrl(value         )                {
  const v = text(value);
  return WEB_URL.test(v) ? v : null;
}

function shorten(value        , max = 280)         {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function findSource(blocks            )                       {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    if (block.type !== "p") continue;
    if (!/^source\s*:/i.test(inlinesToText(block.inlines))) continue;
    const links = block.inlines.filter((inline) => inline.href);
    if (links.length === 1 && links[0].href) return { name: links[0].text.trim(), url: links[0].href };
  }
  return null;
}

function toArticle(raw         )                    {
  if (!isRecord(raw)) return null;
  const id = text(raw.id);
  const slug = text(raw.slug);
  const title = text(raw.title);
  const publishedAt = isoDate(raw.published_at);
  if (!id || !SLUG.test(slug) || !title || !publishedAt) return null;

  const blocks = htmlToBlocks(typeof raw.content === "string" ? raw.content : "");
  const plain = blocksToText(blocks);
  const firstParagraph = blocks.find((b)                    => b.type === "p");
  const excerpt = text(raw.excerpt) || shorten(firstParagraph ? inlinesToText(firstParagraph.inlines) : "");
  const words = plain.join(" ").split(/\s+/).filter(Boolean).length;
  const category =
    isRecord(raw.category) && text(raw.category.slug) && text(raw.category.name)
      ? { slug: text(raw.category.slug), name: text(raw.category.name) }
      : null;
  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((tag) => (isRecord(tag) ? text(tag.name) : "")).filter(Boolean)
    : [];
  const imageUrl = webUrl(raw.featured_image);

  return {
    id,
    slug,
    title,
    excerpt,
    blocks,
    author: text(raw.author) || "Staff",
    publishedAt,
    updatedAt: isoDate(raw.updated_at),
    category,
    tags,
    imageUrl,
    imageAlt: imageUrl ? text(raw.image_alt) || null : null,
    seoTitle: text(raw.seo_title) || title,
    metaDescription: text(raw.meta_description) || excerpt,
    readMinutes: Math.max(1, Math.round(words / 200)),
    source: findSource(blocks),
  };
}

// ---------------------------------------------------------------------------------------------
// HTML → blocks

const ENTITIES                         = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  euro: "€",
  pound: "£",
};

function decodeEntities(value        )         {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity        ) => {
    if (entity[0] === "#") {
      const hex = entity[1] === "x" || entity[1] === "X";
      const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** Elements whose content is never shown. */
const DROPPED = new Set([
  "script", "style", "iframe", "noscript", "template", "svg", "math", "object", "embed",
  "head", "title", "select", "textarea", "button", "form", "canvas", "video", "audio",
]);
/** Elements that start and end a paragraph. */
const PARAGRAPHS = new Set([
  "p", "div", "section", "article", "header", "footer", "main", "aside", "figure", "figcaption",
  "pre", "table", "thead", "tbody", "tr", "td", "th", "dl", "dt", "dd", "address", "details", "summary",
]);
const HEADINGS                              = { h1: "h2", h2: "h2", h3: "h3", h4: "h3", h5: "h3", h6: "h3" };

const TOKEN =
  /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\?[^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|<|[^<]+/g;
const HREF = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;

function safeHref(attrs        )                     {
  const m = HREF.exec(attrs);
  if (!m) return undefined;
  const href = decodeEntities(m[1] ?? m[2] ?? m[3] ?? "").trim();
  return WEB_URL.test(href) ? href : undefined;
}

function sameFormat(a           , b           )          {
  return a.bold === b.bold && a.italic === b.italic && a.href === b.href;
}

/** Collapses whitespace across a run of inlines, trims the ends and merges neighbours that look alike. */
function tidy(inlines             )              {
  const out              = [];
  for (const inline of inlines) {
    let t = inline.text.replace(/\s+/g, " ");
    const prev = out[out.length - 1];
    if ((!prev || prev.text.endsWith(" ")) && t.startsWith(" ")) t = t.slice(1);
    if (!t) continue;
    if (prev && sameFormat(prev, inline)) prev.text += t;
    else out.push({ ...inline, text: t });
  }
  const last = out[out.length - 1];
  if (last) {
    last.text = last.text.trimEnd();
    if (!last.text) out.pop();
  }
  return out;
}

export function htmlToBlocks(html        )             {
  const blocks             = [];
  let current                                                              = null;
  let list                      = null;
  let listDepth = 0;
  let item                     = null;
  let heading                     = null;
  let quoteDepth = 0;
  let bold = 0;
  let italic = 0;
  const links                         = [];
  let dropTag                = null;
  let dropDepth = 0;

  const flush = () => {
    if (current) {
      const inlines = tidy(current.inlines);
      if (inlines.length) blocks.push({ type: current.type, inlines });
    }
    current = null;
  };
  const flushItem = () => {
    if (item && list) {
      const inlines = tidy(item);
      if (inlines.length) list.items.push(inlines);
    }
    item = null;
  };
  const flushList = () => {
    flushItem();
    if (list && list.items.length) blocks.push(list);
    list = null;
    listDepth = 0;
  };
  const append = (value        ) => {
    const inline            = { text: value };
    if (bold > 0) inline.bold = true;
    if (italic > 0) inline.italic = true;
    const href = links[links.length - 1];
    if (href) inline.href = href;
    if (list) {
      if (!item) item = [];
      item.push(inline);
      return;
    }
    if (!current) current = { type: heading ?? (quoteDepth > 0 ? "quote" : "p"), inlines: [] };
    current.inlines.push(inline);
  };

  for (const match of html.matchAll(TOKEN)) {
    const [token, closing, rawName, attrs = ""] = match;
    const name = rawName?.toLowerCase();

    if (dropTag) {
      if (name === dropTag) dropDepth += closing ? -1 : 1;
      if (dropDepth === 0) dropTag = null;
      continue;
    }
    if (!name) {
      if (token.startsWith("<!") || token.startsWith("<?")) continue;
      append(decodeEntities(token));
      continue;
    }
    if (!closing && DROPPED.has(name)) {
      if (!attrs.trimEnd().endsWith("/")) {
        dropTag = name;
        dropDepth = 1;
      }
      continue;
    }

    if (name === "br") {
      append(" ");
    } else if (name === "strong" || name === "b") {
      bold = Math.max(0, bold + (closing ? -1 : 1));
    } else if (name === "em" || name === "i") {
      italic = Math.max(0, italic + (closing ? -1 : 1));
    } else if (name === "a") {
      if (closing) links.pop();
      else links.push(safeHref(attrs));
    } else if (name === "ul" || name === "ol") {
      if (closing) {
        listDepth = Math.max(0, listDepth - 1);
        if (listDepth === 0) flushList();
      } else if (list) {
        listDepth++;
      } else {
        flush();
        list = { type: name, items: [] };
        listDepth = 1;
      }
    } else if (name === "li") {
      if (!list) {
        flush();
        list = { type: "ul", items: [] };
        listDepth = 1;
      }
      flushItem();
      if (!closing) item = [];
    } else if (HEADINGS[name]) {
      if (list) {
        append(" ");
        continue;
      }
      flush();
      heading = closing ? null : HEADINGS[name];
    } else if (name === "blockquote") {
      if (!list) flush();
      quoteDepth = Math.max(0, quoteDepth + (closing ? -1 : 1));
    } else if (PARAGRAPHS.has(name)) {
      if (list) append(" ");
      else flush();
    }
  }
  if (list) flushList();
  flush();
  return blocks;
}

export function inlinesToText(inlines             )         {
  return inlines.map((inline) => inline.text).join("");
}

/** One plain-text string per block; list items become "• item" (or "1. item") lines. */
export function blocksToText(blocks            )           {
  return blocks.map((block) => {
    if (!("items" in block)) return inlinesToText(block.inlines);
    const numbered = block.type === "ol";
    return block.items.map((item, i) => `${numbered ? `${i + 1}.` : "•"} ${inlinesToText(item)}`).join("\n");
  });
}
