// The checklists of the two projects up to 18 Dec 2026 (ERP-110): what the Quality
// Manager locked, the lines that were added, and the two questions that wait with
// Murali D. Invented, and all of it through the services. seeds/demo/qa.js calls each
// part at its place in the story, so that a request has the version of its day.
import { addLine, decideChange, putSetting } from "../../src/server/modules/qa/checklists.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  shuttering = "ITP-RCC-01.1",
  steel = "ITP-RCC-01.2";
// Staging and shuttering at Lakeview as the first version had it.
export const lakeShuttering = [
  { key: "COVER", text: "Cover blocks 40 mm fixed", te: "40 మి.మీ కవర్ బ్లాకులు బిగించారు", hold: true, source: "STANDARD" },
  { key: "LINE", text: "Shuttering plumb and aligned", te: "షట్టరింగ్ నిలువుగా, సరైన వరుసలో ఉంది", hold: true, source: "STANDARD" },
  { key: "JOINTS", text: "Plywood joints taped", te: "ప్లైవుడ్ అతుకులకు టేప్ వేశారు", source: "STANDARD" },
  { key: "CLEAN", text: "Clean, no loose material", te: "శుభ్రంగా ఉంది, వదులు పదార్థం లేదు", source: "STANDARD" },
  { key: "PROPS", text: "Staging props at 1.0 m", te: "స్టేజింగ్ ప్రాప్స్ 1.0 మీటర్‌కు ఒకటి", hold: true },
];
export function checklistStory(d) {
  const { at, call } = d;
  const approve = (time, { change }) => {
    at(time);
    call(
      decideChange,
      "murali.d",
      { action: "approve", version: change.version },
      { id: change.id },
      "demo-line-ok-" + change.id,
    );
  };
  return {
    locks() {
      at("2026-11-13 12:00");
      for (const lineKey of ["COVER", "LINE"])
        call(
          putSetting,
          "murali.d",
          { projectId: lake, locked: true, reason: "Never left out at any column or slab" },
          { templateId: shuttering, lineKey },
          "demo-lock-" + lineKey,
        );
    },
    pileHeads() {
      at("2026-12-14 17:30");
      approve(
        "2026-12-15 11:00",
        call(
          addLine,
          "rajesh.v",
          {
            projectId: bridge,
            element: bridge + ".03.002",
            text: "Pile heads chipped to cut-off level and bars cleaned",
            te: "పైల్ హెడ్స్ కట్ ఆఫ్ లెవెల్ వరకు చిప్ చేసి కడ్డీలు శుభ్రం చేశారు",
            photo: true,
            hold: true,
            reason: "The cap sits on the pile heads, and the bars were dirty at P6",
          },
          { templateId: steel },
          "demo-pile-heads",
        ),
      );
    },
    shutterOil() {
      at("2026-12-15 18:00");
      approve(
        "2026-12-16 10:00",
        call(
          addLine,
          "sunitha.k",
          {
            projectId: lake,
            text: "Shutter oil applied, no excess",
            te: "షట్టర్ ఆయిల్ రాశారు, ఎక్కువ లేదు",
            photo: true,
            reason: "Oil on the bars was seen at slab 13",
          },
          { templateId: shuttering },
          "demo-shutter-oil",
        ),
      );
    },
    waiting() {
      at("2026-12-17 16:00");
      call(
        putSetting,
        "ramesh.p",
        {
          projectId: lake,
          element: lake + ".03.004",
          on: false,
          reason: "Steel column moulds have no plywood joints",
        },
        { templateId: shuttering, lineKey: "JOINTS" },
        "demo-joints-off",
      );
      at("2026-12-17 17:00");
      call(
        addLine,
        "gopal.k",
        {
          projectId: bridge,
          text: "Weight per metre at site for 8 and 10 mm",
          te: "8, 10 మి.మీ కడ్డీల మీటర్ బరువు సైట్‌లో",
          frequency: "LOT",
          place: "SITE",
          dueDays: 1,
          unit: "kg/m",
          least: 0,
          reason: "Thin bars came light in the last two loads",
        },
        { templateId: "TEST.TMT" },
        "demo-weight-8-10",
      );
    },
  };
}
