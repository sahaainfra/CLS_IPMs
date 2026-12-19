import { useSearch } from "./useNavigation";
import { ProductName } from "../ProductName";
import { useState, useEffect, useRef } from "react";
import {
  Folder,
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
export function Overlay({ title, close, children }) {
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
      aria-label={title}
      onClick={(e) => {
        if (
          e.target === ref.current &&
          e.clientX > ref.current.getBoundingClientRect().right
        )
          close();
      }}
    >
      <div className="heading">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export const menuIcons = {
  home: House,
  work: ListChecks,
  chat: MessageSquare,
  folder: Folder,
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
            <button title="Expand sidebar" onClick={collapse}>
              <PanelLeft />
            </button>
          </div>
          <button
            className="find"
            title="Search"
            onClick={() => open("Search")}
          >
            <Search />
            <span>Search</span>
            <kbd>Ctrl K</kbd>
          </button>
        </>
      )}
      {drawer && (
        <>
          <input
            type="search"
            aria-label="Search"
            placeholder="Search a page or a record"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {!query && (
            <>
              <h3>Starred</h3>
              <div className="chips">{stars.slice(0, 3).map(link)}</div>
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
        {(!drawer || (query && !serverGroups)) &&
          pinned.filter(match).map(link)}
        {!(drawer && query && serverGroups) &&
          groups.map(({ title, id: i, pages }) => {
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
                {shown && items.map(link)}
              </div>
            );
          })}
      </div>
      {drawer ? (
        <div className="links">
          <button onClick={() => open("Account")}>
            <Settings />
            Settings and text size
          </button>
          <button onClick={() => open("Help")}>
            <CircleHelp />
            Help
          </button>
          <button className="danger" onClick={signOut}>
            <LogOut />
            Sign out
          </button>
        </div>
      ) : (
        <div className="profile">
          <button title="Account" onClick={() => open("Account")}>
            <span className="iconTile">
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
          <button title="Collapse sidebar" onClick={collapse}>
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
export function BottomNav({ go, open, path, unread }) {
  return (
    <nav aria-label="Main" className="bottom">
      {links.map(({ Icon, name, path: to }) => (
        <button
          key={to}
          className={to === "/collab/messages" ? "chatShortcut" : undefined}
          aria-current={path === to ? "page" : undefined}
          onClick={() => (to === "menu" ? open("Menu") : go(to))}
        >
          <span>
            <Icon size={to === "/collab/messages" ? 26 : 20} />
            {to === "/collab/messages" && unread > 0 && <i>{unread}</i>}
          </span>
          {to === "/work" ? "My Work" : name}
        </button>
      ))}
    </nav>
  );
}
