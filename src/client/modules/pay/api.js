import { api } from "../../platform/api/client.js";
export const loadReports = (signal) => api("pay/reports", { signal });
export const overview = (query, signal) => api("pay/home", { query, signal });
export const readReport = (key, query, signal) =>
  api("pay/reports/" + key, { query, signal });
export const runHistory = (docType, docId) =>
  api("workflow/protocol/signoff", { query: { docType, docId } });
export const readPart = (path, query, signal) =>
  api("pay/" + path, { query, signal });
export const submitComponent = (body, key) =>
  api("pay/components", { method: "POST", body, key });
