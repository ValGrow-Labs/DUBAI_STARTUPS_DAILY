// GET /api/cms/articles/:slug on Vercel. `npm start` serves the same route from server/index.js, with the same handler.
import { sendCmsArticle } from "../../../server/cms-routes.js";

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.status(405).send("Method not allowed.");
    return;
  }
  const slug = typeof req.query?.slug === "string" ? req.query.slug : "";
  await sendCmsArticle(req, res, slug);
}
