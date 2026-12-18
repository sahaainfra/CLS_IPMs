import { numbering } from "./service.js";
export {
  numbering,
  issueNumber,
  ensureSeries,
  changeCategoryPrefix,
} from "./service.js";
export { assertCategoryPrefixChange, validateCode } from "./validators.js";
export const previewPath = "/core/numbering/preview";
export function mountNumbering(api, deps) {
  const service = numbering(deps);
  api.get(previewPath, (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json({ data: service.preview(req.actor, req.query) });
  });
}
