# Every Real Estate Calculator | 90-day SEO implementation plan

Prepared January 1, 2027. Week 1 begins when implementation starts. Review each release on its own timetable.

**Objective** — Earn more relevant organic clicks to working calculators. Prioritize pages that answer a real question better after the change. Use US homebuyers and property investors as the initial audience.

## Starting evidence

The supplied 28-day report shows 20 clicks from 2,277 impressions. The December 21–30 window shows 4 clicks from 788 impressions. The windows overlap. Treat the duplicated report as one source. The earlier conflicting breakdown is excluded.

The December 21–30 report puts Fair Market Value at 85 impressions and average position 21.5, and Down Payment at 28 and 20.9. Bridge Loan has 128 impressions at 78.5. The 145 Property Investment impressions at 86.4 belong to a legacy URL. Page averages do not establish which query ranked for which URL.

## Parallel work in week 1

- [ ] **Site owner** — Verify the Search Console property, Web search type, exact dates and filters. Export the last complete 28 days and preceding 28 days. Filter by each priority page and export its queries. Keep exact URLs, country and device. Check the Google-selected canonical for the legacy and destination URLs.
- [ ] **Implementation** — Start Phase 1 locally. Record existing titles, H1s, sample inputs, calculated outputs, internal links and mobile screenshots before editing. Preserve working root URLs.
- [ ] **After verification** — Reconcile historical paths with the export. The earlier live checks found 301 redirects for the full legacy calculator paths under /tools/ and 404s for /tools/bridge-loan/ and /fair-market-value/. Confirm the short paths were genuine and have equivalent destinations before editing deployment/website.htaccess. Check one-hop redirects, destination HTTP 200, self-canonical links and sitemap inclusion. Keep a record of old and current URLs separately.

## Phase 1 • Weeks 1–2 • Valuation and buying

### Release A — Fair Market Value

- [x] Keep /fair-market-value-calculator/. Test the title **Fair Market Value Calculator for Real Estate & Homes**. Explain the required comparable sales data in the opening sentence.
- [x] Keep the current average price per square foot input. Offer an optional three-sale worksheet. Show each sale price divided by finished area, the simple mean of valid rates and the adjusted property value. Explain how the range is derived.
- [x] Show one reproducible example and explain when a sale is a poor comparison. Distinguish an estimate from an appraisal and tax assessment. Link to CMA for selecting comps and AVM for automated estimates.
- [x] Check that $350,000 / 1,800, $375,000 / 1,900 and $390,000 / 2,000 average to $195.60 per square foot when displayed. Calculate with full precision. Test zero area, missing pairs, switching modes and reset.

Local baseline before edits: title "Fair Market Value Calculator: Property Estimate Range", H1 "Fair Market Value Calculator". The example uses 2,000 sq ft at $225 with -3% and +2% adjustments. Result $445,230. Both the CMA and AVM pages already linked here through related cards. The update adds contextual links. Local implementation complete. Publication and Search Console baseline remain pending.

### Release B — Down Payment

- [x] Keep /down-payment-calculator/. Retain the existing tier comparison. Put the difference between down payment and cash to close next to the result.
- [x] Add a compact purchase-price table for $200k–$600k at 3%, 5%, 10% and 20%. Avoid repeating an existing table. Mark examples as arithmetic illustrations. Show how a $400,000 purchase changes from $20,000 to $80,000 down at 5% versus 20%.
- [x] Link to DTI for the debt-payoff choice, Mortgage for payment details and Affordability for maximum price. Verify the DTI route is included in the same release or already live.
- [x] Match the mortgage page’s compact panels, mobile summary and article sidebar. Check that examples agree with the tool and that the tier table works on a narrow phone.

Local baseline before edits: title "Down Payment Calculator: Cash to Close, PMI & Tiers", H1 "Down Payment Calculator". The $400,000 example with 10% down and 3% closing costs still returns $52,000. Six comparison cards verified against the primary result. Local implementation complete. Publication and Search Console baseline remain pending.

## Phase 2 • Weeks 3–4 • Bridge loans and investment analysis

- [x] **Bridge Loan** — Keep /bridge-loan-calculator/. Explain when to select Buy-Before-Sell or Standard / Commercial Bridge. Test the title **Bridge Loan Calculator | Interest, Fees and LTV**. Add a 3/6/9/12-month comparison using one clearly labeled interest method. Include fees and a delayed-sale scenario. Review dated rate claims against current primary sources, removing unsupported benchmarks. Expand /bridge-loan-cost/ for the deeper explanation.
- [x] **Property Investment** — Keep /property-investment-calculator/. Test **Real Estate Investment Calculator | ROI & Cash Flow** if both outputs are supported. Show rent, operating costs, mortgage payments and cash flow for one example. Compare the base case with rent down 10%, vacancy up 5 percentage points, interest up 1 percentage point and operating costs up 10%, each independently. Label whether a changed input affects NOI, cash flow or both.
- [x] **Rental Property** — Focus /rental-property-calculator/ on monthly rental income after expenses and financing. Use /how-to-calculate-cash-flow-on-a-rental-property/ for the walkthrough. Link to Property Investment for broader deal analysis. Confirm the page-to-query mapping before changing competing titles.
- [x] Test new outputs against independent calculations. Verify toggling scenarios restores the original numbers.

Local verification passed for the three calculators and two guides. The calculator checks covered six viewport widths from 320 to 1360 px, input changes and baseline recovery. Property Investment reports cash-on-cash return, so its title does not promise total ROI.

