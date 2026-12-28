import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Copy, Plus, Hash } from "lucide-react";
import { api } from "../../platform/api/client";
import { FieldError } from "../../platform/workdesk/ApiState";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
import { uploadFile } from "../../platform/files/upload";
import { itemTypes } from "../../../shared/mdmPages";
import "../../platform/workdesk/codeCard.css";

const titles = [
  "What is it",
  "Name and details",
  "Tax and stock",
  "Photo and send",
];
const initial = (projectId) => ({
  projectId,
  itemType: itemTypes[0],
  name: "",
  attributes: {},
  categoryId: "",
  unit: "",
  conversions: [],
  brands: "",
  hsn: "",
  gst: "",
  stock: true,
  tracking: "None",
  shelfLife: "",
  scrapItem: "",
  reorderLevel: "",
  reorderQuantity: "",
  reason: "",
});
function useLookup(key, delay, attempt) {
  const [result, set] = useState(null);
  useEffect(() => {
    if (!key) return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      const [path, options] = JSON.parse(key);
      api(path, { ...options, signal: c.signal })
        .then((data) => {
          if (!c.signal.aborted) set({ key, data });
        })
        .catch((error) => {
          if (!c.signal.aborted) set({ key, error });
        });
    }, delay);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [key, delay, attempt]);
  return result?.key === key ? result : {};
}
export default function ItemForm({ data, actor, t, go, row }) {
  const [values, set] = useState(() =>
    row
      ? { ...initial(row.projectId), ...row.fields }
      : initial(data.projects[0].code),
  );
  const [part, move] = useState(0),
    [search, find] = useState(""),
    [photo, pick] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(null),
    [receipt, finish] = useState(null),
    [copied, copy] = useState(false),
    [attempt, retry] = useState(0),
    [ack, confirm] = useState(false);
  const [expanded, expand] = useState(false);
  const token = useRef(crypto.randomUUID());
  const form = useRef(null);
  const { projectId, categoryId, attributes, conversions } = values;
  const categories = data.categories.filter((x) => x.projectId === projectId);
  const category = categories.find((x) => x.id === categoryId);
  const options = (page) =>
    data.options.filter((x) => x.projectId === projectId && x.page === page);
  const gstLookup = useLookup(
    /^\d{4}(\d{2}){0,2}$/.test(values.hsn)
      ? JSON.stringify([
          "mdm/tax/gst",
          { project: projectId, query: { hsn: values.hsn } },
        ])
      : "",
    150,
    attempt,
  );
  useEffect(() => {
    if (gstLookup.data)
      set((prev) => (prev.gst ? prev : { ...prev, gst: gstLookup.data.code }));
  }, [gstLookup.data]);
  const preview = useLookup(
    categoryId
      ? JSON.stringify([
          "mdm/items/next-code",
          { project: projectId, query: { categoryId } },
        ])
      : "",
    0,
    attempt,
  );
  const lookup = useLookup(
    categoryId && /[\p{L}\d]/u.test(values.name)
      ? JSON.stringify([
          "mdm/items/check",
          {
            method: "POST",
            body: {
              projectId,
              categoryId,
              name: values.name,
              attributes,
              brands: values.brands,
              hsn: values.hsn,
              unit: values.unit,
              itemType: values.itemType,
            },
          },
        ])
      : "",
    600,
    attempt,
  );
  const matches = lookup.data?.matches || [];
  function patch(fields) {
    token.current = crypto.randomUUID();
    if (
      ["name", "attributes", "brands", "hsn", "categoryId", "projectId"].some(
        (k) => k in fields,
      )
    )
      confirm(false);
    set((prev) => ({ ...prev, ...fields }));
    fail(null);
  }
  function navigate(n) {
    move(n);
    requestAnimationFrame(() =>
      form.current?.scrollIntoView({ block: "start" }),
    );
  }
  function step(n) {
    const current = form.current.querySelector('[data-part="' + part + '"]');
    if (n > part) {
      const invalid = current.querySelector(":invalid");
      if (invalid) {
        invalid.reportValidity();
        return;
      }
      if (part === 1 && matches.length && !ack) {
        fail(Error("Review possible duplicates"));
        return;
      }
    }
    fail(null);
    navigate(n);
  }
  function choose(id) {
    const c = categories.find((x) => x.id === id);
    expand(false);
    patch({
      categoryId: id,
      attributes: {},
      unit: c?.unit || "",
      hsn: c?.hsn || "",
      gst: c?.hsn ? "" : c?.gst || "",
      itemType:
        c?.allowedTypes && !c.allowedTypes.split(",").includes(values.itemType)
          ? c.allowedTypes.split(",")[0]
          : values.itemType,
      conversions: [],
    });
  }
  function field(name, label, list = null, required = false, type = "text") {
    const props = {
      name,
      value: values[name],
      required,
      onChange: (e) =>
        patch({
          [name]: e.target.value,
          ...(name === "hsn" ? { gst: "" } : {}),
        }),
    };
    return (
      <label>
        {t(label)}
        {list ? (
          <select {...props}>
            <option value="">{t("Select")}</option>
            {list.map((x) => (
              <option key={x.code + x.name} value={x.code}>
                {t(x.code)}
                {x.name ? " · " + x.name : ""}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...props}
            type={type}
            maxLength={200}
            min={type === "number" ? 0 : undefined}
            step={
              type === "number" ? (name === "shelfLife" ? 1 : 0.001) : undefined
            }
          />
        )}
        <FieldError {...{ error, name, t }} />
      </label>
    );
  }
  const again = (
    <button type="button" onClick={() => retry((n) => n + 1)}>
      {t("Try again")}
    </button>
  );
  const open = (id) => go("/admin/items/item", "All", id, projectId);
  async function send(draft) {
    if (busy) return;
    if (matches.length && !ack) {
      fail(Error("Review possible duplicates"));
      navigate(1);
      return;
    }
    const invalid = form.current.querySelector(":invalid");
    if (invalid) {
      navigate(Number(invalid.closest("[data-part]").dataset.part));
      requestAnimationFrame(() => invalid.reportValidity());
      return;
    }
    wait(true);
    fail(null);
    try {
      let photoId;
      if (photo) {
        const upload = await uploadFile(
          actor,
          photo,
          "ITEM_PHOTO",
          "",
          photo.key,
        );
        if (upload.queued) throw Error("Photo queued. Retry when online.");
        photoId = upload.result.id;
      }
      const result = await api("mdm/items", {
        method: "POST",
        body: {
          ...values,
          id: row?.id,
          version: row?.version,
          draft,
          photoId,
          acknowledgeDuplicates: ack,
        },
        key: token.current + (draft ? "-draft" : "-send"),
      });
      if (draft) open(result.id);
      else {
        finish(result);
        window.scrollTo(0, 0);
      }
    } catch (e) {
      fail(e);
      if (
        e.status === 409 &&
        (e.apiMessage ?? e.message) === "Review possible duplicates"
      ) {
        retry((n) => n + 1);
        navigate(1);
      } else if (e.fields) {
        const key = Object.keys(e.fields)[0];
        const el = form.current.elements.namedItem(key);
        if (el) navigate(Number(el.closest("[data-part]").dataset.part));
      }
    } finally {
      wait(false);
    }
  }
  if (receipt)
    return (
      <article className="mdmBook panel padBox stack mdmReceipt">
        <PageHeader title={t("Submitted")} glyph={<Check size={20} />} />
        <p>
          {values.name} · {receipt.requestNo}
        </p>
        <strong>{receipt.preview}</strong>
        <small>{t("Preview only. The code is issued on approval.")}</small>
        <p>
          {t("Category steward")} · {receipt.steward}
        </p>
        <div className="mdmActions">
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(receipt.preview);
                copy(true);
              } catch {
                fail(Error("Select the code to copy"));
              }
            }}
          >
            <Copy size={16} />
            {t(copied ? "Copied" : "Copy code")}
          </button>
          <button className="primary" onClick={() => open(receipt.id)}>
            {t("Open item")}
          </button>
          <button
            onClick={() => {
              finish(null);
              copy(false);
              pick(null);
              find("");
              patch(initial(projectId));
              move(0);
              if (row) go("/admin/items/new", "All", "", projectId);
            }}
          >
            {t("Request another")}
          </button>
        </div>
        {error && <p role="alert">{t(error.message)}</p>}
      </article>
    );
  const sendButtons = (
    <>
      <button type="button" disabled={busy} onClick={() => send(true)}>
        {t("Save draft")}
      </button>
      <button className="primary" disabled={busy} type="submit">
        {t("Send request")} <ArrowRight size={16} />
      </button>
    </>
  );
  function section(n, body) {
    return (
      <section
        key={n}
        className="panel padBox stack"
        data-part={n}
        data-current={n === part}
      >
        <h2>
          <span>{n + 1}</span> {t(titles[n])}
        </h2>
        {body}
      </section>
    );
  }
  return (
    <form
      ref={form}
      noValidate
      className="mdmBook mdmWizard stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (window.matchMedia("(max-width:767px)").matches && part < 3)
          step(part + 1);
        else send(false);
      }}
    >
      <PageHeader
        title={t("New item")}
        t={t}
        primary={
          <button
            type="button"
            onClick={() => go("/admin/items", "All", "", projectId)}
          >
            {t("Cancel")}
          </button>
        }
      />
      <div className="mdmProgress">
        <b>
          {part + 1} {t("of")} 4
        </b>
        {titles.map((x, i) => (
          <span key={x} data-done={i <= part} />
        ))}
      </div>
      {section(
        0,
        <>
          {category && !expanded && (
            <button
              type="button"
              className="mdmSummary"
              onClick={() => expand(true)}
            >
              {projectId} · {t(values.itemType)} · {t("Edit")}
            </button>
          )}
          <div
            className={"stack " + (category && !expanded ? "mdmPicked" : "")}
          >
            <label>
              {t("Project")}
              <select
                disabled={!!row}
                value={projectId}
                onChange={(e) => {
                  patch(initial(e.target.value));
                  find("");
                  pick(null);
                }}
              >
                {data.projects.map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <b>{t("Item type")}</b>
            <div className="mdmActions">
              {itemTypes
                .filter(
                  (x) =>
                    !category?.allowedTypes ||
                    category.allowedTypes.split(",").includes(x),
                )
                .map((itemType) => (
                  <button
                    type="button"
                    key={itemType}
                    aria-pressed={values.itemType === itemType}
                    onClick={() => patch({ itemType })}
                  >
                    {t(itemType)}
                  </button>
                ))}
            </div>
          </div>
          <div className="mdmFields">
            <label className={category && !expanded ? "mdmPicked" : ""}>
              {t("Search categories")}
              <input
                type="search"
                value={search}
                onChange={(e) => find(e.target.value)}
              />
            </label>
            <label>
              {t("Category")}
              <select
                required
                name="categoryId"
                value={categoryId}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">{t("Select")}</option>
                {[...new Set(categories.map((x) => x.category))].map(
                  (group) => {
                    const rows = categories.filter(
                      (x) =>
                        x.category === group &&
                        (x.id === categoryId ||
                          [x.name, x.code, t(group)]
                            .join(" ")
                            .toLowerCase()
                            .includes(search.trim().toLowerCase())),
                    );
                    return rows.length ? (
                      <optgroup key={group} label={t(group)}>
                        {rows.map((x) => (
                          <option key={x.id} value={x.id}>
                            {t(x.name)}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  },
                )}
              </select>
            </label>
          </div>
          {!categories.length && <p>{t("No matching records")}</p>}
          {category && (
            <div className="codeCard panel padBox">
              <div className="codeToolbar">
                <Hash size={17} />
                {t("Code will be")} <b>{category.code}-•••••</b>
              </div>
              {preview.error ? (
                again
              ) : preview.data ? (
                <div role="status">
                  {t("Next code")} <strong>{preview.data.next}</strong>
                </div>
              ) : (
                <small>{t("Loading")}</small>
              )}
              <small>
                {t("Preview only. The code is issued on approval.")}
              </small>
              <small>
                {t("Category steward")} · {category.stewardName}
              </small>
            </div>
          )}
        </>,
      )}
      {section(
        1,
        <>
          <div className="mdmFields">
            {field("name", "Name", null, true)}
            {lookup.error && (
              <div>
                {t("Duplicate check unavailable")} {again}
              </div>
            )}
            {matches.length > 0 && (
              <aside className="mdmMatches stack padBox" aria-live="polite">
                <b>{t("Possible duplicates")}</b>
                {matches.map((x) => (
                  <div key={x.id} className="stack">
                    <span>
                      {x.code} · {x.name}
                    </span>
                    <small>{t(x.reason)}</small>
                    <button type="button" onClick={() => open(x.id)}>
                      {t("Use this item")}
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  aria-pressed={ack}
                  onClick={() => {
                    confirm(!ack);
                    fail(null);
                  }}
                >
                  {ack && <Check size={15} />}
                  {t("Mine is different")}
                </button>
              </aside>
            )}

            {category?.attributes.map(
              ({ name, values: list, unit, required }) => {
                const props = {
                  name,
                  required,
                  value: attributes[name]?.value || "",
                  onChange: (e) =>
                    patch({
                      attributes: {
                        ...attributes,
                        [name]: { value: e.target.value, unit },
                      },
                    }),
                };
                return (
                  <label key={name}>
                    {t(name)}
                    {unit ? " · " + unit : ""}
                    {!required ? " · " + t("Optional") : ""}
                    {list.length ? (
                      <select {...props}>
                        <option value="">{t("Select")}</option>
                        {list.map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        {...props}
                        maxLength={200}
                        type={unit ? "number" : "text"}
                        min={unit ? 0.001 : undefined}
                        step={unit ? 0.001 : undefined}
                      />
                    )}
                    <FieldError {...{ error, name, t }} />
                  </label>
                );
              },
            )}
            {field("unit", "Base unit", options("uom"), true)}
            {field("brands", "Preferred brands")}
          </div>
          {conversions.map((entry, i) => {
            const change = (fields) =>
              patch({
                conversions: conversions.map((x, j) =>
                  i === j ? { ...x, ...fields } : x,
                ),
              });
            return (
              <div key={i} className="mdmFields">
                <label>
                  {t("Other units")}
                  <select
                    required
                    value={entry.unit}
                    onChange={(e) => change({ unit: e.target.value })}
                  >
                    <option value="">{t("Select")}</option>
                    {options("uom")
                      .filter((x) => x.code !== values.unit)
                      .map((x) => (
                        <option key={x.code}>{x.code}</option>
                      ))}
                  </select>
                </label>
                <label>
                  {t("Base units per unit")}
                  <input
                    required
                    type="number"
                    min="0.000001"
                    step="0.000001"
                    value={entry.factor}
                    onChange={(e) => change({ factor: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      conversions: conversions.filter((_, j) => i !== j),
                    })
                  }
                >
                  {t("Remove")}
                </button>
              </div>
            );
          })}
          <div className="mdmActions">
            <button
              type="button"
              disabled={conversions.length >= options("uom").length - 1}
              onClick={() =>
                patch({
                  conversions: [...conversions, { unit: "", factor: "" }],
                })
              }
            >
              <Plus size={16} />
              {t("Other units")}
            </button>
          </div>
          <FieldError error={error} name="conversions" t={t} />
        </>,
      )}
      {section(
        2,
        <>
          <p>{t("Confirm with tax adviser")}</p>
          <div className="mdmFields">
            <label>
              {t("HSN/SAC code")}
              <input
                name="hsn"
                list="hsnOptions"
                inputMode="numeric"
                pattern="[0-9]{4}([0-9]{2}){0,2}"
                value={values.hsn}
                onChange={(e) => patch({ hsn: e.target.value, gst: "" })}
              />
              <datalist id="hsnOptions">
                {options("hsn-sac").map((x) => (
                  <option value={x.code} key={x.code}>
                    {x.name}
                  </option>
                ))}
              </datalist>
              <FieldError error={error} name="hsn" t={t} />
            </label>
            {gstLookup.data && (
              <div>
                <b>
                  {t("GST")} {gstLookup.data.rate}% {t("from HSN")} {values.hsn}
                </b>
                {values.gst && gstLookup.data.code !== values.gst && (
                  <p role="status">{t("Changed from the HSN rate")}</p>
                )}
              </div>
            )}
            {gstLookup.error && (
              <div>
                <p role="alert">{t("Check the HSN and effective date")}</p>
                {again}
              </div>
            )}
            {field("gst", "GST code", options("gst-rates"))}
            <label>
              {t("Stock")}
              <select
                value={String(values.stock)}
                onChange={(e) => patch({ stock: e.target.value === "true" })}
              >
                <option value="true">{t("Yes")}</option>
                <option value="false">{t("No")}</option>
              </select>
            </label>
            {field(
              "tracking",
              "Tracking",
              ["None", "Batch", "Serial"].map((code) => ({ code })),
              true,
            )}
            {field("shelfLife", "Shelf life (days)", null, false, "number")}
            {field("scrapItem", "Scrap item code")}
            {field("reorderLevel", "Reorder level", null, false, "number")}
            {field(
              "reorderQuantity",
              "Reorder quantity",
              null,
              false,
              "number",
            )}
          </div>
        </>,
      )}
      {section(
        3,
        <>
          {actor.flags.includes("ff.core.files") &&
            actor.permissions.includes("core.file.attach") && (
              <>
                <div className="mdmActions">
                  {[false, true].map((gallery) => (
                    <PhotoPicker
                      key={String(gallery)}
                      gallery={gallery}
                      language={actor.language}
                      context={{ projectId, purpose: "OTHER" }}
                      label={t(gallery ? "From gallery" : "Take photo")}
                      receive={(file) => {
                        if (!file.file.type.startsWith("image/")) {
                          fail(Error("Choose a photo"));
                          return;
                        }
                        pick({ ...file, key: crypto.randomUUID() });
                        token.current = crypto.randomUUID();
                        fail(null);
                      }}
                    />
                  ))}
                </div>
                {photo && (
                  <div className="mdmActions">
                    {photo.photo && (
                      <img
                        className="thumb"
                        alt={t("Item")}
                        src={photo.photo}
                      />
                    )}
                    <small>{photo.stamp || photo.file.name}</small>
                    <button type="button" onClick={() => pick(null)}>
                      {t("Remove")}
                    </button>
                  </div>
                )}
              </>
            )}
          <label>
            {t("Reason")}
            <textarea
              name="reason"
              maxLength={200}
              required
              value={values.reason}
              onChange={(e) => patch({ reason: e.target.value })}
            />
            <FieldError name="reason" error={error} t={t} />
          </label>
          <div className="mdmActions mdmDesktop">{sendButtons}</div>
        </>,
      )}
      {error && <p role="alert">{t(error.message)}</p>}
      <PhoneActionBar>
        {part > 0 && (
          <button type="button" onClick={() => step(part - 1)}>
            <ArrowLeft size={16} />
            {t("Back")}
          </button>
        )}
        {part < 3 ? (
          <button
            type="button"
            className="primary"
            onClick={() => step(part + 1)}
          >
            {t("Next")}
            <ArrowRight size={16} />
          </button>
        ) : (
          sendButtons
        )}
      </PhoneActionBar>
    </form>
  );
}
