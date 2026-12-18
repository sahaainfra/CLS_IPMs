export async function request(path, body = undefined) {
  const response = await fetch(
    path === "me"
      ? "/api/v1/auth/me"
      : !["auth/forgot", "auth/reset", "auth/password"].includes(path)
        ? "/api/v1/" + path
        : "/api/v1/iam/" + path,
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
      details: (await response.json().catch(() => null))?.error?.details,
    });
  return (await response.json()).data;
}
