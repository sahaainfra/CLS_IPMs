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
