// The IRN of a tax invoice (ERP-139). The option is off at first, and no provider is part of
// the ERP: until one is set up (deps.eInvoiceProvider) nothing is sent anywhere, the invoice
// keeps waiting and the page says so. A provider gets the figures of the issued paper and
// answers with the IRN, the acknowledgement and the text of the signed QR code.
import { invoiceCreate, invoiceFlag as flag, noProvider } from "../../../shared/billInvoice.js";
import { check, valid } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import { online, recordScope } from "./service.js";
import { readInvoice } from "./taxInvoices.js";
export const providerReady = (deps) => typeof deps.eInvoiceProvider?.register === "function";
export function askIrn(deps, r) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, "bill_tax_invoices", r.params.id, invoiceCreate, flag);
  check(row.state === "APPROVED" && row.irn_state === "PENDING", 409, "Only an issued invoice that waits for its IRN");
  check(providerReady(deps), 409, noProvider);
  const x = deps.eInvoiceProvider.register(readInvoice(g, row.id));
  check(/^[0-9a-f]{64}$/i.test(x?.irn ?? "") && valid(x.ackNo) && valid(x.ackOn) && valid(x.qr), 502, "The e-invoice provider gave no valid answer");
  return atomic(deps.db, () => {
    g.s.save("bill_tax_invoices", { irn_state: "GENERATED", irn: x.irn, ack_no: x.ackNo, ack_on: x.ackOn, irn_qr: x.qr }, row);
    return readInvoice(g, row.id);
  });
}
export const routes = [["post", "/bill/tax-invoices/:id/irn", invoiceCreate, askIrn]];
