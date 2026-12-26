import { useEffect, useRef, useState } from "react";
import { api } from "../../platform/api/client";
import {
  enqueue,
  ownerKey,
  syncItem,
  discard,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { PhotoField } from "../../platform/forms/capture";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import {
  sections,
  missing,
  checklist,
  registerPath,
} from "../../../shared/registration";
import { cash } from "../../../shared/rupees";
import {
  roles,
  lists,
  columns,
  layout,
  proofSection,
  type,
  label,
  choices,
} from "./registrationForm";
function Field({ k, title, row, f, put, t, data }) {
  const values = choices(k, f, row, data),
    kind = type(k),
    text = label(t, title),
    v = row[k],
    many = ["projects", "trades", "approvedTrades"].includes(k);
  const [amount, setAmount] = useState(v == null ? "" : String(v / 100));
  if (values) {
    const options = Array.isArray(values)
      ? values.map((x) => [x, x])
      : Object.entries(values);
    if (many || ["class", "constitution", "gstStatus"].includes(k))
      return (
        <div className="scrWide">
          <strong>{text}</strong>
          <div className="scrChoices">
            {options.map(([code, name]) => {
              const picked = many ? v?.includes(code) : v === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={!!picked}
                  disabled={k === "projects" && code === data.project}
                  onClick={() =>
                    put(
                      many
                        ? picked
                          ? v.filter((x) => x !== code)
                          : [...(v || []), code]
                        : code,
                    )
                  }
                >
                  {t(name)}
                </button>
              );
            })}
          </div>
          {!options.length && t("Choose trades first")}
        </div>
      );
    return (
      <label>
        {text}
        <select value={v || ""} onChange={(e) => put(e.target.value)}>
          <option value="">{t("Choose")}</option>
          {options.map(([code, name]) => (
            <option key={code} value={code}>
              {t(name)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (kind === "checkbox")
    return (
      <label className="scrCheck">
        <input
          type="checkbox"
          checked={!!v}
          onChange={(e) => put(e.target.checked)}
        />
        {text}
      </label>
    );
  const money = kind === "decimal";
  return (
    <label>
      {text}
      <input
        autoComplete="off"
        name={k}
        type={money ? "text" : kind}
        inputMode={
          money
            ? "decimal"
            : ["pin", "accountNumber"].includes(k)
              ? "numeric"
              : undefined
        }
        value={money ? amount : (v ?? "")}
        onChange={(e) => {
          const value = e.target.value;
          if (money) {
            if (!/^\d*(\.\d{0,2})?$/.test(value)) return;
            setAmount(value);
          }
          put(
            value === ""
              ? ""
              : money
                ? Math.round(Number(value) * 100)
                : kind === "number"
                  ? Number(value)
                  : value,
          );
        }}
      />
    </label>
  );
}
function Group({ group, f, set, t, data }) {
  const person = roles[group],
    list = lists[group],
    rows = person ? [f[group] || {}] : list ? f[group] || [] : [f],
    spec = columns[person ? "people" : group];
  if (group === "gst" && f.gstStatus !== "REGISTERED") return null;
  const title =
    person ||
    list ||
    {
      licence: "Labour licence",
      insurance: "Insurance and safety",
      lower: "Lower deduction certificate",
    }[group];
  return (
    <>
      {title && (
        <div className="scrBetween">
          <strong>{t(title)}</strong>
          {list && (
            <button
              type="button"
              onClick={() => set({ ...f, [group]: [...rows, {}] })}
            >
              {t("Add")} · {t(title)}
            </button>
          )}
        </div>
      )}
      {rows.map((row, i) => (
        <div key={i} className={"scrGrid" + (list ? " scrRepeat" : "")}>
          {Object.entries(spec).map(([k, name]) => (
            <Field
              key={k}
              {...{ k, row, f, t, data }}
              title={
                name +
                (person &&
                group !== "accounts" &&
                ["name", "mobile"].includes(k)
                  ? "*"
                  : "")
              }
              put={(v) => {
                const changed = { ...row, [k]: v };
                if (k === "trades")
                  changed.approvedTrades =
                    f.approvedTrades?.filter((x) => v.includes(x)) || [];
                if (k === "gstStatus" && v === "REGISTERED" && !f.gst?.length)
                  changed.gst = [{}];
                if (k === "trade") delete changed.unit;
                set(
                  list
                    ? {
                        ...f,
                        [group]: rows.map((r, n) => (n === i ? changed : r)),
                      }
                    : person
                      ? { ...f, [group]: changed }
                      : changed,
                );
              }}
            />
          ))}
          {list && (
            <button
              type="button"
              onClick={() => {
                const next = { ...f, [group]: rows.filter((_, n) => n !== i) };
                if (["gst", "works"].includes(group)) {
                  const prefix = group === "gst" ? "gst" : "completion",
                    docs = { ...f.documents };
                  for (let n = i; n < rows.length; n++)
                    docs[prefix + n] = docs[prefix + (n + 1)];
                  next.documents = docs;
                }
                set(next);
              }}
            >
              {t("Remove")}
            </button>
          )}
        </div>
      ))}
    </>
  );
}
export function RegistrationEntry({ actor, data, record: r, t, go, back }) {
  const phone = usePhone(),
    projectId = data.project,
    change = r?.canChange,
    initial = r?.proposed || { projects: [projectId], documents: {} };
  const [f, set] = useState(initial),
    [part, select] = useState(0),
    [partner, choose] = useState(""),
    [error, fail] = useState(""),
    [warning, warn] = useState(""),
    [busy, lock] = useState(false),
    [uploads, attach] = useState({}),
    [reason, explain] = useState(r?.reason || "");
  const gaps = missing(f, data.rules),
    proofs = checklist(f, data.rules),
    key = useRef(crypto.randomUUID());
  const gstins = JSON.stringify(f.gst?.map((row) => row.gstin) || []);
  useEffect(() => {
    if (!navigator.onLine) {
      warn("");
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const values = JSON.parse(gstins).filter(Boolean);
        if (!values.length) values.push("");
        for (const gstin of values) {
          const b = {
            projectId,
            id: r?.id,
            pan: f.pan,
            gstin,
            accountNumber: f.accountNumber,
          };
          if (!b.pan && !gstin && !b.accountNumber) continue;
          const answer = await api("ctr/subcontractors/check", {
            method: "POST",
            body: b,
          });
          if (answer.warning) {
            if (active) warn(answer.warning);
            return;
          }
        }
        if (active) warn("");
      } catch (x) {
        if (active && navigator.onLine) warn(x.message);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [projectId, r?.id, f.pan, gstins, f.accountNumber]);
  function move(i) {
    select(i);
    requestAnimationFrame(() =>
      document.getElementById("scr" + i)?.scrollIntoView({ block: "start" }),
    );
  }
  async function save(send) {
    if (busy || warning) return;
    fail("");
    lock(true);
    const path =
        "ctr/subcontractors" +
        (r ? "/" + r.id + (change ? "/changes" : "") : ""),
      method = !r || change ? "POST" : "PATCH";
    const item = {
      key: key.current,
      owner: ownerKey(actor),
      registration: {
        path,
        method,
        body: {
          projectId,
          partner,
          version: r?.version,
          reason,
          fields: structuredClone(f),
        },
        uploads,
      },
    };
    try {
      if (send && gaps.flat().length) {
        fail(gaps.flat().map(t).join(" · "));
        move(gaps.findIndex((x) => x.length));
        return;
      }
      await enqueue(item);
      const saved = await syncItem(item, sendFile);
      if (saved.queued) {
        key.current = crypto.randomUUID();
        fail(t("Draft queued on this device"));
        return;
      }
      const id = saved.result.id;
      if (send) {
        try {
          await api("ctr/subcontractors/" + id + "/submit", {
            method: "POST",
            body: {},
            key: key.current + "-submit",
          });
        } catch (e) {
          fail(e.message);
          go(registerPath + "/" + id + "/edit", "All", "", projectId, {
            error: e.message,
          });
          return;
        }
      }
      go(registerPath + "/" + id, "All", "", projectId);
    } catch (e) {
      await discard(item);
      key.current = crypto.randomUUID();
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const submit = (
    <button
      className="primary"
      disabled={busy || !!warning}
      onClick={() => save(true)}
    >
      {t("Submit for approval")}
    </button>
  );
  const draft = (
    <button disabled={busy || !!warning} onClick={() => save(false)}>
      {t("Save draft")}
    </button>
  );
  const completeness = (i) =>
    gaps[i].length ? gaps[i].length + " " + t("missing") : t("Complete");
  const title = r
    ? change
      ? "Request change"
      : "Edit registration"
    : "Add subcontractor";
  return (
    <>
      <PageHeader
        t={t}
        title={t(title)}
        parent={r?.reference || t("Subcontractors")}
        back={back}
        primary={phone ? null : submit}
        secondary={phone && part === 0 ? null : draft}
      />
      {(warning || error) && (
        <div role="alert" className="scrAlert panel padBox">
          {warning || error}
        </div>
      )}
      {phone && (
        <div className="scrProgress">
          <select
            aria-label={t("Section")}
            value={part}
            onChange={(e) => move(+e.target.value)}
          >
            {sections.map((name, i) => (
              <option key={name} value={i}>
                {i + 1}/8 · {t(name)} · {completeness(i)}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="scrEntry">
        {!phone && (
          <nav className="panel scrIndex">
            {sections.map((name, i) => (
              <button
                key={name}
                className="workRow"
                onClick={() => move(i)}
                aria-current={i === part ? "step" : undefined}
              >
                <strong>
                  {String.fromCharCode(65 + i)} · {t(name)}
                </strong>
                <small>{completeness(i)}</small>
              </button>
            ))}
          </nav>
        )}
        <div className="scrStack">
          {layout.map((groups, i) =>
            phone && i !== part ? null : (
              <section
                key={i}
                id={"scr" + i}
                className="panel padBox scrSection"
              >
                <div className="scrBetween">
                  <h2>
                    {String.fromCharCode(65 + i)} · {t(sections[i])}
                  </h2>
                  <small>{completeness(i)}</small>
                </div>
                {i === 0 && !r && (
                  <label>
                    {t("Step 6 partner")}
                    <select
                      value={partner}
                      onChange={(e) => {
                        choose(e.target.value);
                        set({
                          ...f,
                          name:
                            data.partners.find((x) => x.code === e.target.value)
                              ?.name || "",
                        });
                      }}
                    >
                      <option value="">{t("New partner")}</option>
                      {data.partners.map((v) => (
                        <option key={v.code} value={v.code}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {i === 0 && r && r.kind !== "INITIAL" && (
                  <label>
                    {t("Reason")}
                    <input
                      value={reason}
                      onChange={(e) => explain(e.target.value)}
                    />
                  </label>
                )}
                {i === 6 && <small>{t("For comparison only")}</small>}
                {i === 7 && (
                  <small>
                    {t("A")} {">"} {cash(data.limits.B)} · {t("B")} ≤ {cash(data.limits.B)} · {t("C")}
                    ≤ {cash(data.limits.C)}
                  </small>
                )}
                {groups.map((group) => (
                  <Group key={group} {...{ group, f, set, t, data }} />
                ))}
                {proofs
                  .filter((d) => proofSection[d.type] === i)
                  .map((d) => {
                    const context = { projectId, purpose: "OTHER" };
                    const receive = (photo) => {
                      attach({
                        ...uploads,
                        [d.key]: {
                          file: photo.file,
                          facts: { ...photo.facts, ...context },
                        },
                      });
                      set({
                        ...f,
                        documents: {
                          ...f.documents,
                          [d.key]: {
                            ...f.documents?.[d.key],
                            fileId: "upload",
                          },
                        },
                      });
                    };
                    return (
                      <div key={d.key} className="scrProof">
                        <span>
                          <strong>{t(d.label)}</strong>
                          <small>
                            {t(d.required ? "Required" : "Optional")}
                            {d.fileId ? " · " + t("Attached") : ""}
                          </small>
                        </span>
                        {!["insurance", "licence", "lower"].includes(
                          d.type,
                        ) && (
                          <label>
                            {t("Valid to")}
                            <input
                              type="date"
                              value={d.validTo}
                              onChange={(e) =>
                                set({
                                  ...f,
                                  documents: {
                                    ...f.documents,
                                    [d.key]: {
                                      ...f.documents?.[d.key],
                                      validTo: e.target.value,
                                    },
                                  },
                                })
                              }
                            />
                          </label>
                        )}
                        <div className="scrChoices">
                          <PhotoField
                            label={t("Camera")}
                            language={actor.language}
                            {...{ context, receive }}
                          />
                          <PhotoField
                            gallery
                            label={t("Photo or PDF")}
                            language={actor.language}
                            {...{ context, receive }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </section>
            ),
          )}
          {!phone && (
            <div className="scrChoices">
              {draft}
              {submit}
            </div>
          )}
        </div>
      </div>
      {phone && (
        <PhoneActionBar t={t}>
          {part > 0 ? (
            <button onClick={() => move(part - 1)}>{t("Back")}</button>
          ) : (
            draft
          )}
          {part === 7 ? (
            submit
          ) : (
            <button className="primary" onClick={() => move(part + 1)}>
              {t("Next")}
            </button>
          )}
        </PhoneActionBar>
      )}
    </>
  );
}
