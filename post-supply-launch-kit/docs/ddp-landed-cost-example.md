# DDP calculator: worked example

This is a synthetic QA case, not a quote, tariff schedule, or tax recommendation. Run it in a preview or a fresh browser profile so saved inputs do not affect the results.

1. In a fresh browser profile, select **Puerto Rico** and the PVC sheet product. Selecting Puerto Rico sets duty and tax to the FOB basis automatically; the manual basis controls are available only for the Other destination. Leave the reseller certificate off.
2. Enter the values below after choosing the destination and product, because changing either can reset rates. The 4% tax and 5% duty are deliberately synthetic inputs; they do not represent the actual applicable rates.

| Input | Value |
| --- | ---: |
| Containers | 1 |
| Sheets per container | 200 |
| FOB per sheet | $12.00 |
| Freight per container | $600.00 |
| Insurance | 1% |
| Duty | 5% |
| Tax | 4% |
| Broker per shipment | $100.00 |
| Port per container | $150.00 |
| Inland freight per container | $200.00 |
| Other per shipment | $20.00 |

## Expected results

Goods are $2,400.00. Add $600.00 freight and $30.00 insurance for $3,030.00 CIF. Add $120.00 duty, $37.58 in automatic customs fees, $470.00 in destination charges, and $96.00 tax. The exact landed total is **$3,753.58**: the calculator rounds the shipment total to **$3,754** and shows **$18.77 per sheet**.

Turn the reseller certificate on as a second check. The displayed landed cost should drop to **$18.29 per sheet**, but cash required should still show **$3,754**. This checks the calculator's treatment of a possible credit, not eligibility for that credit.

## Browser acceptance checklist

Use the same branch build for the sender and recipient. No real RFQ or lead submission is needed.

- [ ] In a Spanish mobile view and English desktop view, the complete inputs above show **$18.77 per sheet** and **$3,754 shipment total**; automatic customs fees display **$38** when rounded.
- [ ] Copy the estimate text. It includes the same per-sheet price and shipment total, import duty and customs ($158 rounded), brokerage/port/delivery ($450), other charges ($20), and assumed tax ($96). The text identifies itself as an illustrative estimate.
- [ ] Toggle the reseller certificate on. Confirm **$18.29 per sheet** and **$3,754 cash needed**, not a claim that the tax credit is guaranteed. Toggle off to restore the first estimate.
- [ ] Copy the Share Link with the full fixture and open its exact query in a clean browser context using the same preview build. On a generic preview domain, the copied link targets production; replace only the origin and path with the preview's, leaving the query untouched. Confirm the state, totals and reseller setting match. Never count a production page as proof of preview behavior.
- [ ] A blank fee is unknown, not a verified zero. Until all applicable charges and eligibility are confirmed, treat the displayed cost as an incomplete estimate, not a confirmed buyer quote. Blank-fee round trips require separate regression coverage; see [PR #3](https://github.com/buildsfaster/post-supply-launch-kit/pull/3).
