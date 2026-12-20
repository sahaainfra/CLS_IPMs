export async function workflowRequest(path, body = undefined) {
  const response = await fetch(
    "/api/v1/workflow/" + path,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify(body),
        },
  );
  if (!response.ok) throw Error((await response.json()).error?.message || "Workflow request failed");
  return (await response.json()).data;
}
export const documentQuery = (docType, docId) =>
  new URLSearchParams({ docType, docId }).toString();
