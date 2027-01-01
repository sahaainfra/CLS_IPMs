import { PageHeader, UnderHeading } from "../workdesk/PageHeader";
import { paperPages } from "../../../shared/finTrace.js";
import { useActiveTabs } from "../workdesk/useActiveTabs";
import {planPages} from "../../modules/plan";
import {budPages} from "../../modules/bud";
import {projPages} from "../../modules/proj";
import {estPages} from "../../modules/est";
import {rmcPages} from "../../modules/rmc";
import {finPages} from "../../modules/fin";
import {procPages} from "../../modules/proc";
import {invPages} from "../../modules/inv";
import {ctrPages} from "../../modules/ctr";
import {enggPages} from "../../modules/engg";
import {siteModulePages} from "../../modules/site";
import {bimPages} from "../../modules/bim";
import {qaModulePages} from "../../modules/qa";
import {hseModulePages} from "../../modules/hse";
import {pageBuilt} from "../../../shared/enggPages";
import {bdPages} from "../../modules/bd";
import {billPages} from "../../modules/bill";
import {shutPages} from "../../modules/shut";
import {ntfPages} from "../../modules/ntf";
import {plantPages} from "../../modules/plant";
import {mdmPages} from "../../modules/mdm";
import {masterPath} from "../../../shared/payComponents";
const CommonMasterPage=lazy(()=>import("../../modules/mdm/CommonMasterPage"));
import {lazy,Suspense} from "react";
import {ErrorBoundary} from "./ErrorBoundary";
import {payPages,reportPages} from "../../modules/pay";
const Slips=lazy(()=>import("../../modules/pay/Slips"));
const PayPages=lazy(()=>import("../../modules/pay/Pages"));
const PayHomePage=lazy(()=>import("../../modules/pay/home/PayHomePage"));
import {operationsPages} from "../../modules/ops";
import { themePage } from "../../modules/theme";
import { calendarPages } from "../../modules/calendar";
const CalendarPages={
  calendar:lazy(()=>import("../../modules/calendar/CalendarPage")),
  states:lazy(()=>import("../../modules/calendar/StateListsPage")),
  company:lazy(()=>import("../../modules/calendar/CompanyHolidaysPage")),
};
import "../../modules/core/words.css";
const WordsPage=lazy(()=>import("../../modules/core/Words"));
const WordSuggestion=lazy(()=>import("../../modules/core/WordSuggestion"));
const ThemePage=lazy(()=>import("../../modules/theme/ThemePage"));
const OpsPages=lazy(()=>import("../../modules/ops/Pages"));
const UpdatePages=lazy(()=>import("../../modules/updates/Pages"));
const PersonalWork=lazy(()=>import("../../modules/ui/PersonalWork"));
import { usePhotoQueue, QueueItems } from "../workdesk/RecordFiles";
import { CaptureRecord, PhotoDetail } from "../workdesk/CaptureRecord";
import { useServerData, useSearch, useFavourites } from "./useNavigation";
import { api } from "../api/client";
import { workdeskPage } from "../../modules/ui";
import { FigureProvider } from "../workdesk/HomeWidgets";
import { LayoutPicker } from "../workdesk/LayoutPicker";
import { usePreferences } from "../workdesk/usePreferences";
import { ApiState, FieldError } from "../workdesk/ApiState";
import { useModuleHome, workRow } from "../workdesk/useModuleHome";
import { LanguagePicker } from "../LanguagePicker";
import { languageNames, say } from "../../../shared/words/say.js";
import { homeText } from "../../modules/ui/home/labels";
import { CodeCard } from "../workdesk/CodeCard";
import { numberingFeature } from "../../modules/core";
import { FilePage } from "../../modules/files/FilePage";
import { filePage } from "../../modules/files";
import { words as fileWords } from "../../modules/files/labels";
import { useFileSync } from "../files/upload";
import { RevisionPage } from "../../modules/revisions/RevisionPage";
import { revisionPage } from "../../modules/revisions";
import { words as revisionWords } from "../../modules/revisions/labels";
import { translate } from "../../modules/workflow/labels";
import { Approvals } from "../../modules/workflow/Approvals";
import { cardLine } from "../../modules/proc/ApprovalCard";
import { workflowPage } from "../../modules/workflow";
import { hr } from "../../modules/hr";
import { HrPage } from "../../modules/hr/HrPage";
import { adminPages, AdminPage } from "../workdesk/AdminPage";
import { useState, useEffect, useRef } from "react";
import {
  Menu,
  Search,
  Bell,
  Camera,
  MessageSquare,
  CircleHelp,
  ChevronDown,
  Plus,
  Star,
} from "lucide-react";
import {
  projects,
  people,
  modules,
  roles,
  rows as tasks,
  homeFeature,
  workConfig,
  favorites,
} from "../../modules/ui/home/homeConfig";
import { LaunchpadPage, UploadBanner } from "../../modules/ui/LaunchpadPage";
import { ProjectSwitch } from "../workdesk/ProjectSwitch";
import { ModuleHome } from "../workdesk/ModuleHome";
import { DetailPanel } from "../workdesk/DetailPanel";
import { allowed, address, readAddress } from "../workdesk/workFilters";
import {
  ScanPhotoSheet,
  PhotoPicker,
  CodeScanner,
} from "../workdesk/ScanPhotoSheet";
import { scanTargets } from "../workdesk/scanTargets";
import { Chat } from "../messages/Chat";
import {
  Navigation,
  BottomNav,
  Overlay,
  camera,
  menuIcons,
  HelpWords,
} from "./ShellParts";
import "./shell.css";
import "../messages/chat.css";
import { partyPage } from "../../../shared/finParties.js";

