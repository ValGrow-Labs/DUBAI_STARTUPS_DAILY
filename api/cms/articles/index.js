// GET /api/cms/articles on Vercel. `npm start` serves the same route from server/index.js, with the same handler.
import { sendCmsArticles } from "../../../server/cms-routes.js";

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.status(405).send("Method not allowed.");
    return;
  }
  await sendCmsArticles(req, res);
}
