import { logoUrl } from "./useLetterhead";
import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { toPdf } from "./toPdf";
import { toXlsx } from "./toXlsx";
import { downloadRequest, signedReport } from "./signOff";
export async function saveDownload(report, request) {
  const doc = await signedReport(report, request);
  if (doc.company.logoFileId && request.type === "pdf") {
    const url = await logoUrl(doc.company.logoFileId);
    if (url) {
      const res = await fetch(url);
      if (res.ok) doc.logoBytes = new Uint8Array(await res.arrayBuffer());
    }
  }
  const blob = request.type === "pdf" ? await toPdf(doc) : toXlsx(doc);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = doc.fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function DownloadButtons({
  report,
  both = false,
  t = (v) => v,
  formats = ["xlsx", "pdf"],
  onSaved = () => {},
}) {
  const [busy, set] = useState(false),
    [retry, fail] = useState(null);
  async function download(format) {
    set(true);
    fail(null);
    let requests;
    try {
      const document = typeof report === "function" ? await report() : report;
      requests = Array.isArray(format)
        ? format
        : (format === "both" ? ["pdf", "xlsx"] : [format]).map((type) =>
            downloadRequest(document, type),
          );
      while (requests.length) {
        const request = requests[0];
        await saveDownload(document, request);
        onSaved();
        requests.shift();
      }
    } catch {
      fail(requests ?? format);
    } finally {
      set(false);
    }
  }
  return (
    <div className="chips downloads" aria-busy={busy}>
      {both && (
        <button
          disabled={busy}
          className="primary"
          onClick={() => download("both")}
        >
          {t("Download a sample page")}
        </button>
      )}
      {formats.includes("xlsx") && (
        <button disabled={busy} onClick={() => download("xlsx")}>
          <FileSpreadsheet size={18} />
          {t("Excel")}
        </button>
      )}
      {formats.includes("pdf") && (
        <button disabled={busy} onClick={() => download("pdf")}>
          <FileText size={18} />
          {t("PDF")}
        </button>
      )}
      {busy && <span role="status">{t("Preparing files…")}</span>}
      {retry && (
        <button onClick={() => download(retry)}>
          {t("Download failed · Try again")}
        </button>
      )}
    </div>
  );
}
