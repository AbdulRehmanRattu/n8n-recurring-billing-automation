// One validation payload per invoice about to be created. The validator sums line amounts, so each line total is sent.
const b = $('Build Invoices (Legacy Parity)').first().json;
return b.ready.map((r) => ({ json: {
  RecordType: 'CUSTOMER_INVOICE', ClientID: b.run.ClientID, CustomerID: r.CustomerID, ContractID: r.ContractID, XeroContactID: r.XeroContactID,
  InvoiceDate: r.Invoice.Date, DueDate: r.Invoice.DueDate,
  Lines: r.Invoice.LineItems.map((l) => ({ unitAmount: String(Math.round(Number(l.Quantity) * Number(l.UnitAmount) * 10000) / 10000) })),
  InvoiceTotal: r.SubTotal, _idx: r.idx,
} }));
