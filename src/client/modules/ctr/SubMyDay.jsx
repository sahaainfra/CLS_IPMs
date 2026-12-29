import { useEffect, useState } from "react";
import {
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  FilePlus2,
  FileWarning,
  Landmark,
  PenLine,
  Receipt,
  Ruler,
  Wallet,
} from "lucide-react";
import { say as word } from "../../../shared/words/say";
import { fullDate } from "../../../shared/longDate";
import { debitPath } from "../../../shared/debitNotes";
import { subDayPath } from "../../../shared/subApprovals";
import { subHomePath } from "../../../shared/subcontracts";
import { pendingFiles } from "../../platform/device/syncQueue";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Projects } from "./closingParts";
import { Word } from "./labourParts";
import "./subLabour.css";
import "./measurements.css";
import "./debitNotes.css";
import "./closing.css";
import "./approvals.css";
const icons = {
  measure: Ruler,
  sign: PenLine,
  refused: FileWarning,
  bill: Receipt,
  returned: Receipt,
  waiting: ClipboardList,
  unanswered: FileWarning,
  disputed: FileWarning,
  retention: Wallet,
  guarantees: Landmark,
};
// Measurements that were written without signal wait on this phone.
function useDrafts(actor) {
  const [rows, set] = useState([]);
  useEffect(() => {
    let active = true;
    const read = () =>
      pendingFiles(actor)
        .then((all) => active && set(all.filter((x) => x.jms)))
        .catch(() => {});
    read();
    window.addEventListener("cls-file-queue", read);
    return () => {
      active = false;
      window.removeEventListener("cls-file-queue", read);
    };
  }, [actor]);
  return rows;
}
const draftName = ({ jms }, t) =>
  jms.body.location ||
  jms.body.lines?.[0]?.description ||
  t("Measurement sheet");
// The day of the Site Engineer and of the Quantity Surveyor, in the order of
// the work.
export default function SubMyDay({ actor, go, scope, hasPath }) {
  const t = (key, values = {}) => word(actor.language, key, values),
    phone = usePhone(),
    [version, refresh] = useState(0),
    drafts = useDrafts(actor),
    { data, error } = useServerData(
      true,
      "ctr/my-day",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    );
  useEffect(() => {
    const again = () => refresh((n) => n + 1);
    window.addEventListener("cls-files-synced", again);
    return () => window.removeEventListener("cls-files-synced", again);
  }, []);
  const start = (path) => () => go(path, "All", "", data.project),
    make = (may, path, label, Icon, main = false) =>
      may &&
      hasPath(path) && (
        <button
          key={path}
          type="button"
          className={main ? "deskAction primary" : "deskAction"}
          onClick={start(path)}
        >
          <Icon size={16} aria-hidden="true" />
          {t(label)}
        </button>
      );
  const buttons = data
    ? [
        make(data.canMeasure, "/ctr/measurements/new", "Measure", Ruler, true),
        make(data.canBill, "/ctr/sub-bills/new", "New bill", FilePlus2, true),
        make(data.canDebit, debitPath + "/new", "Debit note", FileWarning),
      ].filter(Boolean)
    : [];
  const filled = data?.sections.filter((x) => x.rows.length) ?? [];
  return (
    <div className="jmsPage jmsStack notePage closingPage subDay">
      <PageHeader
        title={t("Subcontracts day")}
        t={t}
        glyph={<CalendarDays />}
        back={() => go(subHomePath, "All", "", scope)}
        primary={phone ? null : (buttons[0] ?? null)}
        secondary={phone ? null : (buttons[1] ?? null)}
      />
      {!data ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      ) : (
        <>
          {(!scope || scope === "all") && data.projects.length > 1 && (
            <Projects
              d={data}
              t={t}
              change={(p) => go(subDayPath, "All", "", p)}
            />
          )}
          {drafts.length > 0 && (
            <section className="noteCard" role="status">
              <p className="noteWords">
                <strong>{t("Saved on this phone, sends when online")}</strong>
                <br />
                <small>{drafts.map((d) => draftName(d, t)).join(", ")}</small>
              </p>
            </section>
          )}
          {!filled.length && (
            <section className="noteCard">
              <p className="noteEmpty" role="status">
                <CalendarCheck size={16} aria-hidden="true" />{" "}
                {t("Nothing waits today")}
              </p>
            </section>
          )}
          <div className="subRules">
            {filled.map((x) => (
              <section key={x.key} className="noteCard" data-section={x.key}>
                <DeskSection
                  title={t(x.title)}
                  icon={icons[x.key]}
                  count={x.rows.length}
                  summary={x.note && t(x.note)}
                >
                  {x.rows.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className="workRow closingItem"
                      onClick={() => {
                        location.hash = r.link;
                      }}
                    >
                      <span>
                        <b>{r.title}</b>
                        <small>{r.detail}</small>
                      </span>
                      <span className="closingState">
                        {r.status && (
                          <Word t={t} text={r.status} bad={!!r.late} />
                        )}
                        {r.who && <small>{r.who}</small>}
                        {r.due && <small>{fullDate(r.due)}</small>}
                        {r.days >= 0 && (
                          <small>{t("Ends in {n} days", { n: r.days })}</small>
                        )}
                      </span>
                    </button>
                  ))}
                </DeskSection>
              </section>
            ))}
          </div>
          {phone && buttons.length > 0 && (
            <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
          )}
        </>
      )}
    </div>
  );
}
