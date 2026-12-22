import { words } from "../updates/labels";
const te = {
  Estimates: "అంచనాలు",
  "Rate analysis from item, machine, plant and labour rates, client BOQ and estimates for tenders":
    "పదార్థాలు, యంత్రాలు, ప్లాంట్, కూలీల ధరల విశ్లేషణ, క్లయింట్ బీఓక్యూ, టెండర్ అంచనాలు",
  "Estimates in progress": "కొనసాగుతున్న అంచనాలు",
  "Items not priced": "ధర లేని అంశాలు",
  "Rates out of date": "పాత ధరలు",
  "Waiting for approval": "ఆమోదం కోసం",
  "Rate analysis": "ధర విశ్లేషణ",
  "New estimate": "కొత్త అంచనా",
  "In approval": "ఆమోదంలో",
  Released: "విడుదలైంది",
  "Re-price": "ధరలు సవరించు",
  "Rates used this month": "ఈ నెల వాడిన ధరలు",
  "Materials with GST": "జీఎస్టీతో పదార్థాలు",
  "Machine rates": "యంత్రాల ధరలు",
  "Plant cost for 1 m³": "ప్లాంట్ ఖర్చు (1 m³)",
  Labour: "కూలీలు",
  trades: "వృత్తులు",
  "What the estimate is made of (%)": "అంచనా ఖర్చుల విభజన (%)",
  Materials: "పదార్థాలు",
  Machinery: "యంత్రాలు",
  "Plant concrete": "ప్లాంట్ కాంక్రీటు",
  Other: "ఇతరాలు",
  Resource: "వనరు",
  Resources: "వనరులు",
  "Selling value": "అమ్మకపు విలువ",
  Margin: "మార్జిన్",
  "Not priced": "ధర లేదు",
  "Out of date": "పాత ధర",
  Draft: "ముసాయిదా",
  "Await approval": "ఆమోదం కోసం వేచి ఉండండి",
  "Review machine rate": "యంత్ర ధర పరిశీలించండి",
  "Check client quantities": "క్లయింట్ పరిమాణాలు చూడండి",
  "Check resources": "వనరులు పరిశీలించండి",
  "Price BOQ items": "బీఓక్యూ ధరలు నమోదు చేయండి",
  "Machine rate review": "యంత్ర ధర పరిశీలన",
  "Estimate re-priced": "ధరలు సవరించారు",
  "Re-price failed. Refresh and try again": "ధరలు మారలేదు. మళ్లీ ప్రయత్నించండి",
  "Photo saved": "ఫోటో భద్రపరిచారు",
  "Waiting to send": "పంపాల్సి ఉంది",
  Photo: "ఫోటో",
  "No rates": "ధరలు లేవు",
  Checked: "పరిశీలించారు",
  Published: "ప్రచురించారు",
  Title: "శీర్షిక",
  Region: "ప్రాంతం",
  Items: "అంశాలు",
  "Rate analyses": "ధర విశ్లేషణలు",
  "Save draft": "ముసాయిదా భద్రపరచు",
  "Check title, region and due date": "శీర్షిక, ప్రాంతం, గడువు పరిశీలించండి",
  "Draft, submitted and returned estimates and client BOQs":
    "ముసాయిదా, పంపిన, తిరిగి వచ్చిన అంచనాలు, క్లయింట్ బీఓక్యూలు",
  "Open BOQ items without a price, counted once":
    "ధర లేని బీఓక్యూ అంశాలను ఒక్కసారి లెక్కిస్తారు",
  "Items with a newer released analysis or a changed library rate":
    "కొత్త విశ్లేషణ లేదా మారిన ధర ఉన్న అంశాలు",
  "Estimates and rate analyses submitted for approval":
    "ఆమోదానికి పంపిన అంచనాలు, ధర విశ్లేషణలు",
  "Work list": "పనుల జాబితా",
  "Both projects": "రెండు ప్రాజెక్టులు",
  "No matching records": "రికార్డులు లేవు",
  "No matching tasks": "పనులు లేవు",
  "Next step": "తదుపరి దశ",
  Owner: "బాధ్యులు",
  Complete: "పూర్తయింది",
  open: "పెండింగ్",
  late: "ఆలస్యం",
  Open: "తెరువు",
  "Try again": "మళ్లీ ప్రయత్నించండి",
};
export const estText = (language) => (key) =>
  (language === "te" && te[key]) || words(language)(key);
export const money = (n) =>
  "₹" +
  (n >= 1e9
    ? (n / 1e9).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " Cr"
    : (n / 100).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }));

export const rateTabs = {
  materials: "Materials with GST",
  machines: "Machine rates",
  plant: "Plant cost for 1 m³",
  labour: "Labour",
};
