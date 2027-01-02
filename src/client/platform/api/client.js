import { displayError } from "../../../shared/words/serverWording.js";
const states = {
  403: "forbidden",
  404: "missing",
  409: "conflict",
  422: "invalid",
};
export async function api(
  path,
  {
    method = "GET",
    project = "",
    body = undefined,
    signal = undefined,
    key = "",
    owner = "",
    query = undefined,
  } = {},
) {
  if (
    !/^\w[\w/-]*$/.test(path) &&
    !/^core\/words\/(?:[\w.!~*()'\-]|%[A-F\d]{2})+(?:\/(?:correct|review))?$/.test(path) &&
    !/^pay\/runs\/(?:[\w-]|%3A)+$/.test(path) &&
    !/^rmc\/[\w-]+\/(?:[\w-]|%3A)+(?:\/[\w-]+)?$/.test(path) &&
    !/^workflow\/definitions\/(?:[\w-]|%3A)+\/activate$/.test(path) &&
    !/^plant\/equipment\/(?:[\w-]|%3A)+(?:\/(?:documents|tag|history|service-visits|service-cost))?$/.test(path) &&
    !/^mdm\/(?:item-categories\/(?:[\w-]|%3A)+\/history|items\/(?:[\w-]|%3A)+\/gst)$/.test(path) &&
    !/^core\/document-formats\/(?:[\w-]|%2F|%3A)+\/revisions$/.test(path) &&
    !/^inv\/reorder(?:-levels)?\/[\w-]+\/(?:[\w-]|%3A)+(?:\/(?:suggest|dismiss))?$/.test(path) &&
    !/^fin\/settings\/accounts\/[a-z]+(?:\.\w+)+$/.test(path) &&
    !/^fin\/parties\/[a-z]+\/(?:[\w.-]|%[A-F\d]{2})+(?:\/statement)?$/.test(path) &&
    !/^fin\/centres\/(?:[\w-]|%[A-F\d]{2})+(?:\.(?:[\w-]|%[A-F\d]{2})+)*\/statement$/.test(path) &&
    !/^approvals\/[\w.]+\/(?:[\w.-]|%[A-F\d]{2})+$/.test(path) &&
    !/^ntf\/approval-(?:routes|follows)\/[\w.]+$/.test(path) &&
    !/^fin\/retention\/(?:[\w-]|%3A)+\/release$/.test(path) &&
    !/^ui\/agentic\/(?:suggestions\/)?[\w:-]+\/[\w-]+$/.test(path)
  )
    throw Error("Expected a relative API path");
  /** @type {Record<string,string>} */
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["Idempotency-Key"] = key || crypto.randomUUID();
  if (owner) headers["X-Upload-Owner"] = owner;
  // What a page does not know yet is left out, never sent as the word "undefined".
  const params = new URLSearchParams(query);
  for (const [name, value] of Object.entries(query ?? {}))
    if (value === undefined) params.delete(name);
  if (project) params.set("projectId", project);
  const suffix = params.size ? "?" + params : "";
  const response = await fetch("/api/v1/" + path + suffix, {
    method,
    headers,
    credentials: "same-origin",
    cache: "no-store",
    signal,
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(Error(displayError(result.error, globalThis.document?.documentElement.lang)), {
      apiMessage: result.error?.message,
      code: result.error?.code,
      state: states[response.status] || "unavailable",
      status: response.status,
      fields: result.error?.details?.fields ?? {},
      conflict: result.error?.details?.conflict,
    });
  return result.data;
}
