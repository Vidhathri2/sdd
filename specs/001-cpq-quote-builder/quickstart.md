# Quickstart: Deal Studio CPQ Quote Builder

## Prerequisites
- Clone the repository and install dependencies.
- Configure Salesforce Connected App credentials in environment variables.
- Ensure the demo Salesforce org has accessible Opportunity, Account, and CPQ product records.

## Setup
1. Copy `.env.example` to `.env.local`.
2. Set `SF_USERNAME`, `SF_CONSUMER_KEY`, `SF_CONSUMER_SECRET`, and `SF_INSTANCE_URL` to your Salesforce org and Connected App values. Set `SF_REDIRECT_URI` to the exact callback URL registered in the Connected App. For local development, the configured value is `http://localhost:5000/api/auth/callback`.
3. Configure the Connected App to allow the OAuth web server flow and include the callback URL above.
4. Start the app:
   - `npm install`
   - `npm run dev`

## Validation flow
1. Open the browser at `http://localhost:5000`.
2. Click the Salesforce login action and complete Salesforce authorization.
3. Confirm the callback returns to the Opportunities landing page.
4. Verify live Opportunity rows are displayed with `Opportunity Name`, `Account Name`, `Owner`, `Amount`, and `Close Date`.
5. Select `Create Quote` from a row to navigate to product selection.
6. Filter products by family and search by keyword.
7. Add at least one product to the Added Products panel.
8. Click `Continue to Subscription` to open Subscription Setup.
9. Verify Subscription Setup shows:
    - Account name
    - Quote Number and Quote Name
    - `View in Salesforce` deep link
    - Details and Discounts and Incentives tabs
    - Contract summary panel with Billing Account, Billing Address, and Billing Currency
10. Click `Preview Approval` and confirm the placeholder button action is visible.

## Expected outcomes
- Salesforce login succeeds and the Opportunities list loads.
- Product selection and quote configuration flow works with at least one product added.
- Subscription Setup displays quote metadata and contract summary fields without commitment-period inputs.
- The demo remains server-side-only for Salesforce data access.
