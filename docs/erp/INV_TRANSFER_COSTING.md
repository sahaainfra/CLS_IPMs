# How a site-to-site transfer is costed

The transfer page shows these rules worked out for its own figures, under "How this is costed".

1. **Rate.** The receiving site takes the sending store's weighted average at the moment of dispatch, plus the transfer costs, spread over the dispatched quantity. There is no mark-up between own sites. The last purchase rate and the budget rate are never used.
2. **Transfer costs.** Freight, loading, unloading, crane or hydra, and toll. Each has its source: an approved service or hire order of the project that bears the costs, or a site expense voucher. They come with the receipt or up to 30 days after it. The project setting `inv.transfer.costs_borne_by` is `RECEIVING` (default) or `SENDING`. GST on these costs is not cost where input credit is available. A cost taken from an order lowers the open commitment of that order.
3. **Good.** Enters the receiving store at the landed rate and moves its average.
4. **Damaged.** Goes to the Damaged bin of the receiving store at the landed rate and cannot be issued. It is then returned, claimed from the transporter, or written off to the project that bears the transfer costs.
5. **Short.** Stays "Lost in transit" at the landed rate until the sending side settles it: a claim by its Project Manager, or an adjustment `ADJ-` charged to the sending project.
6. **Costs after a part was issued.** The stock still in the store takes its share. The share of what was issued goes to the budget lines it was issued to.
7. **Ledger.** Nothing moves at dispatch. On receipt the dispatched value leaves the sending project ("Transfer out"), and the landed value of what arrived is booked on the receiving line ("Transfer in" and "Transfer costs"). The gate `ALLOC` of the receiving line is asked at the request and again when the receiving Project Manager approves.
8. **GST.** A transfer between two GST registrations of the company is a supply. The dispatch queues a stock transfer invoice draft for Finance at the sender's cost, with IGST between two states. From ₹50,000.00 (project setting `inv.transfer.eway_from_paise`) the e-way bill number is needed. IGST is not part of the stock cost. With one registration a delivery challan is enough. **Confirm with the tax adviser before go-live.**

## Worked example, STO-0001

| Step | Figure |
|---|---|
| Dispatched | 40.000 t × ₹6,050.00 = ₹2,42,000.00 |
| Freight, loading, unloading | ₹16,000.00 + ₹1,200.00 + ₹1,200.00 = ₹18,400.00 |
| Landed | ₹2,60,400.00 ÷ 40.000 t = ₹6,510.00 a tonne |
| Good | 39.600 t = ₹2,57,796.00 |
| Damaged | 0.400 t = ₹2,604.00 |
| Lakeview main store after it | 133.600 t, ₹8,44,356.00, average ₹6,320.03 |
| Ledger, NH-44 | −₹2,42,000.00 |
| Ledger, Lakeview | +₹2,42,000.00 and +₹18,400.00 |
| Invoice draft | ₹2,42,000.00 + IGST 18% ₹43,560.00 |

The rounding of a split is by running totals, so the parts always add up to the whole.
