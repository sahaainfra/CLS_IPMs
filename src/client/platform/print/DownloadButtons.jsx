import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { toPdf } from "./toPdf";
import { toXlsx } from "./toXlsx";
import { signOff } from "./signOff";
export function DownloadButtons({ report, both = false }) {
  const [busy, set] = useState(false),
    [retry, fail] = useState("");
  async function download(format) {
    set(true);
    fail("");
    try {
      const doc = { ...report, signOff: signOff(report) };
      for (const type of format === "both" ? ["pdf", "xlsx"] : [format]) {
        const blob = type === "pdf" ? await toPdf(doc) : toXlsx(doc);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download =
          [
            doc.key,
            new Date().toISOString().slice(0, 10),
            doc.project === "All" ? "all" : doc.project,
          ].join("-") +
          "." +
          type;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
    } catch {
      fail(format);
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
          Download a sample page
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
      {busy && <span role="status">Preparing files…</span>}
      {retry && (
        <button onClick={() => download(retry)}>
          Download failed · Try again
        </button>
      )}
    </div>
  );
}
