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
  } = {},
) {
  if (!/^\w[\w/-]*$/.test(path)) throw Error("Expected a relative API path");
  /** @type {Record<string,string>} */
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["Idempotency-Key"] = key || crypto.randomUUID();
  const query = project
    ? "?" + new URLSearchParams({ projectId: project })
    : "";
  const response = await fetch("/api/v1/" + path + query, {
    method,
    headers,
    credentials: "same-origin",
    cache: "no-store",
    signal,
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(Error(result.error?.message || "Request failed"), {
      state: states[response.status] || "unavailable",
      status: response.status,
      fields: result.error?.details?.fields ?? {},
    });
  return result.data;
}
