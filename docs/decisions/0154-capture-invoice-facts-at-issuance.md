# ADR-0154: Capture Invoice Facts at Issuance

- Status: Proposed
- Date: 2026-12-03
- Amends: None
- Compatible with: ADR-0099, ADR-0102, ADR-0110, ADR-0122
- Supersedes: None
- Superseded by: None
- Changes: None

## Context

[ADR-0099](./0099-make-sales-customers-party-roles.md) assigns addresses to Party and commercial
pricing to Sales. [ADR-0102](./0102-split-billing-and-settlement.md) assigns payment terms to
Settlement and posted invoices to Billing. Accounting owns the legal entity's base currency under
[ADR-0021](./0021-define-p0-scope-and-identity-model.md). None of these decisions establishes the
currency of an already priced order. Sales price lists carry a currency, but the order fulfillment
contract delivers unit prices without currency provenance. Reading a customer's current price list
or the legal entity's current accounting configuration cannot establish the currency of an old
price. Billing also cannot import Settlement directly because Settlement already depends on Billing.

[Document rendering](../architecture/document-rendering.md#41-document-snapshot) requires the
customer address, currency, and terms to come from the issued snapshot. Today the invoice evaluation
snapshot omits these facts. This proposal concerns new Order-to-Cash customer invoices.

## Recommended decision

1. **Sales records the currency of the agreed price.** Preserve the currency alongside the price
   as it becomes part of the quotation or order. A price-list price takes the list's currency at
   pricing time. A price entered without a list needs a declared currency at the same boundary.
   Conversion to an order and partial invoicing preserve that currency. For the first supported
   invoice profile, Accounting verifies at posting that the explicitly denominated price uses its
   legal entity's base currency. Mixed currencies and currency conversion need a separate decision.
2. **Party supplies the billing address.** Resolve the selected customer's primary address with
   purpose `billing` in the authorized issuance path. Copy its fields and source identity into the
   snapshot. Missing billing addresses need correction before issuance through this profile. A
   shipping address is a different fact. Party's address store already enforces at most one
   primary address per purpose. Extend the document-party operation with a narrow address
   projection and verify its ordering with primary-address replacement. The general contact book
   also reads contacts and bank accounts, which invoice capture does not need.
3. **Settlement supplies the receivable terms.** Resolve the party's terms for the receivable side
   and record the applied term identity, display name where present, net days, and due date. Where
   no assignment exists, explicitly record the existing Settlement policy of immediate due date.
   Use a narrow typed read port supplied by runtime composition, backed by a public Settlement
   operation. The adapter reads through the same transaction as issuance. Billing imports neither
   Settlement's module nor its tables. Align aging for new invoices with their frozen due date.
4. **Billing freezes the owner facts once.** Write the versioned snapshot with the posted invoice,
   journal, and existing committed event. A failed write rolls back all of them. A replay returns
   the same snapshot even after owner facts change. Rendering remains outside the posting
   transaction behind the existing job and activation gates. Existing invoices retain their
   historical records and print path unless trustworthy contemporaneous evidence is available
   under a separate migration decision.

If accepted, update Billing rules, Settlement's aging rules, and the document-rendering owner
document alongside the corresponding implementation. The existing evaluation contracts stay
authoritative until that change.

## Alternatives

- **Make base currency the pricing default for new orders.** This can be a smaller first profile
  if Sales explicitly adopts it at pricing time and persists the denomination. It still requires
  explicit treatment of existing prices and a check when the invoice posts.
- **Require the customer invoice to carry Settlement terms captured at order confirmation.** This
  preserves terms agreed at confirmation and removes the lookup during issuance. It changes the
  effective date of the terms and requires Sales to carry a Settlement-owned value through all
  order entry paths. Choose it if the business promises terms at confirmation.
- **Resolve the PDF from live owner data.** Rejected because a later edit could change an already
  issued document.

## Validation to require on acceptance

Exercise quotation-to-order and direct-order currency, partial invoices, rejection of currency that
the posting path cannot represent, absent owner facts, and access from another tenant. Use real
PostgreSQL tests to verify rollback and replay and to prove later updates to the price list, Party
address, and Settlement assignment leave issued PDF inputs and the frozen due date intact. Verify
that aging uses the frozen due date where present and retains its documented legacy behavior where
absent.
