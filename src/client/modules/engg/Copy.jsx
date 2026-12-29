import { useState } from "react";
import { Check, Copy as CopyIcon, History } from "lucide-react";
import { transmittalPath, transmittalsPath } from "../../../shared/enggMovement";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Attachments, FileLinks, RecordTimeline } from "../../platform/workdesk/RecordThread";
import { useSend } from "../proc/parts";
import { OpenFile, rev, State, useWords } from "./drawingParts";
import { Fact } from "./movementParts";
import { useUpload } from "./TransmittalForms";
import "./engg.css";
import "./register.css";
import "./submittals.css";
import "./movement.css";
// One controlled copy. The holder opens the drawing, may photograph the file at
// the site, and says that the copy arrived.
export default function Copy(props) {
  return <Record key={props.route.id} {...props} />;
}
function Record({ actor, route, go, scope }) {
  const { t, dates } = useWords(actor),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [photo, take] = useState([]),
    { busy, send, error: refused } = useSend("engg/", t),
    { uploading, failed, upload } = useUpload(actor, t),
    { data: d, error } = useServerData(
      !!route.id,
      "engg/copies/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    head = (more) => (
      <PageHeader
        title={t("Controlled copy")}
        parent={t("Transmittals and copies")}
        glyph={<CopyIcon />}
        t={t}
        back={() => go(transmittalsPath, "All", "", scope)}
        {...more}
      />
    );
  if (!d)
    return (
      <div className="enggPage dspPage regPage movePage">
        {head()}
        {error || !route.id ? (
          <ApiState error={error ?? { state: "missing" }} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )}
      </div>
    );
  const done = d.canAcknowledge && (
      <button
        type="button"
        className="primary"
        disabled={busy || uploading}
        onClick={async () => {
          const ids = await upload(photo);
          if (ids)
            await send(
              "copies/" + d.id + "/acknowledge",
              "POST",
              { device: phone ? "PHONE" : "WEB", photoId: ids[0] },
              () => refresh((n) => n + 1),
            );
        }}
      >
        <Check size={16} aria-hidden="true" />
        {t("Acknowledge")}
      </button>
    ),
    file = d.fileUrl && (
      <OpenFile url={d.fileUrl} label={t("Open drawing")} main={!done} />
    );
  return (
    <div className="enggPage dspPage regPage movePage">
      {head({ primary: phone ? null : done || file, secondary: phone || !done ? null : file })}
      {refused}
      {failed}
      <div className="dspColumns">
        <section className="enggCard dspMain">
          <div className="dspBand">
            <span>
              <strong>
                {d.number} {rev(d.revision)}
              </strong>
              {[d.title, d.replaces && t("replaces {revision}", { revision: rev(d.replaces) })]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <State word={d.word} t={t} />
          </div>
          {d.replacedBy && (
            <p className="moveBack" role="note">
              {t("replaced by {revision} on {date}", {
                revision: rev(d.replacedBy),
                date: dates(d.replacedAt),
              })}
            </p>
          )}
          <dl className="dspFacts">
            {!d.fileUrl && <Fact name={t("Drawing")}>{t("No file yet")}</Fact>}
            <Fact name={t("Held by")}>{d.holder}</Fact>
            {d.place && <Fact name={t("Place")}>{d.place}</Fact>}
            <Fact name={t("Date sent")}>{dates(d.sentAt)}</Fact>
            {d.letter && (
              <Fact name={t("Transmittal")}>
                <button
                  type="button"
                  className="moveLink"
                  onClick={() => go(transmittalPath, "All", d.letter.id, d.projectId)}
                >
                  {d.letter.reference}
                </button>
              </Fact>
            )}
            {d.at && (
              <Fact name={t("Acknowledged")}>
                {dates(d.at)}
                <small>
                  {[d.by, t(d.device === "PHONE" ? "on the phone" : "on the web")]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </Fact>
            )}
            {d.photo && (
              <Fact name={t("Photo of the site file")}>
                <FileLinks files={[{ id: "photo", ...d.photo }]} />
              </Fact>
            )}
          </dl>
          {d.canAcknowledge && (
            <div className="dspPad">
              <Attachments
                label="Photo of the site file"
                list={photo}
                change={(list) => take(list.slice(-1))}
                projectId={d.projectId}
                language={actor.language}
              />
            </div>
          )}
          {d.word !== "Acknowledged" && !d.canAcknowledge && !d.replacedBy && (
            <p className="dspEmpty">
              {t("The holder acknowledges this copy.")}
            </p>
          )}
        </section>
        <section className="enggCard" data-card="history">
          <DeskSection title={t("History")} icon={History} initial={!phone}>
            <RecordTimeline rows={d.history} language={actor.language} />
          </DeskSection>
        </section>
      </div>
      {phone && (file || done) && (
        <PhoneActionBar t={t}>
          {file}
          {done}
        </PhoneActionBar>
      )}
    </div>
  );
}
