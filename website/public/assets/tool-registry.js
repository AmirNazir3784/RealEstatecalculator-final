// Only status: 'published' entries appear in the directory.
// Assign each new tool a menuGroup, a short menuHint and search aliases.
// Use featured ranks 1–8 only for curated shortcuts.
// URLs are relative to the website root, so subdirectory hosting also works.
window.realEstateTools = Object.freeze([
  Object.freeze({
    slug: 'commission-calculator',
    menuGroup: "selling", menuHint: "Estimate agent earnings", aliases: "agent fees realtor fee broker split", featured: 3,
    title: 'Commission Calculator',
    category: 'Finance & numbers',
    description: 'Estimate commission income, earnings, agent splits and transaction fees.',
    keywords: 'agent earnings split transaction fees brokerage referral franchise fees',
    status: 'published',
    publicUrl: 'commission-calculator/',
    icon: '%'
  }),
  Object.freeze({
    slug: 'mortgage-calculator',
    menuGroup: "loans", menuHint: "Estimate monthly payments", aliases: "monthly payment home loan", featured: 1,
    title: 'Mortgage Calculator',
    category: 'Finance & numbers',
    description: 'Estimate the full monthly mortgage payment — principal and interest plus tax, insurance, HOA and PMI — from home price and loan terms.',
    keywords: 'home loan principal and interest monthly payment amortization borrow',
    status: 'published',
    publicUrl: 'mortgage-calculator/',
    icon: '$'
  }),
  Object.freeze({
    slug: 'down-payment-calculator',
    menuGroup: "buying", menuHint: "Plan your upfront payment", aliases: "deposit cash upfront", featured: 7,
    title: 'Down Payment Calculator',
    category: 'Finance & numbers',
    description: 'Calculate your down payment, total cash to close and monthly PMI at 3%, 3.5%, 5%, 10%, 15% and 20% down. See how long each tier takes to save. Free, no sign-up.',
    keywords: 'how much down payment cash to close pmi first time buyer save for a house',
    status: 'published',
    publicUrl: 'down-payment-calculator/',
    icon: '↓'
  }),
  Object.freeze({
    slug: 'debt-to-income-calculator',
    menuGroup: "loans", menuHint: "Compare housing and total DTI", aliases: "DTI debt to income ratio front end back end",
    title: 'Debt-to-Income Calculator',
    category: 'Finance & numbers',
    description: 'Compare current and proposed housing payments and see how a debt payoff changes your DTI.',
    keywords: 'DTI debt to income ratio monthly obligations housing limit payoff',
    status: 'published',
    publicUrl: 'debt-to-income-calculator/',
    icon: '%'
  }),
  Object.freeze({
    slug: 'home-affordability-calculator',
    menuGroup: "buying", menuHint: "Find your home-buying budget", aliases: "how much house can i afford", featured: 2,
    title: 'Home Affordability Calculator',
    category: 'Finance & numbers',
    description: 'Estimate the maximum home price from the monthly payment you can afford.',
    keywords: 'how much house can i afford budget income maximum price',
    status: 'published',
    publicUrl: 'home-affordability-calculator/',
    icon: '⌂'
  }),
  Object.freeze({
    slug: 'rent-vs-buy-calculator',
    menuGroup: "buying", menuHint: "Compare renting and owning", aliases: "rent or buy", featured: 8,
    title: 'Rent vs Buy Calculator',
    category: 'Finance & numbers',
    description: 'Compare renting vs buying: full multi-year costs and the breakeven year.',
    keywords: 'renting or buying breakeven comparison rent versus buy',
    status: 'published',
    publicUrl: 'rent-vs-buy-calculator/',
    icon: '⇄'
  }),
  Object.freeze({
    slug: 'cap-rate-calculator',
    menuGroup: "investing", menuHint: "Compare income returns", aliases: "capitalization rate", featured: 4,
    title: 'Cap Rate Calculator',
    category: 'Finance & numbers',
    description: 'Estimate a rental property cap rate from rent, vacancy and operating expenses.',
    keywords: 'capitalization rate rental yield return noi net operating income',
    status: 'published',
    publicUrl: 'cap-rate-calculator/',
    icon: '÷'
  }),
  Object.freeze({
    slug: 'rental-yield-calculator',
    menuGroup: "investing", menuHint: "See annual rent as a percentage", aliases: "rental return",
    title: 'Rental Yield Calculator',
    category: 'Finance & numbers',
    description: 'Work out a rental property\'s gross and net yield from its price, rent, vacancy and running costs — plus the rent needed for your target yield.',
    keywords: 'rental yield gross yield net yield rental return landlord',
    status: 'published',
    publicUrl: 'rental-yield-calculator/',
    icon: '◉'
  }),
  Object.freeze({
    slug: 'cash-flow-calculator',
    menuGroup: "investing", menuHint: "Estimate monthly profit", aliases: "rental profit",
    title: 'Cash Flow Calculator',
    category: 'Finance & numbers',
    description: 'See what a rental property leaves you each month once running costs and the loan payment come out of the rent: monthly and annual cash flow, break-even rent and cash-on-cash return.',
    keywords: 'cash flow cash-on-cash rental income landlord break-even rent monthly profit',
    status: 'published',
    publicUrl: 'cash-flow-calculator/',
    icon: '◐'
  }),
  Object.freeze({
    slug: 'commercial-real-estate-calculator',
    menuGroup: "investing", menuHint: "Review a commercial property", aliases: "business property",
    title: 'Commercial Real Estate Calculator',
    category: 'Finance & numbers',
    description: 'Underwrite a commercial property purchase like a lender: NOI, cap rate, DSCR, cash flow and the balloon payment due at the end of the term.',
    keywords: 'commercial real estate commercial loan dscr balloon cash-on-cash',
    status: 'published',
    publicUrl: 'commercial-real-estate-calculator/',
    icon: '▦'
  }),
  Object.freeze({
    slug: 'irr-calculator',
    menuGroup: "investing", menuHint: "Internal rate of return over time", aliases: "internal rate of return",
    title: 'IRR Calculator',
    category: 'Finance & numbers',
    description: 'Solve the internal rate of return on a rental property — yearly cash flow, appreciation and the final sale combined into one true annualized return.',
    keywords: 'irr internal rate of return annualized return investment return',
    status: 'published',
    publicUrl: 'irr-calculator/',
    icon: '↗'
  }),
  Object.freeze({
    slug: 'depreciation-calculator',
    menuGroup: "selling", menuHint: "Estimate annual deductions", aliases: "tax write off",
    title: 'Depreciation Calculator',
    category: 'Finance & numbers',
    description: 'Work out the yearly tax depreciation on a rental property: the depreciable basis after land, the mid-month first year and the full 27.5 or 39-year schedule.',
    keywords: 'depreciation macrs rental property tax deduction basis schedule',
    status: 'published',
    publicUrl: 'depreciation-calculator/',
    icon: '↘'
  }),
  Object.freeze({
    slug: 'wholesale-calculator',
    menuGroup: "deals", menuHint: "Estimate assignment profit", aliases: "wholesaling",
    title: 'Wholesale Calculator',
    category: 'Finance & numbers',
    description: 'Work out the maximum allowable offer on a wholesale deal: the after repair value at the investor discount, minus repairs, closing costs and your fee.',
    keywords: 'wholesale wholesaling mao maximum allowable offer 70% rule arv assignment fee',
    status: 'published',
    publicUrl: 'wholesale-calculator/',
    icon: '⇌'
  }),
  Object.freeze({
    slug: 'arv-calculator',
    menuGroup: "deals", menuHint: "Estimate after-repair value", aliases: "house flipping renovation after repair value",
    title: 'ARV Calculator',
    category: 'Finance & numbers',
    description: 'Estimate the after repair value from comparable renovated sales nearby, then the maximum offer the 70% rule allows after repairs.',
    keywords: 'arv after repair value comps comparable sales price per square foot maximum offer flip',
    status: 'published',
    publicUrl: 'arv-calculator/',
    icon: '⌂'
  }),
  Object.freeze({
    slug: 'bridge-loan-calculator',
    menuGroup: "loans", menuHint: "Price short-term financing", aliases: "temporary financing",
    title: 'Bridge Loan Calculator',
    category: 'Finance & numbers',
    description: 'Estimate a bridge loan from your current home equity, its interest-only cost, and the cash left after sale.',
    keywords: 'bridging swing loan buy before you sell short term financing',
    status: 'published',
    publicUrl: 'bridge-loan-calculator/',
    icon: '⇋'
  }),
  Object.freeze({
    slug: 'property-investment-calculator',
    menuGroup: "investing", menuHint: "Evaluate a potential purchase", aliases: "investment analysis",
    title: 'Property Investment Calculator',
    category: 'Finance & numbers',
    description: 'Analyze a rental property: monthly cash flow, cash-on-cash return, cap rate and break-even rent.',
    keywords: 'rental property cash flow cash on cash landlord analysis',
    status: 'published',
    publicUrl: 'property-investment-calculator/',
    icon: '◈'
  }),
  Object.freeze({
    slug: 'capital-gains-tax-calculator',
    menuGroup: "selling", menuHint: "Estimate tax on a property sale", aliases: "tax on selling house",
    title: 'Capital Gains Tax Calculator',
    category: 'Finance & numbers',
    description: 'Estimate the tax on a property sale: capital gain, primary-residence exclusion, depreciation recapture and net proceeds.',
    keywords: 'cgt capital gains tax profit from sale investment property tax',
    status: 'published',
    publicUrl: 'capital-gains-tax-calculator/',
    icon: '§'
  }),
  Object.freeze({
    slug: 'roi-calculator',
    menuGroup: "investing", menuHint: "Calculate return on investment", aliases: "return on investment", featured: 6,
    title: 'ROI Calculator',
    category: 'Finance & numbers',
    description: 'Project a rental\'s total return over your hold period: cash flow, appreciation, loan paydown and annualized ROI.',
    keywords: 'return on investment annualized return profit percentage growth',
    status: 'published',
    publicUrl: 'roi-calculator/',
    icon: '▲'
  }),
  Object.freeze({
    slug: 'noi-calculator',
    menuGroup: "investing", menuHint: "Calculate net operating income", aliases: "net operating income",
    title: 'NOI Calculator',
    category: 'Finance & numbers',
    description: 'Work out a rental property\'s net operating income from rent, vacancy and operating expenses.',
    keywords: 'net operating income rental property income operating expenses annual',
    status: 'published',
    publicUrl: 'noi-calculator/',
    icon: '∑'
  }),
  Object.freeze({
    slug: 'rental-property-calculator',
    menuGroup: "investing", menuHint: "Analyze rental income and costs", aliases: "rental profit", featured: 5,
    title: 'Rental Property Calculator',
    category: 'Finance & numbers',
    description: 'Estimate a rental deal in one screen: monthly cash flow, cap rate, cash-on-cash return, DSCR and GRM from price, loan, rent and expenses.',
    keywords: 'rental property landlord cash flow cap rate cash on cash dscr grm rent',
    status: 'published',
    publicUrl: 'rental-property-calculator/',
    icon: '◐'
  }),
  Object.freeze({
    slug: 'commercial-loan-calculator',
    menuGroup: "loans", menuHint: "Estimate business property payments", aliases: "commercial mortgage",
    title: 'Commercial Loan Calculator',
    category: 'Finance & numbers',
    description: 'Price a commercial loan the way lenders quote it: monthly payment, balloon balance, DSCR, LTV and the maximum loan the property supports.',
    keywords: 'commercial loan balloon payment dscr ltv amortization lender',
    status: 'published',
    publicUrl: 'commercial-loan-calculator/',
    icon: '▦'
  }),
  Object.freeze({
    slug: 'cost-segregation-calculator',
    menuGroup: "selling", menuHint: "Explore accelerated depreciation", aliases: "tax deductions",
    title: 'Cost Segregation Calculator',
    category: 'Finance & numbers',
    description: 'Estimate the year-one tax saving from a cost segregation study: reclassified property, bonus depreciation and net benefit after the study cost.',
    keywords: 'cost segregation bonus depreciation tax saving study reclassify',
    status: 'published',
    publicUrl: 'cost-segregation-calculator/',
    icon: '§'
  }),
  Object.freeze({
    slug: 'cma-calculator',
    menuGroup: "value", menuHint: "Compare similar properties", aliases: "property worth comparative market analysis",
    title: 'CMA Calculator',
    category: 'Finance & numbers',
    description: 'Estimate market value from comparable sold homes with editable adjustments: adjusted comp values, value range and price per square foot.',
    keywords: 'cma comparative market analysis comps comparable sales list price adjusted value',
    status: 'published',
    publicUrl: 'cma-calculator/',
    icon: '⌂'
  }),
  Object.freeze({
    slug: 'fair-market-value-calculator',
    menuGroup: "value", menuHint: "Estimate a market price", aliases: "property worth home value",
    title: 'Fair Market Value Calculator',
    category: 'Finance & numbers',
    description: 'Estimate fair market value from comparable sales per square foot with condition and location adjustments, plus an income cross-check.',
    keywords: 'fair market value fmv market value estimate comps price per square foot',
    status: 'published',
    publicUrl: 'fair-market-value-calculator/',
    icon: '⌂'
  }),
  Object.freeze({
    slug: 'absorption-rate-calculator',
    menuGroup: "value", menuHint: "Measure local market activity", aliases: "months of supply",
    title: 'Absorption Rate Calculator',
    category: 'Finance & numbers',
    description: 'Work out the absorption rate and months of supply from active listings and closed sales, and whether it is a buyer, balanced or seller market.',
    keywords: 'absorption rate months of supply months of inventory seller market buyer market listings',
    status: 'published',
    publicUrl: 'absorption-rate-calculator/',
    icon: '↗'
  }),
  Object.freeze({
    slug: '1-percent-rule-calculator',
    menuGroup: "deals", menuHint: "Screen a rental deal quickly", aliases: "one percent rule",
    title: '1% Rule Calculator',
    category: 'Finance & numbers',
    description: 'Screen a rental in seconds: rent-to-price ratio on the all-in cost, rent needed to clear 1%, and the maximum price at your rent.',
    keywords: '1% rule one percent rule rent to price ratio screening rental',
    status: 'published',
    publicUrl: '1-percent-rule-calculator/',
    icon: '%'
  }),
  Object.freeze({
    slug: 'carrying-costs-calculator',
    menuGroup: "deals", menuHint: "Estimate holding expenses", aliases: "holding costs",
    title: 'Carrying Costs Calculator',
    category: 'Finance & numbers',
    description: 'Work out monthly and daily carrying costs while you hold a property: loan interest, taxes, insurance, utilities and the total for your hold.',
    keywords: 'carrying costs holding costs cost of carry daily burn flip hold',
    status: 'published',
    publicUrl: 'carrying-costs-calculator/',
    icon: '◐'
  }),
  Object.freeze({
    slug: 'mao-calculator',
    menuGroup: "deals", menuHint: "Find your maximum allowable offer", aliases: "house flipping maximum allowable offer",
    title: 'MAO Calculator',
    category: 'Finance & numbers',
    description: 'Work out the maximum allowable offer on a wholesale deal: ARV at the investor discount, minus repairs, closing costs and your assignment fee.',
    keywords: 'mao maximum allowable offer wholesale 70% rule assignment fee offer price',
    status: 'published',
    publicUrl: 'mao-calculator/',
    icon: '⇌'
  }),
  Object.freeze({
    slug: 'buy-and-hold-calculator',
    menuGroup: "deals", menuHint: "Evaluate long-term ownership", aliases: "hold property",
    title: 'Buy and Hold Calculator',
    category: 'Finance & numbers',
    description: 'Estimate total profit over a rental hold: cumulative cash flow, appreciation, loan paydown, equity at sale and annualised return.',
    keywords: 'buy and hold total return appreciation paydown equity holding period landlord',
    status: 'published',
    publicUrl: 'buy-and-hold-calculator/',
    icon: '▲'
  }),
  Object.freeze({
    slug: 'avm-calculator',
    menuGroup: "value", menuHint: "Get an automated valuation", aliases: "property worth automated valuation model",
    title: 'AVM Calculator',
    category: 'Finance & numbers',
    description: 'Estimate value from comparable sales you enter, with the maths shown: average price per square foot and an illustrative value range. Not a data model.',
    keywords: 'avm automated valuation estimate comps comparable sales home value',
    status: 'published',
    publicUrl: 'avm-calculator/',
    icon: '⌂'
  }),
  Object.freeze({
    slug: 'value-add-calculator',
    menuGroup: "deals", menuHint: "Assess renovation potential", aliases: "renovation rehab",
    title: 'Value-Add Calculator',
    category: 'Finance & numbers',
    description: 'Estimate forced appreciation from raising income: value created, stabilised value, profit, yield on cost and spread over the market cap rate.',
    keywords: 'value add forced appreciation yield on cost stabilised income renovation',
    status: 'published',
    publicUrl: 'value-add-calculator/',
    icon: '◈'
  })
]);
