const te = {
  "Colour theme": "రంగుల థీమ్",
  Administration: "నిర్వహణ",
  "The theme changes for everyone in the company.": "థీమ్ కంపెనీలో అందరికీ మారుతుంది.",
  "In use": "వాడుకలో ఉంది",
  "Selected tab": "ఎంచుకున్న ట్యాబ్",
  Button: "బటన్",
  Link: "లింక్",
  Save: "భద్రపరచు",
  Saving: "భద్రపరుస్తోంది",
  "Theme saved": "థీమ్ భద్రపరిచారు",
  Reload: "మళ్లీ తెరవండి",
  Back: "వెనుకకు",
  "Try again": "మళ్లీ ప్రయత్నించండి",
  "Loading…": "తెరుస్తోంది…",
  "No permission": "అనుమతి లేదు",
  "This record changed. Refresh and try again.":
    "ఈ రికార్డు మారింది. మళ్లీ తెరిచి ప్రయత్నించండి.",
  "Service unavailable": "సేవ అందుబాటులో లేదు",
};
const hi = {
  "Colour theme": "रंग थीम",
  Administration: "प्रशासन",
  "The theme changes for everyone in the company.":
    "थीम कंपनी में सभी के लिए बदलती है।",
  "In use": "उपयोग में",
  "Selected tab": "चुना हुआ टैब",
  Button: "बटन",
  Link: "लिंक",
  Save: "सहेजें",
  Saving: "सहेजा जा रहा है",
  "Theme saved": "थीम सहेजी गई",
  Reload: "फिर से खोलें",
  Back: "वापस",
  "Try again": "फिर से प्रयास करें",
  "Loading…": "खुल रहा है…",
  "No permission": "अनुमति नहीं है",
  "This record changed. Refresh and try again.":
    "यह रिकॉर्ड बदल गया है। फिर से खोलकर प्रयास करें।",
  "Service unavailable": "सेवा उपलब्ध नहीं है",
};
export const themeText = (language) => (text) =>
  ({ te, hi })[language]?.[text] ?? text;
