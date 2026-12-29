import { useState } from "react";
import { count } from "../../../shared/shuttering";
import { cash } from "../../../shared/rupees";
import { PhotoRow, usePhotos } from "../inv/Documents";
import { milli, useSend } from "../proc/parts";
import { Form } from "./Forms";
import { Answers, Conditions, answerOf } from "./MoveForm";
// The lorry leaves the sending project.
export function Depart({ d, t, close, done }) {
  const { busy, send, error } = useSend("shut/moves/" + d.id, t);
  return (
    <Form
      title={"Dispatch"}
      label="Dispatch"
      {...{ t, close, busy, error }}
      submit={(f) =>
        send(
          "/dispatch",
          "POST",
          { vehicleNo: f.vehicle || undefined, ewayNo: f.eway || undefined },
          done,
        )
      }
    >
      <label>
        {t("Vehicle number")}
        <input name="vehicle" maxLength={20} defaultValue={d.vehicleNo ?? ""} />
      </label>
      <label>
        {t("E-way bill number")}
        <input
          name="eway"
          inputMode="numeric"
          pattern="[0-9]{12}"
          maxLength={12}
          required={d.eway?.needed}
        />
      </label>
      {d.eway?.needed && (
        <p>
          {t("Needed between two GST registrations from")}{" "}
          {cash(d.eway.leastPaise)}
        </p>
      )}
    </Form>
  );
}
// The receiving project counts every line.
export function Arrive({ d, t, actor, close, done }) {
  const { busy, send, error } = useSend("shut/moves/" + d.id, t),
    photos = usePhotos(),
    lines = d.lines.filter((l) => l.openMilli),
    [counts, write] = useState(() =>
      Object.fromEntries(
        lines.map((l) => [l.id, { READY: String(l.openMilli / 1000) }]),
      ),
    ),
    [who, answer] = useState(""),
    broken = lines.some((l) =>
      ["SCRAP", "LOST"].some((k) => Number(counts[l.id][k]) > 0),
    );
  return (
    <Form
      title={"Count and receive"}
      label="Receive"
      {...{ t, close, busy, error }}
      submit={async (f) => {
        const taken = await photos.send();
        send(
          "/receive",
          "POST",
          {
            lines: lines.map((l) => ({
              lineId: l.id,
              ...Object.fromEntries(
                Object.entries(counts[l.id])
                  .filter(([, n]) => Number(n) > 0)
                  .map(([k, n]) => [k, milli(n)]),
              ),
            })),
            ...(broken && { ...answerOf(who), reason: f.reason }),
            ...(taken.length && { photos: taken }),
          },
          done,
        );
      }}
    >
      {lines.map((l) => (
        <div className="shutCount" key={l.id}>
          <span>
            <b>{l.item}</b>
            <small>
              {count(l.openMilli)} {t(l.unitLabel)} {t("on the road")}
            </small>
          </span>
          <Conditions
            row={{ name: l.item, unit: l.unit, max: l.openMilli }}
            value={counts[l.id]}
            set={(v) => write({ ...counts, [l.id]: v })}
            t={t}
          />
        </div>
      ))}
      {broken && (
        <>
          <Answers people={d.people} value={who} change={answer} t={t} />
          <label>
            {t("What happened")}
            <input name="reason" required maxLength={300} />
          </label>
        </>
      )}
      <PhotoRow
        {...{ actor, t }}
        project={d.toProject}
        taken={photos}
        purposes={[
          ["SHUT_PIECES", "Photo of the pieces"],
          ...(broken ? [["SHUT_DAMAGE", "Photo of the damage"]] : []),
        ]}
      />
    </Form>
  );
}
