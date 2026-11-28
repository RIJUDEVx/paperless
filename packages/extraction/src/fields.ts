// The fields each document type expects (`fixtures/expected-fields.json`), each with a
// field description precise enough to pass over the decoys the sample documents carry.
// A test keeps this list in step with the fixture file.

export const DOCUMENT_TYPES = ["invoice", "lease", "market_report"] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export type FieldType = "string" | "date" | "money" | "number" | "percent";

export type FieldSpec = {
	field: string;
	type: FieldType;
	description: string;
};

export const FIELDS: Record<DocumentType, readonly FieldSpec[]> = {
	invoice: [
		{
			field: "invoice_number",
			type: "string",
			description: "The invoice's own identifier, from its labelled line (e.g. `Invoice Number: ...`).",
		},
		{
			field: "issue_date",
			type: "date",
			description:
				"The date the invoice was issued, from the line labelled `Issue Date`. Ignore dates mentioned in narrative sentences, such as a note that this version supersedes an earlier one.",
		},
		{
			field: "due_date",
			type: "date",
			description: "The payment due date, from the line labelled `Due Date`. Never compute it from payment terms.",
		},
		{
			field: "vendor_name",
			type: "string",
			description:
				"The legal name of the company that issued the invoice (the seller), as printed, usually at the top. Not the bill-to customer.",
		},
		{
			field: "total_amount",
			type: "money",
			description:
				"The final amount due including tax, from the line labelled `Total Due` or `Total`. Not the subtotal, tax, or a line item. Never add numbers up.",
		},
	],
	lease: [
		{
			field: "tenant_name",
			type: "string",
			description: "The tenant's name as written in the parties clause. Not the landlord.",
		},
		{
			field: "monthly_rent",
			type: "money",
			description: "The recurring monthly rent amount. Not a late charge, fee, or deposit.",
		},
		{
			field: "security_deposit",
			type: "money",
			description: "The security deposit amount. Not the rent or a late charge.",
		},
		{
			field: "lease_start",
			type: "date",
			description: "The date the lease term commences (begins). Not the end date or signing date.",
		},
		{
			field: "term_months",
			type: "number",
			description: "The length of the initial lease term in months, as a number (e.g. 24).",
		},
	],
	market_report: [
		{
			field: "report_quarter",
			type: "string",
			description: "The reporting period the report covers, exactly as written (e.g. `Q3 2025`).",
		},
		{
			field: "market_area",
			type: "string",
			description: "The market or submarket the report covers, as named on its labelled line.",
		},
		{
			field: "vacancy_rate",
			type: "percent",
			description:
				"The current period's overall vacancy rate, as the number before % (e.g. 4.2). Not the prior period's rate, not a forecast.",
		},
		{
			field: "average_rent_1br",
			type: "money",
			description:
				"The current average asking rent for a one-bedroom unit, per month. Not two-bedroom or other unit sizes.",
		},
		{
			field: "year_over_year_rent_growth",
			type: "percent",
			description:
				"The actual year-over-year rent increase for the current period, as the number before % (e.g. 3.8). Not a forecast or expected future growth.",
		},
		{
			field: "median_household_income",
			type: "money",
			description:
				"The median household income for the market area. Only if the document states it; otherwise this is a gap.",
		},
	],
};
