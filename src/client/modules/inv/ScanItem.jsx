import { useState } from "react";
import { ScanLine } from "lucide-react";
import { readLabel } from "../../../shared/stores";
import { api } from "../../platform/api/client";
import { CodeScanner } from "../../platform/workdesk/ScanPhotoSheet";
import { Sheet } from "./Receipt";
// Reads the printed label of an item, and gives its store, its id and name.
export function ScanItem({ found, t }) {
  const [open, show] = useState(false);
  return (
    <>
      <button type="button" onClick={() => show(true)}>
        <ScanLine size={16} aria-hidden /> {t("Scan a label")}
      </button>
      {open && (
        <Sheet label={t("Scan a label")} close={() => show(false)} t={t}>
          <div className="sheetContents">
            <CodeScanner
              t={t}
              receive={async (value) => {
                const code = value.trim(),
                  place = readLabel(code);
                if (!place) throw Error("Record unavailable");
                const { name } = await api("ui/qr/resolve", {
                  query: { code },
                });
                found({ storeId: place[0], itemId: place[1], name });
                show(false);
              }}
            />
          </div>
        </Sheet>
      )}
    </>
  );
}
