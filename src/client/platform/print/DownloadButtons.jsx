import { logoUrl } from "./useLetterhead";
import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { toPdf } from "./toPdf";
import { toXlsx } from "./toXlsx";
import { downloadRequest, signedReport } from "./signOff";
export function DownloadButtons({ report, both = false, t = (v) => v }) {
  const [busy, set] = useState(false),
    [retry, fail] = useState(null);
  async function download(format) {
    set(true);
    fail(null);
    const requests = Array.isArray(format)
      ? format
      : (format === "both" ? ["pdf", "xlsx"] : [format]).map((type) =>
          downloadRequest(report, type),
        );
    try {
      while (requests.length) {
        const request = requests[0];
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
        requests.shift();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
    } catch {
      fail(requests);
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
      <button disabled={busy} onClick={() => download("xlsx")}>
        <FileSpreadsheet size={18} />
        Excel
      </button>
      <button disabled={busy} onClick={() => download("pdf")}>
        <FileText size={18} />
        PDF
      </button>
      {busy && <span role="status">{t("Preparing files…")}</span>}
      {retry && (
        <button onClick={() => download(retry)}>
          {t("Download failed · Try again")}
        </button>
      )}
    </div>
  );
}
