// The quality file of an element: pick the tower or the pier, then the element, see what
// is in the file and what is still open, and take it as a PDF. A zone comes as one ZIP.
import { useEffect, useState } from "react";
import { CircleAlert, Download, FileText, FolderArchive, Layers, TableProperties } from "lucide-react";
import { elementsPath } from "../../../shared/qaAdditions";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { qaText } from "./words";
import "./additions.css";
const good = ["Current", "Poured", "Passed", "Done", "Closed", "Test passed"],
  bad = ["Failed", "Missed", "Watch", "Open", "Test failed: do not use", "On quality hold", "Not in use any more", "Not shown"];
const Word = ({ word, t }) => (
  <span className="siteState" data-tone={good.includes(word) ? "good" : bad.includes(word) ? "bad" : undefined}>
    {t(word)}
  </span>
);
export default function ElementFiles({ actor, go, route, scope }) {
  const t = qaText(actor.language),
    phone = usePhone(),
    project = scope || "all",
    one = useServerData(!!route.id, elementsPath.slice(1) + "/" + route.id, "", undefined, "", true),
    [zone, pick] = useState(""),
    [search, find] = useState(""),
    all = useServerData(!route.id, elementsPath.slice(1), "", { projectId: project }, "", true),
    [preview, show] = useState(false),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    scrollTo(0, 0);
    fail("");
  }, [route.id]);
  async function take(path, query, name) {
    lock(true);
    fail("");
    try {
      const { blob } = await paperFile(path, query);
      saveBlob(blob, name);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const dossier = (x) => () => take(elementsPath.slice(1) + "/zone", { projectId: x.projectId, zone: x.zone }, `quality-files-${x.projectId}-${x.zone}.zip`),
    d = one.data,
    buttons = d && [
      <button key="pdf" type="button" className="primary" data-act="pdf" disabled={busy} onClick={() => take(elementsPath.slice(1) + "/" + d.key, { format: "pdf" }, `quality-file-${d.projectId}-${d.name}.pdf`)}>
        <Download size={16} aria-hidden="true" />
        {t("PDF")}
      </button>,
      <button key="look" type="button" data-act="preview" onClick={() => show(true)}>
        {t("Preview")}
      </button>,
      <button key="zone" type="button" data-act="zone" disabled={busy} onClick={dossier(d)}>
        <FolderArchive size={16} aria-hidden="true" />
        {t("All files of")} {d.zone}
      </button>,
    ];
  return (
    <div className="sitePage elementPage">
      <PageHeader
        title={d && route.id ? d.name : t("Element quality files")}
        parent={t(route.id ? "Element quality files" : "Quality")}
        glyph={<Layers />}
        t={t}
        back={() => (route.id ? go(elementsPath, "All", "", project) : go("/home", "All", "", scope))}
      />
      {error && (
        <p className="siteWarn" role="alert">
          {t(error)}
        </p>
      )}
      {busy && <p role="status">{t("The file is being made")}</p>}
      {route.id ? (
        d ? (
          <>
            <div className="siteScroll siteList" data-element={d.name}>
              {!phone && <div className="siteButtons">{buttons}</div>}
              <Contents d={d} t={t} />
              <Missing d={d} t={t} />
              {d.sections.map((s) => (
                <Section key={s.title} s={s} phone={phone} t={t} />
              ))}
            </div>
            {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
          </>
        ) : one.error ? (
          <ApiState error={one.error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : all.data ? (
        <List data={all.data} {...{ zone, pick, search, find, busy, dossier, t }} open={(x) => go(elementsPath, "All", x.key, x.projectId)} />
      ) : all.error ? (
        <ApiState error={all.error} t={t} />
      ) : (
        <p role="status">{t("Loading")}</p>
      )}
      {preview && d && (
        <PrintSheet
          plain
          path={elementsPath.slice(1) + "/" + d.key}
          extra={{ format: "pdf" }}
          fileName={`quality-file-${d.projectId}-${d.name}.pdf`}
          t={t}
          language={actor.language}
          close={() => show(false)}
        />
      )}
    </div>
  );
}
function List({ data, zone, pick, search, find, busy, dossier, open, t }) {
  const id = (x) => x.projectId + "|" + x.zone,
    rows = data.rows.filter((r) => (!zone || id(r) === zone) && r.name.toLowerCase().includes(search.trim().toLowerCase())),
    groups = data.zones.filter((z) => rows.some((r) => id(r) === id(z)));
  return (
    <div className="siteScroll siteList">
      <Toolbar
        t={t}
        search={<input type="search" placeholder={t("Search an element")} aria-label={t("Search an element")} value={search} onChange={(e) => find(e.target.value)} />}
        tabs={
          <DeskTabs label={t("Tower or pier")}>
            {[null, ...data.zones].map((z) => (
              <button key={z ? id(z) : "all"} type="button" aria-pressed={zone === (z ? id(z) : "")} onClick={() => pick(z ? id(z) : "")}>
                {z ? z.zone : t("All")}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {groups.map((z) => (
        <section className="siteCard" key={id(z)} data-zone={z.zone}>
          <DeskSection title={z.zone} icon={Layers} count={z.elements} summary={z.projectId}>
            <ul className="siteRows">
              {rows
                .filter((r) => id(r) === id(z))
                .map((r) => (
                  <li key={r.key}>
                    <button type="button" className="workRow sitePick deskRow" data-row={r.name} onClick={() => open(r)}>
                      <span>
                        <b>{r.name}</b>
                      </span>
                      <FileText size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
            </ul>
            <div className="siteButtons">
              <button type="button" data-act="zone" disabled={busy} onClick={dossier(z)}>
                <FolderArchive size={15} aria-hidden="true" />
                {t("All files of")} {z.zone}
              </button>
            </div>
          </DeskSection>
        </section>
      ))}
      {!groups.length && (
        <p className="siteCard siteNote" role="status">
          {t("No element here")}
        </p>
      )}
    </div>
  );
}
const Contents = ({ d, t }) => (
  <section className="siteCard">
    <DeskSection title={t("Contents")} icon={TableProperties} summary={d.projectId}>
      <ul className="siteLevels" data-contents="">
        {d.contents.map((c) => (
          <li key={c.kind} data-kind={c.kind}>
            <span>
              <small>{t(c.kind)}</small>
              <b>{t(c.record)}</b>
            </span>
            <Word word={c.word} t={t} />
          </li>
        ))}
      </ul>
      {d.photos > 0 && (
        <p className="siteNote">
          {t("Photos")}: {d.photos}
        </p>
      )}
    </DeskSection>
  </section>
);
const Missing = ({ d, t }) => (
  <section className="siteCard" data-missing={d.missing.length}>
    <DeskSection title={t("Still open")} icon={CircleAlert} count={d.missing.length}>
      {d.missing.length ? (
        <ul className="siteLevels">
          {d.missing.map((m) => (
            <li key={m.kind + m.words}>
              <span>
                <small>{t(m.kind)}</small>
                {t(m.words)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="siteNote">{t("Nothing is open")}</p>
      )}
    </DeskSection>
  </section>
);
// On a phone each row is a small list of its fields, so that nothing goes sideways.
const Section = ({ s, phone, t }) => (
  <section className="siteCard" data-part={s.title}>
    <DeskSection title={t(s.title)} icon={FileText} count={s.rows.length} initial={false}>
      {phone ? (
        s.rows.map((r, i) => (
          <dl key={i} className="siteFacts elementRow">
            {s.columns
              .filter((c) => r[c.key])
              .map((c) => (
                <div key={c.key}>
                  <dt>{t(c.label)}</dt>
                  <dd>{t(r[c.key])}</dd>
                </div>
              ))}
          </dl>
        ))
      ) : (
        <div className="elementTable">
          <table>
            <thead>
              <tr>
                {s.columns.map((c) => (
                  <th key={c.key}>{t(c.label)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.rows.map((r, i) => (
                <tr key={i}>
                  {s.columns.map((c) => (
                    <td key={c.key}>{t(r[c.key])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DeskSection>
  </section>
);
