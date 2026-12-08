const p = $('Parse Xero Results').first().json; const run = $('Normalize Run Params').first().json;
return p.created.map((c) => ({ json: {
  ClientID: run.ClientID, CustomerID: c.CustomerID, XeroInvoiceID: c.XeroInvoiceID, XeroInvoiceNumber: c.XeroInvoiceNumber, Amount: c.SubTotal,
  InvoiceDate: c.InvoiceDate, DueDate: c.DueDate, Status: c.Status, SourceEventID: `P3-${run.RunType}-${run.rangeStart}`,
} }));