const DocLinkBar = lazy(() => import("../workdesk/DocLinkBar"));
const chat = "/collab/messages";
function current() {
  const route = readAddress(
    location.hash.startsWith("#/") ? location.hash.slice(1) : "/home",
  );
  const change = route.path.match(/^\/ctr\/work-orders\/([\w-]+)\/revisions\/(\d+)$/);
  if(change){route.path="/ctr/work-orders";route.id=change[1];route.revision=change[2];}
  const material=route.path.match(/^\/ctr\/material-recons\/([\w-]+)$/);
  if(material){route.path="/ctr/material-recons";route.id=material[1];}
  // One purchase order: /proc/orders/<number or id>, and /proc/orders/new.
  const purchase=route.path.match(/^\/proc\/orders\/([\w-]+)$/);
  if(purchase){route.path="/proc/orders";route.id=purchase[1];}
  const closing=route.path.match(/^\/ctr\/work-orders\/([\w-]+)\/closure$/);
  if(closing){route.path="/ctr/closing";route.id=closing[1];}
  const closingPaper=route.path.match(/^(\/ctr\/(?:closing|no-dues|completion-certificates))\/([\w-]+)$/);
  if(closingPaper){route.path=closingPaper[1];route.id=closingPaper[2];}
  const debitNote=route.path.match(/^\/ctr\/debit-notes\/([\w-]+)$/);
  if(debitNote && debitNote[1]!=="new"){route.path="/ctr/debit-notes";route.id=debitNote[1];}
  const financePaper=route.path.match(/^\/ctr\/(advances|retention-releases)\/([\w-]+)$/);
  if(financePaper){route.path=financePaper[1]==="advances"?"/ctr/advances":"/ctr/retention";route.id=financePaper[2];}
  const subBill=route.path.match(/^\/ctr\/sub-bills\/([\w-]+)$/);
  if(subBill && subBill[1]!=="new"){route.path="/ctr/sub-bills";route.id=subBill[1];}
  const billSheet=route.path.match(/^\/bill\/bills\/([\w-]+)\/checklist$/);
  if(billSheet){route.path="/bill/bills";route.id=billSheet[1];}
  const measurement=route.path.match(/^\/ctr\/measurements\/([\w-]+)$/);
  if(measurement && measurement[1]!=="new"){route.path="/ctr/measurements";route.id=measurement[1];}
  const order = route.path.match(/^\/ctr\/work-orders\/([\w-]+)$/);
  if (order && order[1] !== "new") {route.path="/ctr/work-orders";route.id=order[1];}
  const dashboard = route.path.match(/^\/ctr\/subcontractors\/([\w-]+)\/dashboard$/);
  if (dashboard) { route.path = "/ctr/sub-dashboard"; route.id = dashboard[1]; }
  const registration = route.path.match(/^\/ctr\/subcontractors\/([\w-]+)(\/edit)?$/);
  if(registration && registration[1]!=="new"){ route.path="/ctr/subcontractors"; route.id=registration[1]; }
  // The chain of a paper: /finance/trace/<kind of paper>/<id>.
  const traced = route.path.match(/^\/finance\/trace\/([A-Z_]+)\/([^/]+)$/);
  if(traced){route.path="/finance/trace";route.docType=traced[1];route.id=decodeURIComponent(traced[2]);}
  const bimModel = route.path.match(/^\/bim\/models\/([\w-]+)$/);
  if(bimModel){route.path="/bim/models";route.id=bimModel[1];}
  // One party of the party ledgers: /finance/parties/<kind>/<code>.
  const party = route.path.match(/^\/finance\/parties\/([a-z]+)\/([^/]+)$/);
  if(party){route.path=partyPage;route.partyType=party[1];route.id=decodeURIComponent(party[2]);}
  // The approval of one paper: /approvals/<kind of paper>/<id>.
  const approved = route.path.match(/^\/approvals\/([^/]+)\/([^/]+)$/);
  if(approved){route.path="/approvals";route.docType=decodeURIComponent(approved[1]);route.id=decodeURIComponent(approved[2]);}
  const params = new URLSearchParams(location.hash.split("?")[1]);
  return {
    ...route,
    path:
      { "/company": "/core/home", "/users": "/iam/home", "/finance": "/finance/setup", "/procurement": "/proc", "/inventory": "/inv", "/contracts": "/ctr/sub" }[route.path] ||
      route.path,
    tab: params.get("tab"),
    listParams: Object.fromEntries(["search","page","sort","from","to","category","itemType","status","by","plantId","period","subcontractorId"].filter(k=>params.has(k)).map(k=>[k,params.get(k)])),
    q: registration?.[2] ? "edit" : params.get("q") || "",
  };
}
async function loadKit({ api, project }) {
  return (await api("ui/home", { project: project || "all" })).work;
}
function useLocalState(key, fallback) {
  const [state, set] = useState(
    () => JSON.parse(localStorage.getItem(key) || "null") ?? fallback,
  );
  const latest = useRef(state);
  function save(update) {
    const value =
      typeof update === "function" ? update(latest.current) : update;
    try {
      localStorage.setItem(key, JSON.stringify(value));
      latest.current = value;
      set(value);
      return true;
    } catch {
      alert("Browser storage is full. Please free space and retry.");
      return false;
    }
  }
  return [state, save];
}
// A component of its own, so that the boundary also catches what fails here.
const Page = ({ render }) => render();
export default function AppShell({
  actor = undefined,
  accountAction = undefined,
  signOut = () => location.assign("/"),
}) {
  const [role, setRole] = useLocalState("cls:role", 0);
  const context = useServerData(actor?.userId, "ui/context-options");
  if (actor && !context.data)
    return context.error ? (
      <ApiState error={context.error} />
    ) : (
      <p role="status">{homeText(actor?.language)("Loading…")}</p>
    );
  return (
    <Workspace
      context={context.data}
      actor={actor}
      accountAction={accountAction}
      key={actor?.userId ?? role}
      role={actor ? 0 : role}
      setRole={setRole}
      signOut={signOut}
    />
  );
}
// The first page of a path wins: Item Master owns rate analysis before Estimates. One line for each module.
const modulePages=[
  ...planPages,
  ...budPages,
  ...projPages,
  ...mdmPages,
  ...estPages,
  ...rmcPages,
  ...plantPages,
  ...finPages,
  ...procPages,
  ...invPages,
  ...ctrPages,
  ...enggPages,
  ...siteModulePages,
  ...bimPages,
  ...qaModulePages,
  ...hseModulePages,
  ...bdPages,
  ...billPages,
  ...shutPages,
  ...ntfPages,
];
function Workspace({ context, actor, accountAction, role, setRole, signOut }) {
  useFileSync(actor);
  const person = actor ? [actor.name, actor.designation] : people[role];
  const key = "cls:" + (actor?.userId ?? role) + ":";
  const [raw, navigate] = useState(() => {
    const route = current();
    return actor &&
      !route.project &&
      !new URLSearchParams(location.hash.split("?")[1]).has("project") &&
      context.projectId !== "all"
      ? { ...route, project: context.projectId }
      : route;
  });
  const available = actor
    ? context.projects.map((p) => ({
        ...p,
        short: projects.find((item) => item.code === p.code)?.short ?? p.name,
      }))
    : projects;
  // Keep the standalone shell's original module pages for unsigned visitors.
  const resolved = actor && raw.path === "/drawings" && pageBuilt("/engg/drawings") ? {...raw,path:"/engg/drawings"} : actor && raw.path === "/planning" ? {...raw,path:"/plan/home"} : actor && raw.path === "/budgets" ? {...raw,path:"/bud/home"} : actor && raw.path === "/estimates" ? {...raw,path:"/est/home"} : actor && raw.path === "/batching" ? {...raw,path:"/rmc/home"} : actor && raw.path === "/plant"
    ? { ...raw, path: "/plant/home" }
    : actor && raw.path === "/payroll" ? { ...raw, path: "/pay/home" } : raw;
  const route =
    actor && available.length === 1
      ? { ...resolved, project: available[0].code }
      : resolved;
  const { path, project, id } = route;
  const scope = available.some((p) => p.code === project) ? project : "all";
  const navResult = useServerData(
    actor?.userId,
    "ui/navigation",
    scope,
    undefined,
    JSON.stringify([actor?.permissions, actor?.flags]),
  );
  const cachedMenu = navResult.data;
  const menuItem = item => item.labelKey ? {...item, name:item.labelKey} : item;
  const menu = cachedMenu && {
    ...cachedMenu,
    groups:cachedMenu.groups.map(group => ({...group,note:group.noteKey ? say(actor.language,group.noteKey) : group.note,pages:group.pages.map(menuItem)})),
    compactBar:cachedMenu.compactBar.map(menuItem),
    bottomBar:cachedMenu.bottomBar.map(menuItem),
  };
  const hasPath = (to) => !actor || menu?.paths.includes(to);
  const access = actor
    ? [
        "home",
        "work",
        "collab/messages",
        ...actor.flags,
        ...actor.permissions,
        ...(hasPath("/proj/home") ? ["projects"] : []),
        ...modules.filter((m) => hasPath(m.path)).map((m) => m.permission),
        ...(menu?.scan ? ["scan"] : []),
        ...((menu?.paths ?? []).includes("/core/home")
          ? ["ff.core.p0103"]
          : []),
        ...(hasPath("/welcome") || hasPath("/iam/home") ? ["ff.iam.p0203"] : []),
      ]
    : roles[role];
  const [picking,pickWord]=useState(false);
  const [wordNotice,showWord]=useState("");
  useEffect(() => {
    const prepareFonts = () => {
      // The drawer may first open without a connection. Warm its local subsets.
      const samples = [
        ['400 16px "Noto Sans Devanagari"', languageNames.hi],
        ...[400, 600, 700].map(weight => [weight + ' 16px "Noto Sans Telugu"', languageNames.te]),
      ];
      void Promise.allSettled(samples.map(([font, label]) => document.fonts.load(font, label)));
    };
    if (navigator.onLine) prepareFonts();
    window.addEventListener("online", prepareFonts);
    return () => window.removeEventListener("online", prepareFonts);
  }, []);
  useEffect(()=>{
    let timer;
    function changed(e){
      showWord(e.detail.text);
      clearTimeout(timer);
      timer=setTimeout(()=>showWord(""),4500);
    }
    window.addEventListener("cls:words-changed",changed);
    return ()=>{clearTimeout(timer);window.removeEventListener("cls:words-changed",changed)};
  },[]);
  const [modal, setModal] = useState("");
  const [query, search] = useState("");
  const [collapsed, collapse] = useLocalState(key + "collapsed", false);
  const syncPreferences =
    !!actor &&
    access.includes("ff.ui.p0307") &&
    access.includes("ui.home.view");
  const {
    prefs,
    update,
    error: prefError,
  } = usePreferences(key, syncPreferences, person[0]);
  const comfortable = prefs.textSize === "xl" || prefs.density === "comfortable";
  const [visits, saveVisits] = useLocalState(key + "visits", {});
  const [starred, star] = useLocalState(key + "stars", favorites);
  const [scanBar, changeBar] = useLocalState(key + "scanBar", false);
  const scanLayout = !!(actor && scanBar && menu?.scan);
  const saved = useFavourites(
    actor,
    scope,
    menu,
    starred.map((i) => modules[i]?.path).filter(Boolean),
    (paths) =>
      star(paths.map((path) => modules.findIndex((m) => m.path === path))),
  );
  const [all, saveRows] = useLocalState(key + "tasks", tasks);
  const [entries, save] = useLocalState(key + "messages", []);
  const [image, setImage] = useState(null);
  const [localUnread, mark] = useState(path === chat ? 0 : 3);
  const bell = useServerData(
    actor?.userId,
    "ui/bell",
    scope,
    undefined,
    path + String(modal === "Notifications"),
  );
  const unread = actor ? (bell.data?.unread ?? 0) : localUnread;
  const searchResult = useSearch(actor && modal === "Search", scope, query);
  const [notice, setNotice] = useState("");
  const homeEnabled = actor && allowed(homeFeature, access);
  const dashboardPage = path === "/home" || path === "/work";
  const {
    data: dashboard,
    offline,
    error,
    retry,
  } = useModuleHome(
    homeEnabled && path !== workdeskPage.path ? "ui" : null,
    project || "all",
    dashboardPage ? path : "shell",
  );
  const text = homeText(actor?.language);
  const layoutPicker = <LayoutPicker {...{ comfortable, update }} error={prefError} t={text} />;
  function recordRow(r) {
    const [subject, ...details] = r.title.split(" · ");
    return (
      <button
        className="workRow notificationRow"
        key={r.id}
        onClick={() => follow(r.link)}
      >
        <span>
          <strong>{subject}</strong>
          {details.length > 0 && <small>{details.join(" · ")}</small>}
        </span>
      </button>
    );
  }
  function follow(link) {
    const url = new URL(link, location.origin);
    if (url.origin !== location.origin) return;
    const {
      project: code,
      chip,
      id,
      ...options
    } = Object.fromEntries(url.searchParams);
    go(url.pathname, chip || "All", id || "", code || project, options);
  }
  const rows = actor
    ? (dashboard?.work ?? []).map((item) => ({
        ...workRow(item),
        label: text(item.statusWord),
        meta: item.card
          ? cardLine(item.card, actor.language)
          : text(item.detail),
      }))
    : all.filter(
        (row) =>
          access.includes(row.permission) &&
          (!project || row.project === project),
      );
  const pages = modules.filter((m) => allowed(m, access));
  const favouritesPages = actor
    ? (menu?.groups ?? []).flatMap((group) =>
        group.pages.map((item) => ({
          ...item,
          Icon: menuIcons[item.icon] ?? menuIcons.folder,
          permission:
            modules.find((m) => m.path === item.path)?.permission ??
            item.permission,
        })),
      )
    : pages;
  const stars = saved.paths
    .map((path) => favouritesPages.find((p) => p.path === path))
    .filter(Boolean);
  const hrPages = actor
    ? hr.filter((p) => hasPath(p.path))
    : access.includes("hr")
      ? hr.filter((p) => !actor || access.includes(p.permission))
      : [];
  const hrActive = hrPages.find((p) => p.path === path);
  const admin = adminPages(access, !!actor);
  admin.pages = admin.pages.filter((p) => hasPath(p.path));
  const active = admin.pages.find((p) => p.path === path);
  const page = pages.find((m) => m.path === path);
  const projectResult = useServerData(
    actor && page && path === "/projects",
    "proj/projects",
    scope,
  );
  const record = rows.find((row) => row.id === id);
  const captureRecords = menu?.captureRecords ?? [];
  const target = scanTargets.find(
    (t) =>
      t.route === path &&
      (actor
        ? captureRecords.some((r) => r.route === path)
        : allowed(t, access)),
  );
  const kit = path === workdeskPage.path && allowed(workdeskPage, access);
  const queued = usePhotoQueue(actor, project);
  const pending = actor
    ? queued.length
    : entries.filter((entry) => entry.pending && entry.photo).length;
  const channel = scope === "all" ? available[0]?.code : scope;
  const opener = useRef(null);
  useEffect(() => {
    if (!modal) opener.current?.focus({ preventScroll: true });
  }, [modal]);
  function open(title) {
    if(title===camera && path==="/plant/equipment"&&id&&actor?.permissions.includes("plant.machine.create")&&actor.permissions.includes("core.file.attach")&&window.matchMedia("(max-width: 767px)").matches && route.tab!=="paper"){
      go(path,"All",id,project,{tab:"paper"});return;
    }
    if (!modal) opener.current = document.activeElement;
    if (!modal) history.pushState({ sheet: true }, "");
    search("");
    setModal(title);
  }
  function close() {
    if (history.state?.sheet) history.back();
    else setModal("");
  }
  function go(
    to,
    chip = "All",
    item = "",
    code = project,
    options = {},
    replace = false,
  ) {
    setImage(null);
    if (actor && to !== path && to !== "/home" && menu?.paths.includes(to))
      saveVisits((previous) => ({
        ...previous,
        [to]: (previous[to] ?? 0) + 1,
      }));
    const base = address(
      to,
      !code && ["/core/home", "/iam/home", "/hr/home","/pay/home","/mdm/home","/plant/home","/rmc/home","/est/home","/proj/home","/bud/home","/plan/home"].includes(to) ? "all" : code,
      chip,
      item,
    );
    const extra = new URLSearchParams(options);
    const url =
      "#" + base + (extra.size ? (base.includes("?") ? "&" : "?") + extra : "");
    if (replace || history.state?.sheet) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
    setModal("");
    setNotice("");
    navigate(current());
  }
  async function choose(code) {
    if (actor) {
      try {
        await api("ui/context", {
          method: "PUT",
          body: { projectId: code || "all" },
        });
      } catch {
        setNotice("Unable to change project");
        return;
      }
    }
    setImage(null);
    go(
      path === "/record" ? "/work" : path === "/plant/record" ? "/plant/home" : path,
      "All",
      "",
      code,
      route.tab ? { tab: route.tab } : route.q ? { q: route.q } : {},
    );
  }
  function advance(row) {
    const step = row.step + 1;
    const status = step >= 2 ? "Done" : "Waiting";
    saveRows(
      all.map((item) =>
        item.id === row.id ? { ...item, step, status, label: status } : item,
      ),
    );
    go("/record", "All", row.id);
  }
  function send(message) {
    return save((previous) => [
      ...previous,
      { ...message, channel, pending: !navigator.onLine },
    ]);
  }
  async function scan(value) {
    if (actor) {
      const result = await api("ui/qr/resolve", {
        query: { code: value.trim() },
      });
      follow(result.link);
      return;
    }
    const match = rows.find(
      (row) => row.id.toLowerCase() === value.toLowerCase(),
    );
    go("/record", "All", match?.id || value);
  }
  useEffect(() => {
    const back = () => {
      navigate(current());
      setModal("");
      setNotice("");
      setImage(null);
    };
    const keyboard = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open("Search");
      }
    };
    window.addEventListener("popstate", back);
    window.addEventListener("keydown", keyboard);
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("keydown", keyboard);
    };
  }, [modal]);
  useEffect(() => {
    if (path === chat) mark(0);
    window.scrollTo(0, 0);
  }, [path]);
  useEffect(() => {
    const flush = () => {
      if (entries.some((m) => m.pending))
        save(entries.map((m) => ({ ...m, pending: false })));
    };
    if (navigator.onLine) flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [entries]);
  const nav = {
    serverGroups: actor ? (menu?.groups ?? []) : null,
    scope,
    follow,
    compact: collapsed,
    t: text,
    expanded: prefs.openGroups,
    change: (openGroups) => update({ openGroups }),
    rows,
    go,
    open,
    path,
    person,
    access,
    stars,
    signOut,
  };
  const controls = (
    <ProjectSwitch t={text} projects={available} project={project} choose={choose} />
  );
  useActiveTabs();
  const home = path === "/home";
  const workflowEnabled =
    actor &&
    access.includes(workflowPage.flag) &&
    access.includes(workflowPage.permission);
  const showFiles =
    actor?.revisionDemo &&
    access.includes(filePage.flag) &&
    access.includes(filePage.permission) &&
    available.length > 0;
  const showRevisions =
    actor?.revisionDemo &&
    access.includes(revisionPage.flag) &&
    access.includes(revisionPage.permission) &&
    available.length > 0;
  const showCodes =
    path === "/work" &&
    actor?.codeSeries?.length > 0 &&
    access.includes(numberingFeature.flag);
  const photosOnly = path === "/work" && route.tab === "photos";
  const inTab = (item) =>
    photosOnly ? item.kind === "photo" : route.tab !== "open" || !item.done;
  const inbox =
    (showCodes || workflowEnabled) && (home || path === "/work") ? (
      <>
        {showCodes && (
          <CodeCard
            key={actor.userId}
            series={actor.codeSeries[0]}
            options={actor.codeSeries}
            projectId={project}
            language={actor.language}
          />
        )}
        {workflowEnabled && !photosOnly && (
          <Approvals
            key={route.chip + (route.tab ?? "")}
            items={dashboard?.work.filter(
              (item) =>
                item.kind === "approval" &&
                inTab(item) &&
                (home ||
                  route.chip === "All" ||
                  workRow(item).status === route.chip),
            )}
            route={{ ...route, id: "" }}
            language={actor.language}
            go={go}
          />
        )}
        {(showFiles || showRevisions) && <div className="chips workLinks">
        {showFiles && (
          <button
            onClick={() =>
              go(filePage.path, "All", "", project || available[0].code)
            }
          >
            {fileWords(actor.language)("files")}
          </button>
        )}
        {showRevisions && (
          <button
            onClick={() =>
              go(revisionPage.path, "All", "", project || available[0].code)
            }
          >
            {revisionWords(actor.language)("title")}
          </button>
        )}
        </div>}
      </>
    ) : null;
  function content() {
    if (actor && !menu)
      return navResult.error ? (
        <ApiState error={navResult.error} t={text} />
      ) : (
        <p role="status">{text("Loading")}</p>
      );

    if (path === workdeskPage.path && !kit)
      return <ApiState error={{ state: "forbidden" }} t={text} />;
    if (actor && dashboardPage && !homeEnabled)
      return <p role="status">{text("unavailable")}</p>;
    if (actor && dashboardPage && offline)
      return (
        <section className="panel padBox">
          <PageHeader title={text(home ? "Home" : "My Work")} />
          <p role="status">
            {text("Offline. Work will refresh when connected.")}
          </p>
          <UploadBanner pending={pending} open={open} t={text} />
        </section>
      );
    if (actor && dashboardPage && !dashboard)
      return error ? (
        <>
          <ApiState error={error} t={text} />
          <button onClick={retry}>{translate(actor.language)("retry")}</button>
        </>
      ) : (
        <p role="status">{translate(actor.language)("loading")}</p>
      );
    if (
      path === filePage.path &&
      id &&
      actor &&
      access.includes(filePage.flag) &&
      access.includes(filePage.permission)
    )
      return (
        <PhotoDetail
          key={id}
          id={id}
          language={actor.language}
          actor={actor}
          records={captureRecords}
          t={text}
        />
      );
    if(actor&&path==="/settings/words")return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><WordsPage {...{actor,go}}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    const calendarPage=calendarPages.find(p=>p.path===path);
    if(actor && calendarPage){
      const Page=CalendarPages[calendarPage.part];
      return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><Page key={path+location.hash} {...{actor,go}}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    }
    if(actor && path===masterPath)return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><CommonMasterPage key={key+scope} {...{actor,go,scope}}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    // Item Master owns rate analysis, including the original Estimates shortcut.
    const modulePage=modulePages.find(p=>p.path===path);
    if(actor && modulePage) return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><modulePage.Page key={path+scope+route.q} {...{actor,route,go,access,choose,follow,hasPath,scope}}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    const reportPage=reportPages.find(p=>p.path===path);
    if(actor && reportPage) return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><reportPage.Page key={path} part={reportPage} actor={actor} project={scope} reports={path==="/payroll/reports"}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    if(actor && path===payPages[0].path)return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><PayHomePage {...{actor,route,go,access,choose,follow,hasPath}}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    if(actor && path==="/payroll/my-payslips")return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><Slips {...{actor,scope}}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    if(actor && payPages.some(p=>p.path===path))return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><PayPages key={path+scope} {...{actor,route,go,scope}}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    if(actor && path===themePage.path)return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><ThemePage {...{actor,go}}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    if(actor && operationsPages.some(p=>p.path===path))return hasPath(path)?<Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><OpsPages key={key+path+scope+route.id} {...{actor,route,scope}}/></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    if(actor && ["/me","/hr/cover","/mis-close"].includes(path)) return hasPath(path)? <Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><UpdatePages layoutPicker={layoutPicker} key={key+path+scope+route.q+route.id} {...{actor,route,scope,go}} /></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    if(actor && ["/my-day","/agentic"].includes(path)) return hasPath(path)? <Suspense fallback={<p className="setupLoading" role="status">{text("Loading")}</p>}><PersonalWork key={key+path+scope} {...{actor,route,scope,go}} /></Suspense>:<ApiState error={{state:"forbidden"}} t={text}/>;
    if(path==="/my-day" && new URLSearchParams(location.search).get("attendanceDemo")!=="on") return <PageHeader title={text("My Day")} />;
    if (path === "/my-day")
      return (
        <HrPage
          key={key + path}
          active={{ id: 19, path, label: "My Day" }}
          personal={person[0]}
          storage={key + "attendance"}
          sites={available}
          {...{ route, go, access }}
        />
      );

    if (showFiles && path === filePage.path)
      return (
        <FilePage
          go={go}
          key={project}
          actor={actor}
          project={project || available[0].code}
        />
      );
    if (showRevisions && path === revisionPage.path)
      return (
        <RevisionPage
          actor={actor}
          showFiles={showFiles}
          key={project}
          project={project || available[0].code}
          language={actor.language}
          go={go}
        />
      );
    if (workflowEnabled && path === workflowPage.path)
      return <Approvals route={route} language={actor.language} go={go} />;
    if (hrActive)
      return (
        <HrPage
          key={path}
          active={hrActive}
          actor={actor}
          authenticated={!!actor}
          language={actor?.language}
          choose={choose}
          follow={follow}
          pages={hrPages}
          sites={available}
          storage={
            hrActive.path === "/att/punch" ? key + "attendance" : undefined
          }
          route={route}
          go={go}
          access={[...access, ...hrPages.map((p) => p.permission)]}
        />
      );
    if (active)
      return (
        <AdminPage
          key={path}
          {...{
            active,
            admin,
            go,
            route,
            person,
            accountAction,
            signOut,
            choose,
          }}
          language={actor?.language}
          authenticated={!!actor}
        />
      );
    if (home)
      return (
        <LaunchpadPage
          dashboard={dashboard}
          visits={visits}
          follow={follow}
          inbox={inbox}
          language={actor?.language}
          {...{
            rows,
            go,
            project,
            person: actor ? actor.name : person[0].split(" ")[0],
            stars,
            open,
            access,
            pending,
          }}
        />
      );
    if (path === chat)
      return (
        <Chat
          key={channel}
          group={route.q}
          project={channel}
          projectName={available.find((p) => p.code === channel)?.name}
          {...{ send, rows, go, actor, follow }}
          messages={entries.filter(
            (item) => item.channel === channel && !item.target,
          )}
        />
      );
    if (path === "/record" && record)
      return (
        <DetailPanel
          row={record}
          config={workConfig}
          advance={advance}
          scan={() => open(camera)}
          open={null}
        />
      );
    if (path === "/field/scan" && access.includes("scan"))
      return (
        <div className="panel padBox">
          <PageHeader title={text("Scan code")} />
          <CodeScanner receive={scan} />
        </div>
      );
    if (actor && target)
      return (
        <CaptureRecord
          key={path + scope + id}
          {...{ actor, target, id, image, setImage }}
          records={captureRecords.filter((r) => r.route === path)}
          t={text}
        />
      );
    if (target)
      return (
        <div className="panel padBox">
          <PageHeader title={target.labelKey} />
          <p>
            {target.hintKey} · {projects.find((p) => p.code === channel)?.name}
          </p>
          {image && (
            <img src={image.photo} className="thumb" alt="Attached photo" />
          )}
          <div className="chips">
            <PhotoPicker label="Take photo" receive={setImage} />
            <PhotoPicker gallery label="From gallery" receive={setImage} />
            <button
              className="primary"
              disabled={!image}
              onClick={() => {
                if (!send({ ...image, target: target.id })) return;
                setImage(null);
                setNotice("Saved locally · Demo");
              }}
            >
              {text("Save photo")}
            </button>
          </div>
          <p role="status">{notice}</p>
          {entries
            .filter(
              (item) => item.channel === channel && item.target === target.id,
            )
            .map((item, i) => (
              <img
                className="thumb"
                key={i}
                src={item.photo}
                alt={item.stamp}
              />
            ))}
        </div>
      );
    if (page || kit) {
      const shared = kit || path === "/work" || path === "/projects";
      const config = {
        ...workConfig,
        ...(kit && actor
          ? {
              load: loadKit,
              rowToItem: workRow,
              mainAction: {
                to: "/work",
                labelKey: "My work",
                permission: "ui.home.view",
              },
            }
          : {}),
        titleKey: kit ? "Workdesk kit" : page.name,
        subtitleKey: photosOnly
          ? text("ui.home.photosToCheck")
          : inbox
            ? translate(actor.language)("otherTasks")
            : shared
              ? workConfig.subtitleKey
              : "Demo · " + page.name,
      };
      return (
        <>
          {path === "/projects" && (
            <div className="projectCards">
              {actor && projectResult.error && (
                <ApiState error={projectResult.error} t={text} />
              )}
              {actor && !projectResult.data && !projectResult.error && (
                <p role="status">{text("Loading")}</p>
              )}
              {(actor
                ? (projectResult.data ?? []).map((p) => ({
                    ...p,
                    value: p.valuePaise / 1_000_000_000,
                  }))
                : projects
              )
                .filter((p) => !project || project === p.code)
                .map((p) => (
                  <button key={p.code} onClick={() => choose(p.code)}>
                    <b>
                      {p.name} · {p.code}
                    </b>
                    {p.place} · {p.work}
                    <span>
                      ₹{p.value} {text("Cr ·")} {p.done}%
                    </span>
                  </button>
                ))}
            </div>
          )}
          <ModuleHome
            dashboard={dashboard}
            follow={follow}
            t={text}
            inbox={inbox}
            {...{ config, route, access, go }}
            advance={actor ? undefined : advance}
            rows={
              kit && actor
                ? undefined
                : dashboard
                  ? rows.filter(
                      (r) =>
                        inTab(r) && (path !== "/work" || r.kind !== "approval"),
                    )
                  : shared
                    ? rows
                    : rows.filter((r) => r.permission === page.permission)
            }
            scan={() => open(camera)}
          />
        </>
      );
    }
    return (
      <>
        <PageHeader title={text("Record or page unavailable")} />
        <p>{text("Check the project and your demo role.")}</p>
        <button onClick={() => go("/home")}>{text("Home")}</button>
      </>
    );
  }
  return (
    <div
      className={
        "frame " +
        (collapsed ? "compact " : "") +
        (scanLayout ? "scanLayout " : "") +
        (comfortable ? "comfortable " : "") +
        (path === chat ? "chatting" : "")
      }
    >
      <FigureProvider>
      <Navigation {...nav} collapse={() => collapse(!collapsed)} />
      <div className="workspace">
        <div className="top">
          <button
            className="drawerToggle"
            aria-label={text("Menu")}
            onClick={() => open("Menu")}
          >
            <Menu />
          </button>
          <button
            className="phone projectPill"
            onClick={() => open("Projects")}
          >
            {available.find((p) => p.code === project)?.short ||
              text("Both projects")}
            <ChevronDown />
          </button>
          <div className="nonphone">{controls}</div>
          <div className="tools">
            <button
              className="phone toolbarSearch"
              aria-label={text("Search")}
              onClick={() => open("Search")}
            >
              <Search />
            </button>
            <button
              aria-label={text("Quick create")}
              className="nonphone"
              onClick={() => open("Quick create")}
            >
              <Plus />
            </button>
            {access.includes("scan") && (
              <button
                className="primary capture"
                aria-label={camera}
                onClick={() => open(camera)}
              >
                <Camera />
                <span className="nonphone">{text("Scan · Photo")}</span>
              </button>
            )}
            <button
              className="nonphone"
              aria-label={text("Chat")}
              onClick={() => go(chat)}
            >
              <MessageSquare />
              {!!unread && <i>{unread}</i>}
            </button>
            <button
              aria-label={text("Notifications")}
              onClick={() => open("Notifications")}
            >
              <Bell />
              {actor
                ? bell.data?.count > 0 && <i>{bell.data.count}</i>
                : rows.some((r) => r.status === "Late") && <i />}
            </button>
            <button
              className="nonphone"
              aria-label={text("Help")}
              onClick={() => open("Help")}
            >
              <CircleHelp />
            </button>
          </div>
        </div>
        <div className="content">
          {notice === "Unable to change project" && (
            <p role="alert">{notice}</p>
          )}
          <ErrorBoundary at={path + scope + id + route.q} home={() => go("/home")}>
            {/* The money line of the paper that a page has open (ERP-160). */}
            <UnderHeading.Provider value={actor && id && id !== "new" && paperPages[path]
              ? <Suspense fallback={null}><DocLinkBar key={path+id} type={paperPages[path]} {...{id,actor,go,scope}}/></Suspense>
              : null}>
            <Page render={content} />
            </UnderHeading.Provider>
          </ErrorBoundary>
        </div>
      </div>
      <BottomNav
        {...{ go, open, path, unread }}
        slots={scanLayout ? menu.bottomBar : menu?.compactBar}
        t={(key) => say(actor?.language, key, {}, { short: true })}
      />
      {wordNotice&&<div className="wordPicking" role="status">{text("Words updated")} · {wordNotice}</div>}
      {picking&&!modal&&<Suspense fallback={null}><WordSuggestion actor={actor} close={()=>pickWord(false)}/></Suspense>}
      {modal && (
        <Overlay key={modal} title={modal} close={close} t={text}>
          {(modal==="Menu"||modal==="Account")&&actor?.wordsVersion!=null&&actor.wordSuggestions!==false&&
            <button onClick={()=>{close();pickWord(true)}}>{text("This word is wrong")}</button>}
          {modal === "Menu" && <><LanguagePicker /><Navigation drawer {...nav} /></>}
          {modal === "Projects" && controls}
          {modal === camera && (
            <ScanPhotoSheet
              progress={hasPath("/plan/photos") ? ()=>go("/plan/photos","All","",project) : undefined}
              t={text}
              openPage={() => go("/field/scan")}
              access={access}
              scan={scan}
              actor={actor}
              records={captureRecords}
              projects={available}
              project={project}
              home={() => go("/home")}
              attach={(to, photo, site) => {
                go(to, "All", "", site || project);
                setImage(photo);
              }}
            />
          )}
          {modal === "Account" && (
            <>
              {actor&&hasPath("/me")&&<button onClick={()=>go("/me")}>{say(actor.language,"My profile")}</button>}
              {!actor && (
                <label>
                  {text("Demo role")}
                  <select
                    value={role}
                    onChange={(e) => {
                      go("/home");
                      setRole(Number(e.target.value));
                    }}
                  >
                    {people.slice(0, 3).map(([name, title], i) => (
                      <option key={name} value={i}>
                        {name} · {title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {layoutPicker}
              <LanguagePicker />
              {actor && menu?.scan && (
                <button
                  className="phone"
                  aria-pressed={scanLayout}
                  onClick={() => changeBar(!scanLayout)}
                >
                  {text("Center Scan on phone")}
                </button>
              )}
              {syncPreferences && (
                <>
                  <FieldError name="openGroups" error={prefError} t={text} />
                  {prefError?.state !== "invalid" && (
                    <ApiState error={prefError} t={text} />
                  )}
                </>
              )}
              <button onClick={() => open("Starred")}>
                {text("Edit starred pages")}
              </button>
              {admin.pages
                .filter((p) => p.permission === "home")
                .map((p) => (
                  <button key={p.path} onClick={() => go(p.path)}>
                    {p.label}
                  </button>
                ))}
              {accountAction && (
                <>
                  <button onClick={() => accountAction("enrol")}>
                    {text("Set up a new authenticator")}
                  </button>
                  <button onClick={() => accountAction("pin")}>{text("Set PIN")}</button>
                  <button onClick={() => accountAction("password")}>
                    {text("Choose a new password")}
                  </button>
                </>
              )}
              <button className="danger" onClick={signOut}>
                {text("Sign out")}
              </button>
            </>
          )}
          {modal === "Starred" && (
            <>
              <ApiState error={saved.error} t={text} />
              {favouritesPages.map((item) => (
                <button
                  key={item.path}
                  disabled={saved.pending}
                  aria-pressed={saved.paths.includes(item.path)}
                  onClick={() => saved.toggle(item.path)}
                >
                  <Star />
                  {text(item.name)}
                </button>
              ))}
            </>
          )}
          {modal === "Search" && (
            <input
              type="search"
              autoFocus
              aria-label={text("Search pages and records")}
              value={query}
              placeholder={text("Search pages and records")}
              onChange={(e) => search(e.target.value)}
            />
          )}
          {actor && modal === "Search" && (
            <>
              <ApiState error={searchResult.error} t={text} />
              {searchResult.commands.map((m) => (
                <button key={m.path} onClick={() => go(m.path)}>
                  {text(m.name)}
                </button>
              ))}
              {searchResult.records.map(recordRow)}
            </>
          )}
          {actor && modal === "Notifications" && (
            <>
              <ApiState error={bell.error} t={text} />
              {bell.data?.items.map(recordRow)}
              {bell.data?.count === 0 && <p>{text("All caught up")}</p>}
            </>
          )}
          {!actor &&
            ["Search", "Notifications"].includes(modal) &&
            rows
              .filter((r) =>
                modal === "Notifications"
                  ? r.status === "Late"
                  : (r.title + r.id)
                      .toLowerCase()
                      .includes(query.toLowerCase()),
              )
              .map((r) => (
                <button
                  key={r.id}
                  onClick={() =>
                    actor ? follow(r.link) : go("/record", "All", r.id)
                  }
                >
                  {r.title}
                </button>
              ))}
          {!actor &&
            modal === "Notifications" &&
            (!actor || dashboard) &&
            !rows.some((r) => r.status === "Late") && <p>{text("All caught up")}</p>}
          {!actor &&
            modal === "Search" &&
            [
              ...pages,
              ...hrPages.slice(1).map((p) => ({ name: p.label, path: p.path })),
              ...admin.pages
                .slice()
                .filter((p) => !p.path.endsWith("/home"))
                .map((p) => ({ name: p.label, path: p.path })),
            ]
              .filter((item) =>
                item.name.toLowerCase().includes(query.toLowerCase()),
              )
              .map((m) => (
                <button key={m.path} onClick={() => go(m.path)}>
                  {m.name}
                </button>
              ))}
          {modal === "Quick create" && (
            <>
              {access.includes("scan") && (
                <button onClick={() => open(camera)}>{text("Add a site photo")}</button>
              )}
              <button onClick={() => go(chat)}>{text("New message")}</button>
            </>
          )}
          {modal === "Outbox" && actor && (
            <>
              <p>{text("Uploads resume when connected.")}</p>
              <QueueItems items={queued} t={fileWords(actor.language)} />
            </>
          )}
          {modal === "Outbox" && !actor && (
            <p>
              {pending} {text("photos waiting. Reconnecting moves these to local demo history only.")}
            </p>
          )}
          {modal === "Demo data" && (
            <p>{text("Photo review and spend totals need a connected ERP.")}</p>
          )}
          {modal === "Help" && actor && (
            <>
              <p>
                {text(
                  "Use Search to find a page. Choose Scan · Photo to upload a photo or enter a record code.",
                )}
              </p>
              <HelpWords t={text} />
            </>
          )}
          {modal === "Help" && !actor && (
            <p>
              {text("Sample workspace. Changes and photos stay in this browser. Use sample data only. Press Ctrl K to find a page, or scan PO-1187 to open the steel order.")}
            </p>
          )}
        </Overlay>
      )}
      </FigureProvider>
    </div>
  );
}
