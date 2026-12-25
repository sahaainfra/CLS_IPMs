// A paper of the server: its pages for the preview, or the PDF itself.
async function load(path, query) {
  const params = new URLSearchParams(
    Object.entries(query).filter(([, v]) => v !== undefined && v !== ""),
  );
  const res = await fetch("/api/v1/" + path + "?" + params, {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw Object.assign(Error(body.error?.message || "Download failed"), {
      status: res.status,
    });
  }
  return res;
}
export async function paperPages(path, query = {}) {
  const res = await load(path, { ...query, view: "pages" });
  return (await res.json()).data;
}
export async function paperFile(path, query = {}) {
  const res = await load(path, query);
  return {
    blob: await res.blob(),
    faults: Number(res.headers.get("X-Print-Check")) || 0,
  };
}
export function saveBlob(blob, fileName) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
