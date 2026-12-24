// Holidays of 2027, copied from the lists named below. The state lists are court
// calendars, not the notification of the state government, so nobody has
// verified a row yet. The rows never give a day off by themselves.
const lists = {
  MP: `
2027-01-01 | New Year’s Day | న్యూ ఇయర్ | GENERAL
2027-01-15 | Makar Sankranti | మకర సంక్రాంతి | GENERAL
2027-01-26 | Republic Day | గణతంత్ర దినోత్సవం | NATIONAL
2027-02-11 | Basant Panchami | వసంత పంచమి | GENERAL
2027-03-06 | Maha Shivaratri | మహా శివరాత్రి | GENERAL
2027-03-10 | Ramzan (Id-ul-Fitr) | రంజాన్ | GENERAL · moon
2027-03-22 | Holika Dahan | హోలికా దహన్ | GENERAL
2027-03-23 | Holi (Dhuredi) | హోళీ (ధురేడి) | GENERAL
2027-03-26 | Good Friday | గుడ్ ఫ్రైడే | GENERAL
2027-04-07 | Gudi Padwa | గుడి పడ్వా | GENERAL
2027-04-14 | Dr. Ambedkar Jayanti, Baisakhi | అంబేడ్కర్ జయంతి, బైసాఖీ | GENERAL
2027-04-15 | Sri Rama Navami | శ్రీరామ నవమి | GENERAL
2027-04-19 | Mahavir Jayanti | మహావీర్ జయంతి | GENERAL
2027-05-17 | Bakrid | బక్రీద్ | GENERAL · moon
2027-05-20 | Buddha Purnima | బుద్ధ పౌర్ణమి | GENERAL
2027-06-16 | Muharram | మొహర్రం | GENERAL · moon
2027-08-15 | Independence Day, Milad-un-Nabi | స్వాతంత్ర్య దినోత్సవం, మిలాద్ ఉన్ నబీ | NATIONAL · moon
2027-08-17 | Raksha Bandhan | రాఖీ పౌర్ణమి | GENERAL
2027-08-25 | Janmashtami | కృష్ణాష్టమి | GENERAL
2027-09-04 | Ganesh Chaturthi | వినాయక చవితి | GENERAL
2027-09-29 | Sarv Pitru Moksha Amavasya | సర్వ పితృ మోక్ష అమావాస్య | GENERAL
2027-10-02 | Gandhi Jayanti | గాంధీ జయంతి | NATIONAL
2027-10-07 | Maha Ashtami | మహాష్టమి | GENERAL
2027-10-08 | Maharnavami | మహర్నవమి | GENERAL
2027-10-09 | Vijaya Dashami (Dussehra) | విజయ దశమి (దసరా) | GENERAL
2027-10-27 | Dhanteras | ధనత్రయోదశి | GENERAL
2027-10-28 | Chhoti Diwali | చోటీ దీవాలీ | GENERAL
2027-10-29 | Deepavali | దీపావళి | GENERAL
2027-10-30 | Govardhan Puja | గోవర్ధన పూజ | GENERAL
2027-11-14 | Guru Nanak Jayanti | గురునానక్ జయంతి | GENERAL
2027-12-25 | Christmas | క్రిస్మస్ | GENERAL`,
  AP: `
2027-01-01 | New Year’s Day | న్యూ ఇయర్ | GENERAL
2027-01-14 | Bhogi | భోగి | GENERAL
2027-01-15 | Sankranti | సంక్రాంతి | GENERAL
2027-01-16 | Kanuma | కనుమ | GENERAL
2027-01-26 | Republic Day | గణతంత్ర దినోత్సవం | NATIONAL
2027-03-06 | Maha Shivaratri | మహా శివరాత్రి | GENERAL
2027-03-10 | Ramzan (Id-ul-Fitr) | రంజాన్ | GENERAL · moon
2027-03-22 | Holi | హోళీ | GENERAL
2027-03-26 | Good Friday | గుడ్ ఫ్రైడే | GENERAL
2027-04-05 | Babu Jagjivan Ram Jayanti | బాబు జగ్జీవన్ రామ్ జయంతి | GENERAL
2027-04-07 | Ugadi | ఉగాది | GENERAL
2027-04-14 | Dr. Ambedkar Jayanti | అంబేడ్కర్ జయంతి | GENERAL
2027-04-15 | Sri Rama Navami | శ్రీరామ నవమి | GENERAL
2027-05-17 | Bakrid | బక్రీద్ | GENERAL · moon
2027-06-16 | Muharram | మొహర్రం | GENERAL · moon
2027-08-13 | Varalakshmi Vratam | వరలక్ష్మీ వ్రతం | GENERAL
2027-08-15 | Independence Day, Milad-un-Nabi | స్వాతంత్ర్య దినోత్సవం, మిలాద్ ఉన్ నబీ | NATIONAL · moon
2027-08-25 | Sri Krishna Ashtami | శ్రీ కృష్ణాష్టమి | GENERAL
2027-09-04 | Vinayaka Chavithi | వినాయక చవితి | GENERAL
2027-10-02 | Gandhi Jayanti | గాంధీ జయంతి | NATIONAL
2027-10-07 | Durgashtami | దుర్గాష్టమి | GENERAL
2027-10-08 | Maharnavami | మహర్నవమి | GENERAL
2027-10-09 | Vijaya Dashami (Dussehra) | విజయ దశమి (దసరా) | GENERAL
2027-10-28 | Naraka Chaturdashi | నరక చతుర్దశి | GENERAL
2027-10-29 | Deepavali | దీపావళి | GENERAL
2027-12-25 | Christmas | క్రిస్మస్ | GENERAL
2027-01-06 | Shab-e-Meraj | షబ్ ఎ మేరాజ్ | OPTIONAL
2027-01-24 | Shab-e-Barat | షబ్ ఎ బరాత్ | OPTIONAL
2027-02-11 | Sri Panchami | శ్రీ పంచమి | OPTIONAL
2027-03-05 | Jumuatul Wida | జుమ్అతుల్ విదా | OPTIONAL
2027-03-07 | Shab-e-Qadr | షబ్ ఎ ఖదర్ | OPTIONAL
2027-04-19 | Mahavir Jayanti | మహావీర్ జయంతి | OPTIONAL
2027-05-09 | Basava Jayanti | బసవ జయంతి | OPTIONAL
2027-05-20 | Buddha Purnima | బుద్ధ పౌర్ణమి | OPTIONAL
2027-05-25 | Eid-e-Ghadeer | ఈద్ ఎ ఘదీర్ | OPTIONAL · source prints 2026
2027-06-14 | 9th Muharram | 9వ మొహర్రం | OPTIONAL
2027-07-05 | Ratha Yatra | రథ యాత్ర | OPTIONAL
2027-07-18 | Guru Purnima | గురు పౌర్ణమి | OPTIONAL
2027-07-24 | Arbaeen | అర్బయీన్ | OPTIONAL · source prints 2026
2027-09-30 | Mahalaya Amavasya | మహాలయ అమావాస్య | OPTIONAL
2027-11-14 | Karthika Purnima, Guru Nanak Jayanti | కార్తీక పౌర్ణమి, గురునానక్ జయంతి | OPTIONAL
2027-12-12 | Birthday of Hazrat Ali | హజ్రత్ అలీ జయంతి | OPTIONAL
2027-12-24 | Christmas Eve | క్రిస్మస్ ఈవ్ | OPTIONAL
2027-12-26 | Boxing Day | బాక్సింగ్ డే | OPTIONAL`,
  TS: `
2027-01-01 | New Year’s Day | న్యూ ఇయర్ | GENERAL
2027-01-14 | Bhogi | భోగి | GENERAL
2027-01-15 | Sankranti | సంక్రాంతి | GENERAL
2027-01-16 | Kanuma | కనుమ | GENERAL
2027-01-26 | Republic Day | గణతంత్ర దినోత్సవం | NATIONAL
2027-03-06 | Maha Shivaratri | మహా శివరాత్రి | GENERAL
2027-03-10 | Ramzan (Id-ul-Fitr) | రంజాన్ | GENERAL · moon
2027-03-22 | Holi | హోళీ | GENERAL
2027-03-26 | Good Friday | గుడ్ ఫ్రైడే | GENERAL
2027-04-05 | Babu Jagjivan Ram Jayanti | బాబు జగ్జీవన్ రామ్ జయంతి | GENERAL
2027-04-07 | Ugadi | ఉగాది | GENERAL
2027-04-14 | Dr. Ambedkar Jayanti | అంబేడ్కర్ జయంతి | GENERAL
2027-04-15 | Sri Rama Navami | శ్రీరామ నవమి | GENERAL
2027-05-17 | Bakrid | బక్రీద్ | GENERAL · moon
2027-06-16 | Muharram | మొహర్రం | GENERAL · moon
2027-08-02 | Bonalu | బోనాలు | GENERAL
2027-08-13 | Varalakshmi Vratam | వరలక్ష్మీ వ్రతం | GENERAL
2027-08-15 | Independence Day, Milad-un-Nabi | స్వాతంత్ర్య దినోత్సవం, మిలాద్ ఉన్ నబీ | NATIONAL · moon
2027-08-17 | Raksha Bandhan | రాఖీ పౌర్ణమి | GENERAL
2027-08-25 | Sri Krishna Ashtami | శ్రీ కృష్ణాష్టమి | GENERAL
2027-09-04 | Vinayaka Chavithi | వినాయక చవితి | GENERAL
2027-09-30 | Bathukamma starting day | బతుకమ్మ మొదటి రోజు | GENERAL
2027-10-02 | Gandhi Jayanti | గాంధీ జయంతి | NATIONAL
2027-10-07 | Durgashtami | దుర్గాష్టమి | GENERAL
2027-10-08 | Maharnavami | మహర్నవమి | GENERAL
2027-10-09 | Vijaya Dashami (Dussehra) | విజయ దశమి (దసరా) | GENERAL
2027-10-28 | Naraka Chaturdashi | నరక చతుర్దశి | GENERAL
2027-10-29 | Deepavali | దీపావళి | GENERAL
2027-11-14 | Karthika Purnima, Guru Nanak Jayanti | కార్తీక పౌర్ణమి, గురునానక్ జయంతి | GENERAL
2027-12-25 | Christmas | క్రిస్మస్ | GENERAL
2027-01-06 | Shab-e-Meraj | షబ్ ఎ మేరాజ్ | OPTIONAL
2027-01-24 | Shab-e-Barat | షబ్ ఎ బరాత్ | OPTIONAL
2027-02-11 | Sri Panchami | శ్రీ పంచమి | OPTIONAL
2027-02-28 | Shahadat of Hazrat Ali | హజ్రత్ అలీ షహాదత్ | OPTIONAL
2027-03-05 | Jumuatul Wida | జుమ్అతుల్ విదా | OPTIONAL
2027-03-07 | Shab-e-Qadr | షబ్ ఎ ఖదర్ | OPTIONAL
2027-04-19 | Mahavir Jayanti | మహావీర్ జయంతి | OPTIONAL
2027-05-09 | Basava Jayanti | బసవ జయంతి | OPTIONAL
2027-05-20 | Buddha Purnima | బుద్ధ పౌర్ణమి | OPTIONAL
2027-05-25 | Eid-e-Ghadeer | ఈద్ ఎ ఘదీర్ | OPTIONAL
2027-06-15 | 9th Muharram | 9వ మొహర్రం | OPTIONAL
2027-07-05 | Ratha Yatra | రథ యాత్ర | OPTIONAL
2027-07-25 | Arbaeen | అర్బయీన్ | OPTIONAL
2027-09-13 | Yaz Dahum Shareef | యాజ్ దహుమ్ షరీఫ్ | OPTIONAL
2027-10-15 | Syed Mohammed Mahdi birthday | సయ్యద్ మహ్మద్ మహదీ జయంతి | OPTIONAL
2027-12-12 | Birthday of Hazrat Ali | హజ్రత్ అలీ జయంతి | OPTIONAL
2027-12-24 | Christmas Eve | క్రిస్మస్ ఈవ్ | OPTIONAL`,
  "": `
2027-01-26 | Republic Day | గణతంత్ర దినోత్సవం | CENTRAL
2027-03-10 | Ramzan (Id-ul-Fitr) | రంజాన్ | CENTRAL
2027-03-23 | Holi | హోళీ | CENTRAL
2027-03-26 | Good Friday | గుడ్ ఫ్రైడే | CENTRAL
2027-04-15 | Sri Rama Navami | శ్రీరామ నవమి | CENTRAL
2027-04-19 | Mahavir Jayanti | మహావీర్ జయంతి | CENTRAL
2027-05-17 | Bakrid | బక్రీద్ | CENTRAL
2027-05-20 | Buddha Purnima | బుద్ధ పౌర్ణమి | CENTRAL
2027-06-16 | Muharram | మొహర్రం | CENTRAL
2027-08-15 | Independence Day | స్వాతంత్ర్య దినోత్సవం | CENTRAL
2027-08-15 | Milad-un-Nabi | మిలాద్ ఉన్ నబీ | CENTRAL
2027-08-25 | Janmashtami | జన్మాష్టమి | CENTRAL
2027-10-02 | Gandhi Jayanti | గాంధీ జయంతి | CENTRAL
2027-10-09 | Dussehra | దసరా | CENTRAL
2027-10-29 | Deepavali | దీపావళి | CENTRAL
2027-11-14 | Guru Nanak’s Birthday | గురునానక్ జయంతి | CENTRAL
2027-12-25 | Christmas | క్రిస్మస్ | CENTRAL`,
};
const sources = {
  MP: "High Court of Madhya Pradesh, Tentative List of Holidays of the District Judiciary for 2027",
  AP: "High Court of Andhra Pradesh, calendar 2027 for the district judiciary",
  TS: "High Court for the State of Telangana, Notification 3f/2026, district judiciary calendar 2027",
  "": "Department of Personnel and Training, office memorandum F. No. 12/2/2023-JCA of July 2026",
};
// Each line holds the date, the English and Telugu names, and the kind with
// its marks ("moon" for a date that depends on the moon).
export const holidays2027 = Object.entries(lists).flatMap(([state, text]) =>
  text
    .trim()
    .split("\n")
    .map((line) => {
      const [date, en, te, kind] = line.trim().split(" | ");
      const [code, ...marks] = kind.split(" · ");
      return {
        state,
        date,
        en,
        te,
        kind: code,
        moon: marks.includes("moon"),
        note: marks.filter((m) => m !== "moon").join(", ") || null,
        source: sources[state],
      };
    }),
);
