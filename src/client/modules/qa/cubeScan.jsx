// The QR labels of the cubes: print them for a pour, and scan a cube before its result.
import { useState } from "react";
import { ScanLine } from "lucide-react";
import { labelSizes } from "../../../shared/qaAdditions";
import { api } from "../../platform/api/client";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { Overlay } from "../../platform/shell/ShellParts";
import { readCode } from "../../platform/workdesk/ScanPhotoSheet";
import { moment } from "./rfiParts";
import { EntryForm } from "./testParts";
import "./additions.css";
/** Reads one label and answers what the server says of that cube. testId: the test whose
 * result is being entered, so that a cube of another age is refused.
 * @param {{testId?:string,found:(cube:any)=>void,t:any}} props */
export function ScanField({ testId = undefined, found, t }) {
  const [code, type] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  async function look(value) {
    if (!value?.trim()) return;
    lock(true);
    fail("");
    try {
      found(await api("qa/cubes/by-qr", { query: { code: value.trim(), ...(testId && { testId }) } }));
      type("");
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  async function picture(e) {
    const [file] = e.target.files;
    e.target.value = "";
    if (!file) return;
    try {
      await look(await readCode(file));
    } catch {
      fail("No label can be read on this picture. Come closer, or type the code");
    }
  }
  return (
    <div className="cubeScan">
      <label>
        {t("Scan the label of a cube")}
        <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={picture} />
      </label>
      <label>
        {t("Code of the label")}
        <span>
          <input
            value={code}
            autoComplete="off"
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              look(code);
            }}
          />
          <button type="button" disabled={busy} onClick={() => look(code)}>
            {t("Use code")}
          </button>
        </span>
      </label>
      {error && <p role="alert">{t(error)}</p>}
    </div>
  );
}
export function ScanCube({ found, t }) {
  const [open, show] = useState(false);
  return (
    <>
      <button type="button" className="primary" data-act="scan" onClick={() => show(true)}>
        <ScanLine size={16} aria-hidden="true" />
        {t("Scan cube")}
      </button>
      {open && (
        <Overlay title={t("Scan cube")} close={() => show(false)} t={t}>
          <div className="siteForm qaForm">
            <ScanField
              found={(x) => {
                show(false);
                found(x);
              }}
              t={t}
            />
            <div className="siteActs">
              <button type="button" onClick={() => show(false)}>
                {t("Close")}
              </button>
            </div>
          </div>
        </Overlay>
      )}
    </>
  );
}
export function LabelForm({ d, ...props }) {
  const { t } = props,
    x = d.labels;
  return (
    <EntryForm
      {...props}
      title={t("Print labels")}
      press="Print labels"
      save={async (v, send) => {
        await send("qa/cubes/labels", { pourCardId: d.id });
        const { blob } = await paperFile("qa/cubes/labels", { pourCardId: d.id, size: v.size });
        saveBlob(blob, `cube-labels-${d.reference}.pdf`);
      }}
    >
      <p>
        <b>{d.reference}</b> · {d.title}
        <small data-labels={x.labels}>
          {`${x.labels} ${t("labels")} = ${x.sets} ${t("sets")} × 3 ${t("cubes")} × ${x.ages.join(", ")} ${t("days")}`}
        </small>
        {x.printedAt && (
          <small>
            {t("Printed")} {moment(x.printedAt)}
          </small>
        )}
      </p>
      <label>
        {t("Size of the labels")}
        <select name="size" defaultValue="a4">
          {Object.entries(labelSizes).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <p className="siteNote">{t("One label for each cube. At the test the label is scanned before the result.")}</p>
    </EntryForm>
  );
}
