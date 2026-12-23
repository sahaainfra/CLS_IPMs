// Error messages and request values can contain credentials. Keep only source
// locations from stack frames and route templates, never the interpolated URL.
function locations(error) {
  return String(error?.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at /.test(line))
    .map((line) =>
      line
        .match(
          /(?:src\/server\/|node_modules\/|node:)[\w./@-]+:\d+:\d+\)?$/,
        )?.[0]
        ?.replace(/\)$/, ""),
    )
    .filter(Boolean);
}

export function trackFailures(req, res, next) {
  res.once("finish", () => {
    if (res.statusCode !== 500) return;
    const stack = locations(res.locals.failure);
    const api = req.originalUrl.split("?")[0].startsWith("/api/v1/");
    const path =
      typeof req.route?.path === "string"
        ? (api ? "/api/v1" : "") + req.route.path
        : api
          ? "/api/v1/*"
          : "/*";
    console.error(
      JSON.stringify({
        time: new Date().toISOString(),
        requestId: req.id,
        method: req.method,
        path,
        userId: req.actor?.userId ?? null,
        status: 500,
        stack: stack.length ? stack : locations(new Error()),
      }),
    );
  });
  next();
}
