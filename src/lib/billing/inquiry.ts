/** The optional questions of the sales form, shared by the form, the API and the admin list. */
export const DETAILS = [
  ["phone", "Phone"], ["website", "Business website"], ["country", "Country"], ["ai_usage", "Expected AI use a month"],
  ["customers", "Number of customers"], ["members", "Team members"], ["websites", "Number of websites"], ["orders", "Orders a month"],
  ["comments", "Comments a month"], ["integrations", "Integrations needed"], ["features", "Features needed"], ["storage", "Storage needed"],
  ["server", "Dedicated server needed?"], ["model", "Custom AI model needed?"], ["cycle", "Monthly or yearly billing"], ["budget", "Budget"], ["other", "Anything else"],
] as const;

export const INQUIRY_STATUSES = ["new", "under_review", "contacted", "negotiating", "quotation_sent", "accepted", "active", "rejected", "expired", "cancelled"] as const;
