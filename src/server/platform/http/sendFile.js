// A drawing opens in the browser, a report is saved. Neither may run anything.
export function sendFile(res, { bytes, type, fileName }) {
  const shown = /^(application\/pdf|image\/)/.test(type);
  res.set(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'",
  );
  res.attachment(fileName + (shown && type === "application/pdf" ? ".pdf" : ""));
  if (shown)
    res.set(
      "Content-Disposition",
      res.get("Content-Disposition").replace("attachment", "inline"),
    );
  return res.type(type).send(bytes);
}
