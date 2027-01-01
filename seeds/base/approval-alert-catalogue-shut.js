// The final approvals of Shuttering that post an alert: the event of the final
// act, the chat groups to tell, and the records the alert links to. The alert
// service (ERP-198, ERP-199) reads these rows; until then the row in
// ntf_approval_alerts is written with the event below as its final act.
export const shutAlerts = [
  {
    docType: "SHUT_TRANSFER",
    event: "shut.transfer.approved",
    groups: ["STORES", "PROJECT"],
    priority: "NORMAL",
    linked: ["transfer", "both projects", "material"],
  },
  {
    docType: "SHUT_LOSS",
    event: "shut.loss.approved",
    groups: ["STORES", "PROJECT", "ACCOUNTS"],
    priority: "NORMAL",
    linked: ["movement", "material", "person or subcontractor responsible"],
  },
  {
    docType: "SHUT_HIRE_BILL",
    event: "shut.hire_bill.approved",
    groups: ["STORES", "PROJECT", "ACCOUNTS"],
    priority: "NORMAL",
    linked: ["hire bill", "hirer", "material"],
  },
];