- [ ] Confirm query ownership in Search Console before testing competing investment and rental titles.
- [ ] Publish the bridge changes separately from the investment and rental changes. Record each release date and monitor the existing URLs.

## Phase 3 • Weeks 5–6 • Commission and tax tools

- [x] **Commission** — Add a concise agency fee example, negotiated percentage versus flat fee comparison and agent split explanation. Keep the calculator focused on estimates. Use /how-to-calculate-real-estate-commission/ for the calculation walkthrough and /real-estate-commission/ for terminology. Check country and intent before targeting international terms.
- [x] **Depreciation** — Explain eligible basis, land exclusion and the schedule using the calculator’s actual inputs. Link users selling a rental to the investment-property mode in Capital Gains Tax.
- [x] **Capital Gains Tax** — Show how prior depreciation enters the sale estimate, what the model covers and what it omits. Test an investment sale separately from a primary residence.
- [x] **Cost Segregation** — Compare standard and accelerated deductions using the same assumptions. Show study cost and distinguish estimated tax benefit from cash available. Verify year-specific assumptions and limitations.
- [x] Before publishing tax or loan-policy claims, check current official guidance, record the relevant year, cite the source beside the claim and test the worked example. Publish only accurate reviewer credentials and dates.

Local implementation complete. Verified the four calculators and two guides at five viewport widths. Examples use the 2025 IRS publications linked beside the assumptions. The July 2025 cost segregation example uses 5.5 months for both building deductions and shows the study fee separately. The investment sale link transfers price and improvements only, with prior depreciation starting at zero for the user to complete.

- [ ] Before release, recheck IRS guidance for the intended tax year. Keep US targeting until country-level search data supports expansion. No deployment or Search Console changes made.

## Phase 4 • Weeks 7–8 • Site navigation and supporting content

- [ ] Review all 31 locally registered tools. For each, record its main question, the page that links to it and the visitor’s next useful calculation. Repair missing links and check rendered HTML on the homepage and /tools/.
- [ ] Connect Mortgage, DTI, Affordability and Down Payment. Connect Property Investment, Rental Property, NOI, Cap Rate, ROI and Commercial Real Estate. Connect Fair Market Value, CMA, AVM, ARV and Wholesale. Connect Depreciation, Cost Segregation and Capital Gains Tax.
- [ ] Prioritize remaining pages by verified query demand and usefulness. Leave successful titles alone unless the query report identifies a problem.
- [ ] Expand existing guides first. Possible new guides include selecting comparable sales and stress-testing an investment purchase. Publish only when the guide answers a distinct question and offers an original example.
- [ ] Prepare a shareable comparable-sales worksheet or case study for relevant real estate educators. Track genuine references and referral visits. External outreach requires separate authorization.

## Phase 5 • Weeks 9–13 • Evaluate and choose the next improvement

Review individual releases after 7, 28 and 56 days. Continue later reviews for pages released near day 90.

| Finding | Next action |
|---|---|
| Incorrect canonical, unexpected 404 or missing page | Check routing, sitemap and internal links first. |
| Relevant impressions with average positions around 11–30 | Improve the specific answer, example or tool control that the query needs. Add an appropriate contextual link. |
| Stable positions and impressions but weak CTR | Review the actual result title and snippet. Test one clearer promise for that page. |
| Multiple URLs appear for one query | Compare their purposes and trends before consolidating anything. |
| Search clicks rise but users struggle with the form | Review mobile validation, labels and the first useful result. |
| Too little data or a recent migration | Extend observation to 56 days. Avoid reacting to a single click. |

Investigate a separate depreciation recapture or investment mortgage tool only after confirming sustained, distinct demand and a calculation the current tools cannot serve. Defer UK buy-to-let work until geography and market-specific requirements are confirmed.

## Release checklist

- [ ] Edit Astro sources and calculator assets, leaving generated dist files to the build. Keep page-specific styles scoped. Reuse the existing article sidebar and related cards.
- [ ] Confirm a unique title, one descriptive H1, short intro, accessible controls, useful mobile result, worked example, sources, contextual links and accurate structured data.
- [ ] Run npm test from website/. Add calculation and regression cases for changed logic. Verify desktop and mobile layouts at 320, 390, 768, 1024 and 1440 pixels. Check keyboard use, no overflow, validation, reset, print and copy.
- [ ] Record the change set, test outcome and previous revision. After authorized publication, verify live responses, links and canonical tags. Record the actual publication date. Roll back promptly for broken calculations or indexing regressions.

## Measurement log

Use one row per page and release. Compare equal 28-day windows with the same filters. Keep page totals separate from query rows. Avoid combining overlapping date ranges. Record missing data as unknown.

| Page | Published | Change | Baseline clicks / impressions / CTR / position | Day 7 indexing | Day 28 | Day 56 | Decision |
|---|---|---|---|---|---|---|---|
| Fair Market Value | Pending | Comparable sales | Pending | | | | |
| Down Payment | Pending | Cash to close | Pending | | | | |
| Bridge Loan | Pending | Loan cost by term | Pending | | | | |
| Property Investment | Pending | Sensitivity analysis | Pending | | | | |

Primary measure: organic clicks to the intended calculator from relevant searches. Secondary measures: impressions, CTR at comparable positions, query coverage and completed calculations if privacy-safe analytics already exist. Never send financial inputs, balances or results to analytics. Ranking changes are uncertain.
