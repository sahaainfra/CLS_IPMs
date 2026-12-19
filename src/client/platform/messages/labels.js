const te = {
  "Project team": "ప్రాజెక్ట్ బృందం",
  people: "మంది",
  Back: "వెనక్కి",
  "Take photo": "ఫోటో తీయండి",
  "Scan code": "కోడ్ స్కాన్ చేయండి",
  Message: "సందేశం",
  "Voice message": "వాయిస్ సందేశం",
  "Send recording": "రికార్డింగ్ పంపండి",
  Send: "పంపండి",
  "Waiting to send": "పంపడానికి వేచి ఉంది",
  "No access": "అనుమతి లేదు",
  "Added to": "జోడించిన రికార్డు",
  "GPS unavailable": "జీపీఎస్ అందుబాటులో లేదు",
  "Site photo": "సైట్ ఫోటో",
  "Share in Chat": "చాట్‌లో పంచుకోండి",
  Shared: "పంచుకున్నారు",
  "Try again": "మళ్లీ ప్రయత్నించండి",
  "Unable to send": "పంపడం సాధ్యం కాలేదు",
  "Chat unavailable": "చాట్ అందుబాటులో లేదు",
  "Local only": "ఈ పరికరంలో మాత్రమే",
  "Scan QR or barcode": "క్యూఆర్ లేదా బార్‌కోడ్ స్కాన్ చేయండి",
  "Use code": "కోడ్ వాడండి",
  "Record code": "రికార్డు కోడ్",
  "Record unavailable. Check the code and your access.":
    "కోడ్ మరియు మీ అనుమతిని తనిఖీ చేయండి.",
  "Scan unavailable. Enter the code below or allow camera access in browser settings.":
    "కోడ్ నమోదు చేయండి లేదా కెమెరాకు అనుమతి ఇవ్వండి.",
  "Allow microphone access in browser settings.": "మైక్రోఫోన్‌కు అనుమతి ఇవ్వండి.",
};
export const chatText = (language) => (key) =>
  language === "te" ? te[key] || key : key;
