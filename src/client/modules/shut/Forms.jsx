import { useState } from "react";
import { Pencil } from "lucide-react";
import {
  itemKinds,
  ownerships,
  placeKinds,
  rateBases,
  units,
} from "../../../shared/shuttering";
import { todayIST } from "../../../shared/today";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { milli, paise, plain, useSend } from "../proc/parts";
import { Facts, State } from "./parts";
const none = (v) => (v === "" || v === undefined ? null : v);
const Choice = ({ label, options, empty = "", ...more }) => (
  <label>
    {label}
    <select {...more}>
      {empty && <option value="">{empty}</option>}
      {options.map(([key, words]) => (
        <option key={key} value={key}>
          {words}
        </option>
      ))}
    </select>
  </label>
);
const Text = ({ label, ...more }) => (
  <label>
    {label}
    <input maxLength={120} {...more} />
  </label>
);
const Money = ({ label, value, ...more }) => (
  <label>
    {label}
    <input
      type="number"
      inputMode="decimal"
      min="0"
      step="0.01"
      defaultValue={value ? plain(value, 100) : ""}
      {...more}
    />
  </label>
);
const Whole = ({ label, ...more }) => (
  <label>
    {label}
    <input type="number" inputMode="numeric" min="1" step="1" {...more} />
  </label>
);
export function Form({ title, t, close, busy, error, submit, children, label = "Save" }) {
  return (
    <Overlay title={title} close={close} t={t}>
      <form
        className="enggForm"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) submit(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        {children}
        {error}
        <div className="enggActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t(label)}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
const Project = ({ projects, value, change, t }) =>
  projects.length > 1 && (
    <Choice
      label={t("Project")}
      value={value}
      onChange={(e) => change(e.target.value)}
      options={projects.map((p) => [p.code, p.name])}
    />
  );
const firstOf = (projects, scope) =>
  projects.some((p) => p.code === scope) ? scope : projects[0].code;
const names = (o, t) => Object.entries(o).map(([k, w]) => [k, t(w)]);
// A new item, or the change of one. Own or rented is chosen once.
export function ItemForm({ item = null, projects, scope, t, close, done }) {
  const [project, choose] = useState(firstOf(projects, scope)),
    [own, pick] = useState(item?.ownership ?? "OWN"),
    [unit, count] = useState(item?.unit ?? "NOS"),
    [orderId, order] = useState(item?.orderId ?? ""),
    { busy, send, error } = useSend("shut/items", t),
    { data } = useServerData(
      own === "RENTED",
      "shut/items/start",
      "",
      { projectId: project },
    ),
    ordered = data?.orders.find((o) => o.id === orderId);
  const save = (f) =>
    send(
      item ? "/" + item.id : "",
      item ? "PUT" : "POST",
      {
        projectId: project,
        ...(item && { version: item.version }),
        ownership: own,
        code: f.code,
        name: f.name,
        kind: f.kind,
        unit,
        areaMilli: f.area ? milli(f.area) : null,
        note: none(f.note),
        ...(own === "OWN"
          ? {
              costPaise: f.cost ? paise(f.cost) : null,
              boughtOn: none(f.bought),
              lifeUses: f.life ? Number(f.life) : null,
              assetNo: none(f.asset),
            }
          : {
              orderId: none(orderId),
              vendorId: ordered?.vendorId ?? f.vendor,
              agreementNo: none(f.agreement),
              ratePaise: paise(f.rate),
              rateBasis: f.basis,
              minimumDays: f.minimum ? Number(f.minimum) : null,
              damagePaise: f.damage ? paise(f.damage) : null,
              lossPaise: f.loss ? paise(f.loss) : null,
            }),
      },
      done,
    );
  return (
    <Form
      title={item ? "Change the item" : "Add item"}
      submit={save}
      {...{ t, close, busy, error }}
    >
      <Project {...{ projects, t }} value={project} change={choose} />
      {!item && (
        <Choice
          label={t("Own or rented")}
          value={own}
          onChange={(e) => pick(e.target.value)}
          options={names(ownerships, t)}
        />
      )}
      <div className="enggPairs">
        <Text
          label={t("Item code")}
          name="code"
          required
          maxLength={40}
          readOnly={item?.used}
          defaultValue={item?.code}
        />
        <Choice
          label={t("Kind")}
          name="kind"
          defaultValue={item?.kind ?? "PLATE"}
          options={names(
            item?.used ? { [item.kind]: itemKinds[item.kind] } : itemKinds,
            t,
          )}
        />
      </div>
      <Text label={t("Name")} name="name" required defaultValue={item?.name} />
      <div className="enggPairs">
        <Choice
          label={t("Unit")}
          value={unit}
          disabled={item?.used}
          onChange={(e) => count(e.target.value)}
          options={names(units, t)}
        />
        {unit === "NOS" && (
          <label>
            {t("Area of a piece") + " (m²)"}
            <input
              name="area"
              type="number"
              inputMode="decimal"
              min="0.001"
              step="0.001"
              readOnly={item?.used}
              defaultValue={item?.areaMilli ? item.areaMilli / 1000 : ""}
            />
          </label>
        )}
      </div>
      {own === "OWN" ? (
        <>
          <div className="enggPairs">
            <Money label={t("Cost of a piece") + " (₹)"} name="cost" value={item?.costPaise} />
            <label>
              {t("Bought on")}
              <input
                type="date"
                name="bought"
                max={todayIST()}
                defaultValue={item?.boughtOn ?? ""}
              />
            </label>
          </div>
          <div className="enggPairs">
            <Whole label={t("Expected uses of a piece")} name="life" defaultValue={item?.lifeUses ?? ""} />
            <Text label={t("Asset number")} name="asset" maxLength={40} defaultValue={item?.assetNo ?? ""} />
          </div>
        </>
      ) : (
        <>
          {data?.orders.length > 0 && (
            <Choice
              label={t("Hire order")}
              value={orderId}
              onChange={(e) => order(e.target.value)}
              empty={t("Agreement from before the ERP")}
              options={data.orders.map((o) => [o.id, o.reference])}
            />
          )}
          {!orderId && data && (
            <Choice
              key={data.vendors.length}
              label={t("Hirer")}
              name="vendor"
              required
              defaultValue={item?.vendorId ?? ""}
              empty={t("Choose")}
              options={data.vendors.map((v) => [v.id, v.name])}
            />
          )}
          {!orderId && (
            <Text
              label={t("Number of the agreement")}
              name="agreement"
              required
              maxLength={60}
              defaultValue={item?.agreementNo ?? ""}
            />
          )}
          <div className="enggPairs">
            <Money label={t("Hire rate") + " (₹)"} name="rate" required min="0.01" value={item?.ratePaise} />
            <Choice
              label={t("Rate is")}
              name="basis"
              defaultValue={item?.rateBasis ?? "DAY"}
              options={names(rateBases, t)}
            />
          </div>
          <div className="enggPairs">
            <Money label={t("Damaged beyond repair") + " (₹)"} name="damage" value={item?.damagePaise} />
            <Money label={t("Missing") + " (₹)"} name="loss" value={item?.lossPaise} />
          </div>
          <Whole label={t("Minimum period, days")} name="minimum" defaultValue={item?.minimumDays ?? ""} />
        </>
      )}
      <Text label={t("Note")} name="note" maxLength={300} defaultValue={item?.note ?? ""} />
    </Form>
  );
}
const useStart = (project) =>
  useServerData(true, "shut/places/start", "", { projectId: project });
const wbsList = (data) => data.wbs.map((w) => [w.code, w.code + " · " + w.name]);
export function PlaceForm({ projects, scope, t, close, done }) {
  const [project, choose] = useState(firstOf(projects, scope)),
    { busy, send, error } = useSend("shut/places", t),
    { data } = useStart(project);
  return (
    <Form
      title={"Add place"}
      {...{ t, close, busy, error }}
      submit={(f) =>
        send(
          "",
          "POST",
          {
            projectId: project,
            code: f.code,
            name: f.name,
            kind: f.kind,
            storeId: none(f.store),
            wbsCode: none(f.wbs),
          },
          done,
        )
      }
    >
      <Project {...{ projects, t }} value={project} change={choose} />
      <Choice label={t("Kind")} name="kind" defaultValue="AREA" options={names(placeKinds, t)} />
      <Text label={t("Code")} name="code" required maxLength={40} />
      <Text label={t("Name")} name="name" required maxLength={80} />
      {data && (
        <>
          <Choice label={t("WBS code")} name="wbs" empty={t("None")} options={wbsList(data)} />
          <Choice
            label={t("Store beside it")}
            name="store"
            empty={t("None")}
            options={data.stores.map((x) => [x.id, x.name])}
          />
        </>
      )}
    </Form>
  );
}
export function ComponentForm({ row = null, projects, scope, t, close, done }) {
  const [project, choose] = useState(firstOf(projects, scope)),
    { busy, send, error } = useSend("shut/components", t),
    { data } = useStart(project),
    linked = data && row?.revisionId;
  return (
    <Form
      title={row ? "Change the component" : "Add component"}
      {...{ t, close, busy, error }}
      submit={(f) =>
        send(
          row ? "/" + row.id : "",
          row ? "PUT" : "POST",
          {
            ...(row ? { version: row.version } : { projectId: project }),
            placeId: f.place,
            wbsCode: f.wbs,
            code: f.code,
            name: f.name,
            revisionId: none(f.revision),
            elementKey: none(f.element),
          },
          done,
        )
      }
    >
      <Project {...{ projects, t }} value={project} change={choose} />
      {!data ? (
        <p role="status">{t("Loading")}</p>
      ) : (
        <>
          <Choice
            label={t(placeKinds.AREA)}
            name="place"
            required
            empty={t("Choose")}
            defaultValue={row?.placeId ?? ""}
            options={data.areas.map((p) => [p.id, p.name])}
          />
          <Choice
            label={t("WBS code")}
            name="wbs"
            required
            empty={t("Choose")}
            defaultValue={row?.wbsCode ?? ""}
            options={wbsList(data)}
          />
          <div className="enggPairs">
            <Text label={t("Code")} name="code" required maxLength={40} defaultValue={row?.code} />
            <Text label={t("Name")} name="name" required defaultValue={row?.name} />
          </div>
          {data.drawings.length > 0 && (
            <Choice
              label={t("Drawing in use")}
              name="revision"
              empty={t("No drawing linked")}
              defaultValue={row?.revisionId ?? ""}
              options={[
                ...data.drawings.map((d) => [d.revisionId, d.words]),
                ...(linked && !data.drawings.some((d) => d.revisionId === linked)
                  ? [[linked, `${row.drawing} Rev ${row.revision} · ${t("Drawing changed")}`]]
                  : []),
              ]}
            />
          )}
          <Text
            label={t("Element id in the model")}
            name="element"
            defaultValue={row?.elementKey ?? ""}
          />
        </>
      )}
    </Form>
  );
}
// What stands on one component, with the way to its movements and its change.
export function AreaForm({ row, words, t, close, edit, moves, icon }) {
  return (
    <Overlay title={row.code + " · " + row.name} close={close} t={t}>
      <div className="enggForm">
        <Facts
          t={t}
          rows={[
            ["Place", row.place],
            ["WBS code", row.wbsCode],
            ["Drawing", row.drawing && row.drawing + " Rev " + row.revision],
            [
              "Revision",
              <State
                key="s"
                tone={row.drawingOk ? "good" : row.drawingOk === false ? "bad" : undefined}
              >
                {t(row.drawingWord)}
              </State>,
            ],
            ["Pieces now", words || t("No pieces on it now")],
            ["Times set", String(row.times)],
            ["Element id in the model", row.elementKey],
          ]}
        />
        <div className="enggActs">
          <button type="button" onClick={moves}>
            {icon}
            {t("Movements")}
          </button>
          {edit && (
            <button type="button" className="primary" onClick={edit}>
              <Pencil size={16} aria-hidden="true" />
              {t("Edit")}
            </button>
          )}
        </div>
      </div>
    </Overlay>
  );
}
