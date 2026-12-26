# How to word the ERP in Telugu and Hindi

Made on 23 Dec 2026 from published site and news wording, words already in the app and the owner's own words. **Not checked by a native speaker.** `terms.json` holds the words; this page says how to word what the list does not have.

## Six rules

1. **Start from the meaning.** Ask what the person at the site must do or know, and say that. "Waiting on others" is వేరేవారి దగ్గర ఉంది, not ఇతరుల కోసం ఎదురుచూపు.
2. **Use the word people say,** also when it came from English: స్లాబ్, సెంట్రింగ్, బిల్లు, మెటీరియల్, స్టాఫ్; स्लैब, शटरिंग, बिल, मटेरियल. Where a home word is what everybody says, keep it: ఇసుక, కంకర, కూలి, హాజరు; रेत, गिट्टी, सरिया, हाज़िरी.
3. **One meaning, one word** on every page, in every message, print and alert.
4. **Polite, always:** చేయండి, పంపండి; करें, भेजें. Not చేయి, చెయ్యి; not करो.
5. **Short.** One idea in a sentence, two sentences in a message: what happened, what to do. "సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి."
6. **No blame, no office language.** Not "చెల్లని ఇన్‌పుట్" but "అంకె వేయండి".

## Which Telugu, which Hindi

- **Telugu:** the wording used at sites in Andhra Pradesh and Telangana. Known differences: a mason's gang leader is మేస్త్రీ in both; shuttering is mostly సెంట్రింగ్; gravel is మొరం or గ్రావెల్. Where the two differ the word is marked `choice`.
- **Hindi:** simple spoken site Hindi of the north and centre. ढलाई, सरिया, शटरिंग, तराई, गिट्टी. A few words change by region (गिट्टी or रोड़ी for aggregate, पोकलेन for an excavator).

## Spelling, so that search finds one word

| Telugu | Not |
|---|---|
| ప్రాజెక్ట్ (many: ప్రాజెక్టులు), రికార్డ్ (రికార్డులు), రిపోర్ట్ (రిపోర్టులు) | ప్రాజెక్టు, రికార్డు, రిపోర్టు |
| మళ్లీ, నుంచి, మీటర్, బ్యాంక్, కాంక్రీట్ | మళ్ళీ, నుండి, మీటరు, బ్యాంకు, కాంక్రీటు |
| a comma: ఫైళ్లు, ఫోటోలు | మరియు |

Hindi: ड़, ढ़, ज़, फ़ with the dot (सड़क, मंज़ूर, फ़ाइल); क, ख, ग without it (खर्च, गलत, कीमत). ए at the end of an order: चलाएं, not चलायें.

## Numbers, money, dates, units

- Digits 0 to 9 in all three languages. ₹12,34,567.00 with Indian grouping.
- Short money: ₹12.35 లక్షలు, ₹4.5 కోట్లు; ₹12.35 लाख, ₹4.5 करोड़. The browser's own short form for Telugu gives millions; do not use it.
- Dates: 18 Dec 2026, 18 డిసెంబర్ 2026, 18 दिसंबर 2026. Times: 5:30 PM in all three.
- Units as they are: m³, m², mm, kg, MT. In a sentence with a price: "ఒక m³ కి ₹4,200", "प्रति m³ ₹4,200".

## Numbers and names inside a sentence

- Put the number at the end where you can: "అప్‌లోడ్ కావాల్సిన ఫోటోలు: 3", "अपलोड होने बाकी फ़ोटो: 3". Then one and many read the same.
- Leave a space after a name or a code: "Ramesh P దగ్గర ఉంది", "PO-0412 జత కాలేదు". Never join a Telugu ending to it.
- Hindi changes with man or woman. Turn the sentence: "मंज़ूर किया: Ramesh P". In Telugu use the plural of respect: "Ramesh P అప్రూవ్ చేశారు".

## Short forms (buttons, tabs, narrow phones)

- The full wording stands on the page and in the reader's label; the short one only where the full one does not fit.
- Short: the noun or the bare word: సేవ్, పంపు, అప్రూవ్; सेव, भेजें, मंज़ूर.
- GRN, PO, RA, BOQ may stand alone when the page's title says them once in full.

## Never translated

Names of people, firms, places and projects; document and item codes; GST, TDS, PF, ESI, PAN, GSTIN, HSN; BOQ, PRW, RA, GRN, PO, WO, MB, RFI, NCR, DPR, WBS, MIS, KPI, RMC, RCC, GSB, BIM, QR, PDF, Excel, AI; units; grades (M20, Fe500D); what a person typed; clauses, contracts, tax forms and the client's own formats; the product name CLS Infra ERP.

## A new word

1. Look in `terms.json` by the English and by the meaning.
2. Not there: what do people at the site say on the phone about it? Look at two published pages of site or trade writing in that language. A government or dictionary word that nobody says is not the answer.
3. Add it with its meaning, both languages, a short form if longer than about 14 letters, `review: "not_reviewed"`.
4. Not sure: write the best one and set `ask`. A person decides, not the program.
