// Workers and training of the two projects on 18 Dec 2026 (ERP-119): the induction
// of each site with its questions, the time of today, the cards that were read at
// the gate, the refreshers and our labour papers. All of it is invented, and all
// of it goes through the services. The workers themselves and the talks are made in
// hse.js, because the permits name them.
import { scanGate } from "../../src/server/modules/hse/gate.js";
import { planSession, saveContent } from "../../src/server/modules/hse/induction.js";
import {
  renewLabour,
  saveLabour,
  submitLabour,
} from "../../src/server/modules/hse/labourDocuments.js";
import { planTopic } from "../../src/server/modules/hse/talks.js";
import { bookRefresher, saveWorker } from "../../src/server/modules/hse/workers.js";
import { atomic } from "../../src/server/modules/updates/store.js";
import { hseDesk } from "./hse.js";
const lake = "LVR-A",
  bridge = "NH44-B";
// What the two sites tell a new worker. The assembly point is the one of the plan.
const texts = (place) => ({
  en: {
    emergency: "Stop work, shout for help and tell your supervisor. First aid is at the site office.",
    assembly: `When the siren sounds, walk to the assembly point: ${place.en}. Stay there until your name is called.`,
    permits: "No work at height, near deep pits, in closed places or with fire before its permit is active. Ask your supervisor to show it.",
    penalties: "Helmet, shoes and jacket at all times, harness above 2 m. A default is charged to your contractor, never to your wage.",
  },
  te: {
    emergency: "పని ఆపండి, సాయం కోసం గట్టిగా పిలవండి, సూపర్‌వైజర్‌కి చెప్పండి. ఫస్ట్ ఎయిడ్ సైట్ ఆఫీసులో ఉంది.",
    assembly: `సైరన్ మోగితే నడుచుకుంటూ అందరూ చేరే చోటికి వెళ్లండి: ${place.te}. మీ పేరు పిలిచే వరకు అక్కడే ఉండండి.`,
    permits: "ఎత్తులో, లోతైన గుంతల దగ్గర, మూసి ఉన్న చోట, మంటతో చేసే పని పర్మిట్ వచ్చాకే మొదలు పెట్టండి. పర్మిట్ చూపించమని సూపర్‌వైజర్‌ని అడగండి.",
    penalties: "హెల్మెట్, షూస్, జాకెట్ ఎప్పుడూ వేసుకోండి. 2 మీటర్ల పైన హార్నెస్ పెట్టుకోండి. తప్పు జరిగితే పెనాల్టీ మీ కాంట్రాక్టర్‌కి, మీ కూలిలో కోత ఉండదు.",
  },
  hi: {
    emergency: "काम रोकें, मदद के लिए आवाज़ दें और सुपरवाइज़र को बताएं. फ़र्स्ट एड साइट ऑफ़िस में है.",
    assembly: `सायरन बजे तो पैदल इकट्ठा होने की जगह जाएं: ${place.hi}. नाम पुकारे जाने तक वहीं रहें.`,
    permits: "ऊंचाई पर, गहरे गड्ढे के पास, बंद जगह में या आग वाला काम परमिट चालू होने के बाद ही करें. सुपरवाइज़र से परमिट दिखाने को कहें.",
    penalties: "हेलमेट, जूते और जैकेट हमेशा पहनें, 2 मीटर से ऊपर हार्नेस. गलती का पैसा आपके ठेकेदार से कटता है, आपकी मज़दूरी से कभी नहीं.",
  },
});
const say = (en, te, hi) => ({ en, te, hi });
const questions = [
  {
    text: say("The siren sounds. What do you do?", "సైరన్ మోగింది. ఏం చేస్తారు?", "सायरन बजा. आप क्या करेंगे?"),
    options: [
      say("Finish my work first", "ముందు నా పని పూర్తి చేస్తాను", "पहले अपना काम पूरा करूंगा"),
      say("Walk to the assembly point", "అందరూ చేరే చోటికి నడిచి వెళ్తాను", "इकट्ठा होने की जगह जाऊंगा"),
      say("Go home", "ఇంటికి వెళ్తాను", "घर चला जाऊंगा"),
    ],
    answer: 1,
  },
  {
    text: say("When may work at height start?", "ఎత్తులో పని ఎప్పుడు మొదలు పెట్టాలి?", "ऊंचाई का काम कब शुरू करें?"),
    options: [
      say("When its permit is active", "పర్మిట్ వచ్చాక", "परमिट चालू होने पर"),
      say("When the material is there", "మెటీరియల్ వచ్చాక", "मटेरियल आने पर"),
    ],
    answer: 0,
  },
  {
    text: say("Above which height do you wear a harness?", "ఎంత ఎత్తు పైన హార్నెస్ పెట్టుకోవాలి?", "कितनी ऊंचाई के ऊपर हार्नेस पहनते हैं?"),
    options: [
      say("10 m", "10 మీటర్లు", "10 मीटर"),
      say("5 m", "5 మీటర్లు", "5 मीटर"),
      say("2 m", "2 మీటర్లు", "2 मीटर"),
    ],
    answer: 2,
  },
  {
    text: say("You see a missing guard rail. What do you do?", "గార్డ్ రెయిల్ లేదని చూశారు. ఏం చేస్తారు?", "गार्ड रेल गायब दिखी. आप क्या करेंगे?"),
    options: [
      say("Work carefully", "జాగ్రత్తగా పని చేస్తాను", "ध्यान से काम करूंगा"),
      say("Stop and tell the supervisor", "పని ఆపి సూపర్‌వైజర్‌కి చెప్తాను", "काम रोककर सुपरवाइज़र को बताऊंगा"),
    ],
    answer: 1,
  },
];
export function seedHseWorkerRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = hseDesk(db, config),
    { s, at, call } = d,
    changes = () => s.one("SELECT total_changes() n").n;
  if (
    s.one("SELECT 1 FROM hse_gate_scans WHERE company_id=?", s.c) ||
    !s.one("SELECT 1 FROM hse_workers WHERE company_id=? AND code='BHV-W-133'", s.c)
  )
    return 0;
  const before = changes();
  return atomic(db, () => {
    const sites = [
      {
        projectId: lake,
        safety: "anil.r",
        manager: "ramesh.p",
        gate: "raju.b",
        place: say("Main gate", "మెయిన్ గేట్", "मेन गेट"),
        room: "Training room, main gate",
        opens: "07:00",
        licence: "2027-10-31",
      },
      {
        projectId: bridge,
        safety: "farhan.s",
        manager: "venkat.s",
        gate: "mahender.g",
        place: say("Site office, pier P6", "సైట్ ఆఫీస్, పియర్ P6", "साइट ऑफ़िस, पियर P6"),
        room: "Site office",
        opens: "06:40",
        licence: "2026-12-31",
      },
    ];
    for (const x of sites) {
      const { projectId } = x;
      at("2026-11-05 11:00");
      call(saveContent, x.safety, { projectId, texts: texts(x.place), questions, passPercent: 75, validDays: 365 });
      // Our labour papers, entered and given to the client in November.
      for (const [kind, authority, validTo, cover] of [
        ["LABOUR_LICENCE", "Labour Department (demo)", x.licence],
        ["EPFO", "EPFO regional office (demo)"],
        ["ESIC", "ESIC sub-regional office (demo)"],
        ["BOCW_REGISTRATION", "BOCW Welfare Board (demo)", "2027-10-31"],
        ["INSURANCE", "Insurer (demo)", "2027-06-30", "EMPLOYEES_COMPENSATION"],
        ["INSURANCE", "Insurer (demo)", "2027-06-30", "CONTRACTORS_ALL_RISK"],
      ]) {
        at("2026-11-05 14:00");
        const paper = call(saveLabour, x.manager, {
          projectId,
          kind,
          cover,
          number: ["DEMO", projectId, (cover ?? kind).slice(0, 4)].join("-"),
          authority,
          validTo,
        }).documents.find((p) => p.kind === kind && (p.cover ?? undefined) === cover);
        at("2026-11-06 11:00");
        call(submitLabour, x.manager, { version: paper.version, on: "2026-11-06" }, { id: paper.id });
        if (validTo === "2026-12-31") {
          at("2026-12-10 12:00");
          call(renewLabour, x.manager, { version: paper.version + 1, on: "2026-12-10" }, { id: paper.id });
        }
      }
    }
    // The two whose height training is over get their refresher on Sunday.
    at("2026-12-14 09:00");
    for (const c of s.all(
      "SELECT c.id,c.version FROM hse_worker_certs c JOIN hse_workers w ON w.id=c.worker_id WHERE c.company_id=? AND w.code IN ('BHV-W-114','BHV-W-121') AND c.kind='HEIGHT' ORDER BY w.code",
      s.c,
    ))
      call(bookRefresher, "anil.r", { version: c.version, on: "2026-12-20" }, { id: c.id });
    // The induction of today, and two new workers who come before it.
    at("2026-12-17 16:00");
    call(planSession, "anil.r", { projectId: lake, at: "2026-12-18T11:30:00+05:30", place: sites[0].room });
    call(planTopic, "anil.r", { projectId: lake, day: "2026-12-19", topic: "Double lanyard: one hook always fixed" });
    at("2026-12-18 07:20");
    const { subcontractor_id: bhavani } = s.one(
      "SELECT subcontractor_id FROM hse_workers WHERE company_id=? AND code='BHV-W-087'",
      s.c,
    );
    for (const [code, name] of [
      ["BHV-W-131", "Mallesh G"],
      ["BHV-W-132", "Yellaiah P"],
    ])
      call(saveWorker, "anil.r", { projectId: lake, code, name, trade: "Concrete gang", subcontractorId: bhavani });
    // Six cards a minute from the opening of the gate.
    for (const x of sites)
      s.all("SELECT code FROM hse_workers WHERE company_id=? AND project_id=? ORDER BY created_at DESC,code", s.c, x.projectId).forEach(
        ({ code }, n) => {
          const minute = Number(x.opens.slice(3)) + 20 + Math.floor(n / 6);
          at(`2026-12-18 ${String(Number(x.opens.slice(0, 2)) + Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`);
          call(scanGate, x.gate, { projectId: x.projectId, code });
        },
      );
    return changes() - before;
  });
}
