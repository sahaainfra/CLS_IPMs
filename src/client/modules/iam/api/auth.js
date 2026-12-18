export async function request(path, body = undefined) {
  const response = await fetch(
    "/api/v1/iam/" + path,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: {
            "Idempotency-Key": crypto.randomUUID(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
  );
  if (!response.ok)
    throw Object.assign(Error("Sign-in request failed"), {
      status: response.status,
    });
  return (await response.json()).data;
}
