// The words of the signature parts and of the check page of a paper.
const te = {
  "My signature": "నా సంతకం",
  "Draw or upload": "గీయండి లేదా అప్‌లోడ్ చేయండి",
  Draw: "గీయండి",
  "Upload a picture": "ఫోటో అప్‌లోడ్ చేయండి",
  "Sign in this space with a finger or the mouse.":
    "ఈ చోటులో వేలితో లేదా మౌస్‌తో సంతకం చేయండి.",
  "Take a photo of your signature on plain white paper.":
    "తెల్ల కాగితం మీద మీ సంతకాన్ని ఫోటో తీయండి.",
  "Place to sign": "సంతకం చేసే చోటు",
  Clear: "తుడిచేయి",
  "On the paper": "కాగితం మీద ఇలా ఉంటుంది",
  "Approved by": "ఆమోదించినవారు",
  "Authorised by": "అధీకృతం చేసినవారు",
  "Your name": "మీ పేరు",
  "I agree that my signature is printed in my own box when I approve a document. I can take this back at any time. Papers that I signed before keep it.":
    "నేను ఒక పత్రాన్ని ఆమోదించినప్పుడు నా సంతకం నా బాక్స్‌లో ప్రింట్ కావడానికి అంగీకరిస్తున్నాను. ఈ అంగీకారాన్ని ఎప్పుడైనా వెనక్కి తీసుకోవచ్చు. ముందు సంతకం చేసిన పత్రాల్లో అది అలాగే ఉంటుంది.",
  "A determined person can copy a picture from any PDF or paper. The approval record in the ERP is the proof, not the picture.":
    "ఏ PDF లేదా కాగితం నుంచైనా ఎవరైనా ఫోటోను కాపీ చేయగలరు. ERP లోని ఆమోదం రికార్డే రుజువు, ఫోటో కాదు.",
  "Authenticator code": "ధృవీకరణ యాప్ కోడ్",
  "Set up your authenticator in Account first":
    "ముందు ఖాతా పేజీలో మీ ధృవీకరణ యాప్‌ను సెటప్ చేయండి",
  "Save my signature": "నా సంతకం సేవ్ చేయి",
  Replace: "మార్చు",
  Remove: "తీసేయి",
  Cancel: "రద్దు",
  "Remove your signature? New papers will print only your name.":
    "మీ సంతకం తీసేయాలా? కొత్త పత్రాల్లో మీ పేరు మాత్రమే ప్రింట్ అవుతుంది.",
  "Your signature is kept": "మీ సంతకం భద్రంగా ఉంది",
  since: "నుండి",
  "No signature is kept. Your papers print your name only.":
    "సంతకం లేదు. మీ పత్రాల్లో మీ పేరు మాత్రమే ప్రింట్ అవుతుంది.",
  "The company has not switched on signatures. You can keep yours ready.":
    "కంపెనీ ఇంకా సంతకాలను ఆన్ చేయలేదు. మీది సిద్ధంగా ఉంచుకోవచ్చు.",
  "Where my signature was used": "నా సంతకం ఎక్కడ వాడారు",
  "Signatures of the company": "కంపెనీ సంతకాలు",
  "Not used yet": "ఇంకా వాడలేదు",
  "Switch off": "ఆపేయి",
  for: "తరఫున:",
  Removed: "తీసేశారు",
  Previous: "ముందు",
  Next: "తర్వాత",
  "Changed after approval": "ఆమోదం తర్వాత మారింది",
  "Sent back": "తిప్పి పంపారు",
  "Your signature goes into the box": "మీ సంతకం ఈ బాక్స్‌లోకి వెళ్తుంది:",
  "Only your name will print.": "మీ పేరు మాత్రమే ప్రింట్ అవుతుంది.",
  "Add your signature": "మీ సంతకం జోడించండి",
  "Check of a paper": "పత్రం తనిఖీ",
  Number: "నంబర్",
  Revision: "రివిజన్",
  Date: "తేదీ",
  Matches: "సరిపోయింది",
  "Does not match": "సరిపోలేదు",
  "The approved document in the ERP is the same as when it was signed.":
    "ERP లోని ఆమోదిత పత్రం సంతకం చేసినప్పుడు ఉన్నట్లే ఉంది.",
  "The document was changed, sent back or replaced after it was signed.":
    "సంతకం తర్వాత పత్రాన్ని మార్చారు, తిప్పి పంపారు లేదా కొత్తది వచ్చింది.",
  "This code belongs to no paper of the ERP.": "ఈ కోడ్ ERP లోని ఏ పత్రానిదీ కాదు.",
  "No signature is seen on the picture": "ఫోటోలో సంతకం కనిపించలేదు",
  "Take the picture on plain white paper": "తెల్ల కాగితం మీద ఫోటో తీయండి",
  "Choose a PNG or JPEG picture": "PNG లేదా JPEG ఫోటో ఎంచుకోండి",
  "The code is not right": "కోడ్ సరైనది కాదు",
  "Try again later": "కొంతసేపటి తర్వాత ప్రయత్నించండి",
  Loading: "లోడ్ అవుతోంది",
  "Who approved": "ఆమోదించినవారు",
  page: "పేజీ",
};
export const signatureText = (language) => (key) =>
  language === "te" ? (te[key] ?? key) : key;
