UPDATE ui_navigation_entries SET permission='bill.home.view' WHERE id='/bill/tax-invoices';
DELETE FROM wf_definitions WHERE id='BILL_TAX_INVOICE:1';
DROP TABLE IF EXISTS bill_tax_invoices;
DROP TABLE IF EXISTS bill_invoice_counters;
