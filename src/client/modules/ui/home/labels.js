const labels = {
  "ui.home.needsYou": ["Needs you", "మీ కోసం"],
  "ui.home.lateItems": ["Late items", "గడువు దాటినవి"],
  "ui.home.photosToCheck": ["Photos to check", "చూడాల్సిన ఫోటోలు"],
  "ui.home.spendThisMonth": ["Spend this month", "ఈ నెల ఖర్చు"],
  "ui.home.chart": ["Work by project", "ప్రాజెక్టు వారీగా పనులు"],
  "Procurement is not available yet": [
    "Procurement is not available yet",
    "కొనుగోళ్ల విభాగం ఇంకా అందుబాటులో లేదు",
  ],
  unavailable: ["Home unavailable", "హోమ్ అందుబాటులో లేదు"],
  "Unlinked photo": ["Unlinked photo", "లింక్ చేయని ఫోటో"],
  "Waiting for approval": ["Waiting for approval", "ఆమోదం కోసం వేచి ఉంది"],
  "Sent back": ["Sent back", "వెనక్కి పంపారు"],
  All: ["All", "అన్నీ"],
  Late: ["Late", "ఆలస్యం"],
  Waiting: ["Waiting", "వేచి ఉన్నవి"],
  Done: ["Done", "పూర్తయినవి"],
  open: ["Open", "పెండింగ్"],
  late: ["Late", "ఆలస్యం"],
  Attention: ["Attention", "గమనించండి"],
  "To check": ["To check", "తనిఖీ చేయాలి"],
  Open: ["Open", "పెండింగ్"],
};
export const homeText = (language) => (key) =>
  labels[key]?.[language === "te" ? 1 : 0] ?? key;
