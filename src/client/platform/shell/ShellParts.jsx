import { useSearch } from "./useNavigation";
import { ProductName } from "../ProductName";
import { useState, useEffect, useRef } from "react";
import {
  Menu,
  Folder,
  Calculator,
  Camera,
  Files,
  User,
  HardHat,
  House,
  ListChecks,
  MessageSquare,
  Ellipsis,
  CalendarCheck,
  Search,
  X,
  ChevronDown,
  PanelLeft,
  LogOut,
  Settings,
  CircleHelp,
} from "lucide-react";
import { modules, sections } from "../../modules/ui/home/homeConfig";
export const first = [
  { name: "Home", path: "/home", Icon: House },
  { name: "My work", path: "/work", Icon: ListChecks },
  { name: "Chat", path: "/collab/messages", Icon: MessageSquare },
];
export const camera = "Scan or take a photo";
export function Overlay({ title, close, children, t = (key) => key }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onKeyDownCapture={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className={title === "Menu" ? "drawer" : ""}
      aria-label={t(title)}
      onClick={(e) => {
        if (
          e.target === ref.current &&
          e.clientX > ref.current.getBoundingClientRect().right
        )
          close();
      }}
    >
      <div className="heading">
        <h2>{t(title)}</h2>
        <button aria-label={t("Close")} onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export const menuIcons = {
  menu: Menu,
  more: Ellipsis,
  home: House,
  work: ListChecks,
  chat: MessageSquare,
  folder: Folder,
  "erp.group.commercial": Calculator,
  camera: Camera,
  calendar: CalendarCheck,
  files: Files,
  settings: Settings,
  person: User,
  site: HardHat,
};
export function Navigation({
  serverGroups,
  scope,
  follow,
  compact,
  t,
  expanded,
  change,
  person,
  access,
  path,
  go,
  open,
  stars,
  signOut,
  rows,
  drawer = false,
  collapse = undefined,
}) {
  const [query, search] = useState("");
  const remote = useSearch(!!serverGroups && drawer && !!query, scope, query);
  const pinned = serverGroups
    ? serverGroups.filter((g) => g.id < 3).map((g) => g.pages[0])
    : first;
  const permitted = modules.filter((item) => access.includes(item.permission));
  const groups = serverGroups
    ? serverGroups.map((g) => ({
        ...g,
        pages: g.id < 3 ? g.pages.slice(1) : g.pages,
      }))
    : sections.map(([title, names], id) => ({
        title,
        id,
        note: undefined,
        pages: permitted.filter((m) => names.includes(m.name)),
      }));
  const [folded, fold] = useState([]);
  const match = (item) => item.name.toLowerCase().includes(query.toLowerCase());
  function toggle(index) {
    const next = expanded.includes(index)
      ? expanded.filter((i) => i !== index)
      : [...expanded, index];
    change(next);
  }
  function link(item) {
    const { name, path: to } = item,
      Icon = item.Icon ?? menuIcons[item.icon] ?? Folder;
    return (
      <button
        title={t(name)}
        aria-label={t(name)}
        key={to}
        aria-current={path === to ? "page" : undefined}
        onClick={() => go(to)}
      >
        <span className="iconTile">
          <Icon />
        </span>
        <span>{t(name)}</span>
        {drawer && <ChevronDown />}
      </button>
    );
  }
  return (
    <div className={drawer ? "menuList" : "rail"}>
      {!drawer && (
        <>
          <div className="identity">
            <ProductName />
            <button title={t("Expand sidebar")} onClick={collapse}>
              <PanelLeft />
            </button>
          </div>
          <button
            className="find"
            title={t("Search")}
            onClick={() => open("Search")}
          >
            <Search />
            <span>{t("Search")}</span>
            <kbd>{t("Ctrl K")}</kbd>
          </button>
        </>
      )}
      {drawer && (
        <>
          <input
            type="search"
            aria-label={t("Search")}
            placeholder={t("Search a page or a record")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {!query && (
            <>
              <div className="heading">
                <h3>{t("Starred")}</h3>
                {serverGroups && (
                  <button className="plain" onClick={() => open("Starred")}>
                    {t("Edit")}
                  </button>
                )}
              </div>
              <div className="chips">{stars.map(link)}</div>
            </>
          )}
        </>
      )}
      <div className="links">
        {drawer && query && serverGroups && (
          <>
            {remote.commands.map(link)}
            {remote.records.map((row) => (
              <button key={row.id} onClick={() => follow(row.link)}>
                {row.title}
              </button>
            ))}
          </>
        )}
        {!serverGroups &&
          drawer &&
          query &&
          rows
            .filter((row) =>
              (row.title + " " + row.id)
                .toLowerCase()
                .includes(query.toLowerCase()),
            )
            .map((row) => (
              <button key={row.id} onClick={() => go("/record", "All", row.id)}>
                {row.title} · {row.id}
              </button>
            ))}
        {(!drawer || (query && !serverGroups)) && pinned.filter(match).map(link)}
        {drawer && !query && <div className="nonphone">{pinned.map(link)}</div>}
        {!(drawer && query && serverGroups) &&
          groups.map(({ title, id: i, pages, note }) => {
            const items = pages.filter(match);
            if (!items.length) return null;
            const shown = drawer
              ? query.length > 0 || !folded.includes(i)
              : compact ||
                expanded.includes(i) ||
                items.some((m) => m.path === path);
            return (
              <div key={title}>
                {drawer ? (
                  <button
                    className="groupTitle"
                    aria-expanded={shown}
                    onClick={() =>
                      fold(
                        folded.includes(i)
                          ? folded.filter((n) => n !== i)
                          : [...folded, i],
                      )
                    }
                  >
                    {t(title)}
                    <span>{items.length}</span>
                  </button>
                ) : (
                  <button
                    className="groupTitle"
                    aria-expanded={shown}
                    onClick={() => toggle(i)}
                  >
                    {t(title)}
                    <span>{items.length}</span>
                  </button>
                )}
                {shown && note && <p className="groupNote">{note}</p>}
                {shown && items.map(link)}
              </div>
            );
          })}
      </div>
      {drawer ? (
        <div className="links">
          <button onClick={() => open("Account")}>
            <Settings />
            {t("Settings and layout")}
          </button>
          <button onClick={() => open("Help")}>
            <CircleHelp />
            {t("Help")}
          </button>
          <button className="danger" onClick={signOut}>
            <LogOut />
            {t("Sign out")}
          </button>
        </div>
      ) : (
        <div className="profile">
          <button title={t("Account")} onClick={() => open("Account")}>
            <span
              className="iconTile"
              onClick={(e) => {
                if (
                  serverGroups?.some((g) =>
                    g.pages.some((r) => r.path === "/me"),
                  )
                ) {
                  e.stopPropagation();
                  go("/me");
                }
              }}
            >
              {person[0]
                .split(" ")
                .map((s) => s[0])
                .join("")}
            </span>
            <span>
              {person[0]}
              <span className="muted">{person[1]}</span>
            </span>
          </button>
          <button title={t("Collapse sidebar")} onClick={collapse}>
            <PanelLeft />
          </button>
        </div>
      )}
    </div>
  );
}
const more = { name: "More", path: "menu", Icon: Ellipsis };
const myDay = { name: "My Day", path: "/my-day", Icon: CalendarCheck };
const links = [...first, myDay, more];
export function BottomNav({ go, open, path, unread, slots, t }) {
  const items = slots?.length === 5 ? slots : links;
  const raised = items[2].path === "/field/scan";
  return (
    <nav aria-label={t("Main")} className="bottom">
      {items.map((item) => {
        const { name, path: to } = item,
          Icon = item.Icon ?? menuIcons[item.icon] ?? Folder;
        const scan = to === "/field/scan",
          chat = to === "/collab/messages";
        return (
          <button
            key={to}
            className={
              scan
                ? "scanShortcut"
                : chat && !raised
                  ? "chatShortcut"
                  : undefined
            }
            aria-current={path === to ? "page" : undefined}
            onClick={() =>
              to === "menu" ? open("Menu") : scan ? open(camera) : go(to)
            }
          >
            <span>
              <Icon
                size={scan ? 28 : chat && !raised ? 26 : raised ? 22 : 20}
              />
              {chat && unread > 0 && <i>{unread}</i>}
            </span>
            {t(["/work", "/site/desk"].includes(to) ? "My Work" : name)}
          </button>
        );
      })}
    </nav>
  );
}
// Words that are easy to mix up, explained in Help.
const helpWords = [
  [
    "Request for Inspection (RFI)",
    "The site asks for a check of finished work before it is covered.",
  ],
  [
    "Technical query (TQ)",
    "The site asks the designer a question about a drawing.",
  ],
];
export const HelpWords = ({ t }) => (
  <dl className="helpWords">
    {helpWords.map(([word, meaning]) => (
      <div key={word}>
        <dt>{t(word)}</dt>
        <dd>{t(meaning)}</dd>
      </div>
    ))}
  </dl>
);
