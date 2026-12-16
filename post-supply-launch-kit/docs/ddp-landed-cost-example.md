# DDP calculator: worked example

This is a synthetic QA case, not a quote, tariff schedule, or tax recommendation. Run it in a preview or a fresh browser profile so saved inputs do not affect the results.

1. Set the destination to Puerto Rico and select a sheet product. Set duty and tax to the FOB basis. Leave the reseller certificate off.
2. Enter the values below. Choose the product and destination before entering the rates, as those selections can reset them.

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
