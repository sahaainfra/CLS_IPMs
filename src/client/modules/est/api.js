import { api } from "../../platform/api/client";
export const est = {
  create: (body, key) => api("est/estimates", { body, method: "POST", key }),
  reprice: ({ id, version, project }) =>
    api("est/estimates/" + id + "/reprice", {
      method: "POST",
      body: { projectId: project, version },
    }),
  resources: (id) => "est/estimates/" + id + "/resources",
};
export function parsePasted(text) {
  const fields = text
    .split(/\r?\n/)
    .filter((s) => s.trim())
    .map((s) => s.split(s.includes("\t") ? "\t" : ",").map((x) => x.trim()));
  if (/^(code|section)$/i.test(fields[0]?.[0])) fields.shift();
  return fields.map((values) => {
    const full = values.length >= 6;
    const [section, sectionName, code, title, unit, qty, rate, workCode] = full
      ? values
      : [undefined, undefined, ...values];
    return {
      section,
      sectionName,
      code,
      title,
      unit,
      workCode,
      quantity: /^\d+(\.\d{1,3})?$/.test(qty)
        ? Math.round(Number(qty) * 1000)
        : null,
      rate: !rate
        ? null
        : /^\d+(\.\d{1,2})?$/.test(rate)
          ? Math.round(Number(rate) * 100)
          : -1,
    };
  });
}
