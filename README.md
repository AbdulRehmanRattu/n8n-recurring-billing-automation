# n8n Recurring Billing Automation

Fortnightly invoicing in Xero, plus excess weight charges taken from a supplier's daily report. Built with n8n, JavaScript, Supabase, Xero and Mailgun.

These are sanitized exports of a live billing automation built for a waste management business in Australia. Company, supplier and customer names, credentials and instance identifiers have been removed or replaced with placeholders.

## What it does

- Creates draft invoices in Xero on the 12th and 26th of every month, with no manual step.
- Reads the waste supplier's daily report and adds overweight charges to those drafts.
- Checks what the supplier serviced and charged against the contract.
- Leaves approval to a person: nothing is approved or sent to a customer automatically.

## Workflows

| File | Workflow | Starts when | Result |
|---|---|---|---|
| [01-fortnightly-schedule.json](workflows/01-fortnightly-schedule.json) | P3-Trigger - Fortnightly Schedule | 9am Sydney time on the 12th and 26th | Calls the invoice workflow |
| [02-invoice-generation.json](workflows/02-invoice-generation.json) | P3-Core - Revenue Automation | Called by the schedule | Validated draft invoices in Xero |
| [03-usage-reconciliation.json](workflows/03-usage-reconciliation.json) | P3-Reconcile - Overweight & Service Credits | Report upload, or a call from another workflow | Overweight lines on the drafts and a supplier check |

```mermaid
flowchart LR
    S[Schedule<br/>12th and 26th] --> C[Invoice generation]
    R[Supplier daily report] --> U[Usage reconciliation]
    C -- draft invoices --> X[Xero]
    U -- overweight lines --> X
```

Both workflows read master data and the invoice ledger from Supabase, record exceptions in a shared log and e-mail a summary of what they did. Invoice generation also sends every invoice through a validation sub-workflow first.

## 1. Fortnightly schedule

![Fortnightly schedule workflow](docs/images/01-fortnightly-schedule.png)

## 2. Invoice generation

![Invoice generation workflow](docs/images/02-invoice-generation.png)

1. Work out the billing window: the 1st to the 15th, or the 16th to the end of the month.
2. Load active customers, services, contracts and the invoice ledger from Supabase.
3. Read contacts and recent invoices from Xero, page by page.
4. Build the invoices: collection dates from each service's frequency, bin rent, fuel levy and GST exclusive lines. Match each customer to a Xero contact, leave out anything already billed and hold anything doubtful.
5. Send every invoice through a validation step. A critical result holds that invoice.
6. Create the rest as drafts in batches of 25 and record them in the ledger.
7. Log exceptions and an audit entry, then e-mail a run summary.

## 3. Usage reconciliation

![Usage reconciliation workflow](docs/images/03-usage-reconciliation.png)

1. Take the supplier report (CSV or zip) from a password protected upload form or from another workflow.
2. Load customers, services, the invoice ledger and recent Xero invoices.
3. Match each collection to a customer and service by supplier number, waste type, bin size and site name.
4. Calculate overweight as collected weight minus the contracted allowance per bin. Calculate service credits where fewer bins were collected than billed.
5. In apply mode, add the overweight lines to this run's drafts, adjust the fuel levy and compare what Xero saved with what was sent. Service credits are listed for a person to decide.
6. Compare the supplier's charges with the contract: rate per bin, extra bins serviced and bin count differences.
7. E-mail a summary. Real runs also write exceptions and an audit entry.

## Safeguards

| Risk | How it is handled |
|---|---|
| Billing the same work twice | Invoice ledger plus a line level check on item code and service date, including lines typed by hand |
| Writing to the wrong customer | Unclear customer or service matches are listed for a person, never guessed |
| Overwriting someone's edits | A draft saved by a person after it was created is left untouched |
| Working from partial data | A truncated invoice list from Xero stops the run |
| Losing a charge silently | Control total: each overweight event ends as written, already invoiced, waiting, or listed with a reason |
| Duplicates after a timeout | Write requests to Xero are not retried automatically, and a repeat run skips what already exists |
| Testing against live books | Dry run and preview modes change nothing |

## Sample output

The summary e-mail of a reconciliation run, produced by the code in this repository from made-up data.

<img src="docs/images/04-summary-email.png" alt="Sample reconciliation summary e-mail" width="620">

## Repository layout

```
workflows/     n8n workflow exports, ready to import
code/          the JavaScript of every Code node, extracted for easier reading
docs/images/   canvas screenshots and the sample output
```

## Setup

1. Import the three files from `workflows/` into n8n.
2. Create the credentials: Supabase, Xero OAuth2 and HTTP Basic Auth for the upload form.
3. Replace `YOUR_XERO_TENANT_ID` and the `YOUR_..._WORKFLOW_ID` placeholders.
4. Set your client ID in place of `DEMO_CLIENT` (nodes `Normalize Run Params` and `Prepare Input`).
5. Add three helper workflows, which are not part of this repository:

| Helper | Receives | Returns |
|---|---|---|
| Validation | One invoice: customer, contract, dates, line totals and total | `severity` and `issues` (`CRITICAL` holds the invoice) |
| Exception and audit log | Client, workflow, run ID, severity, source, message and payload | Nothing |
| Credential lookup | `ClientID`, `Provider`, `CredentialKey` | `value` (Mailgun key, sending domain, owner e-mail) |

6. Create the Supabase tables:

| Table | Main columns |
|---|---|
| `CUSTOMER_MASTER` | `ClientID`, `CustomerID`, `SiteName`, `State`, `XeroContactID`, `Status` |
| `SERVICE_MASTER` | `ClientID`, `CustomerID`, `ServiceID`, `SupplierCustomerNumber`, `ServiceType`, `Frequency`, `ServiceDay`, `BinQuantity`, `SalePerBin`, `CostPerBin`, `Status`, `Attributes` (JSON: `WasteType`, `BinSize`, `ItemCode`, `FuelLevy`, `WeightAllowance`, `OverweightRate`) |
| `CONTRACT_MASTER` | `ClientID`, `CustomerID`, `ContractID`, `Status` |
| `CUSTOMER_INVOICES` | `ClientID`, `CustomerID`, `XeroInvoiceID`, `XeroInvoiceNumber`, `InvoicePhase`, `Amount`, `LineAmountType`, `TaxType`, `InvoiceDate`, `DueDate`, `Status`, `SourceEventID`, `CreatedDate` |

## Author

Abdul Rehman, Automation Engineer
