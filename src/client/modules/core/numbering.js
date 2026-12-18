export async function previewCode(series, projectId, signal) {
  const query = new URLSearchParams({ series });
  if (projectId) query.set("projectId", projectId);
  const response = await fetch("/api/v1/core/numbering/preview?" + query, {
    signal,
    cache: "no-store",
  });
  if (!response.ok) throw Error("Preview unavailable");
  return (await response.json()).data;
}
