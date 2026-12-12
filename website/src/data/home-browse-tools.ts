// Homepage "Browse all calculators" tabbed section.
// One typed source for the four category tabs and all 16 tools.
// Routes are the site's real flat calculator paths (relative, root-style
// as used by the other homepage cards). Rendered by
// components/HomeBrowseCalculators.astro — every panel is in the HTML.

export type BrowseIcon =
  | 'house'
  | 'coin-house'
  | 'key'
  | 'swap'
  | 'percent'
  | 'tag'
  | 'bridge'
  | 'chart'
  | 'key-house'
  | 'calculator'
  | 'trend'
  | 'cycle'
  | 'building'
  | 'layers'
  | 'doc-down'
  | 'receipt';

export interface BrowseTool {
  /** Shown as a card when the category is featuredOnly. */
  featured?: boolean;
  name: string;
  href: string;
  icon: BrowseIcon;
  highlightBold: string;
  highlightRest: string;
  description: string;
}

export interface BrowseCategory {
  id: 'buying' | 'selling' | 'investing' | 'tax';
  label: string;
  tools: BrowseTool[];
  seeAll: {
    /** Grid columns the "See all" card spans on desktop (0 = not shown). */
    desktopSpan: 0 | 1 | 2;
    /** Grid columns it spans at the 2-column tablet breakpoint. */
    tabletSpan: 1 | 2;
    /** Render the card but only show it below the desktop breakpoint. */
    belowDesktopOnly?: boolean;
  };
  /** Show only the featured tools as cards, plus an explore button. */
  featuredOnly?: boolean;
  /** Button under the grid when featuredOnly is on. */
  exploreLabel?: string;
}

export const browseCategories: BrowseCategory[] = [
  {
    id: 'buying',
    label: 'Buying',
    // Same treatment as Investing: 3 featured cards plus an explore
    // button, so the panel is one row tall (Rent vs Buy stays in the
    // data, reachable from the explore button and the All Tools page).
    featuredOnly: true,
    exploreLabel: 'Explore the remaining buying calculators',
    seeAll: { desktopSpan: 0, tabletSpan: 1 },
    tools: [
      {
        featured: true,
        name: 'Mortgage Calculator',
        href: 'mortgage-calculator/',
        icon: 'house',
        highlightBold: 'Your monthly payment,',
        highlightRest: ' at any rate.',
        description:
          'Test how down payment, interest rate and loan term change what you pay each month.',
      },
      {
        featured: true,
        name: 'Down Payment Calculator',
        href: 'down-payment-calculator/',
        icon: 'coin-house',
        highlightBold: 'How much cash',
        highlightRest: ' do you need up front?',
        description:
          'See what different down payments mean for your loan and your monthly cost.',
      },
      {
        featured: true,
        name: 'Home Affordability Calculator',
        href: 'home-affordability-calculator/',
        icon: 'key',
        highlightBold: 'A realistic target',
        highlightRest: ' price.',
        description:
          'Estimate how much house you can afford from your income, debts and monthly budget.',
      },
      {
        name: 'Rent vs Buy Calculator',
        href: 'rent-vs-buy-calculator/',
        icon: 'swap',
        highlightBold: 'Which costs less',
        highlightRest: ' over time?',
        description:
          'Compare the long-term cost of renting with the cost of owning.',
      },
      {
        name: 'Commercial Loan Calculator',
        href: 'commercial-loan-calculator/',
        icon: 'building',
        highlightBold: 'Payment, balloon',
        highlightRest: ' and DSCR.',
        description: 'Price a commercial loan the way lenders quote it.',
      },
    ],
  },
  {
    id: 'selling',
    label: 'Selling & Agents',
    // 3 featured cards fill the desktop row; the rest sit behind the
    // explore button, like Buying and Investing.
    featuredOnly: true,
    exploreLabel: 'Explore the remaining selling calculators',
    seeAll: { desktopSpan: 0, tabletSpan: 1 },
    tools: [
      {
        featured: true,
        name: 'Commission Calculator',
        href: 'commission-calculator/',
        icon: 'percent',
        highlightBold: 'What you take',
        highlightRest: ' home.',
        description: 'See your net payout after commission and brokerage split.',
      },
      {
        featured: true,
        name: 'Wholesale Calculator',
        href: 'wholesale-calculator/',
        icon: 'tag',
        highlightBold: 'Your max offer',
        highlightRest: ' and profit.',
        description:
          'Work out your maximum offer and assignment profit on a wholesale deal.',
      },
      {
        featured: true,
        name: 'Bridge Loan Calculator',
        href: 'bridge-loan-calculator/',
        icon: 'bridge',
        highlightBold: 'The cost of',
        highlightRest: ' bridging.',
        description:
          'Estimate the cost of borrowing against your current home while you buy the next one.',
      },
      {
        name: 'CMA Calculator',
        href: 'cma-calculator/',
        icon: 'calculator',
        highlightBold: 'Adjusted comps,',
        highlightRest: ' honest range.',
        description: 'Estimate market value from comparable sold homes.',
      },
      {
        name: 'Fair Market Value Calculator',
        href: 'fair-market-value-calculator/',
        icon: 'calculator',
        highlightBold: 'Value from',
        highlightRest: ' comparable sales.',
        description: 'Estimate fair market value per square foot.',
      },
      {
        name: 'AVM Calculator',
        href: 'avm-calculator/',
        icon: 'calculator',
        highlightBold: 'Comp estimate,',
        highlightRest: ' maths shown.',
        description: 'Estimate value from sales you enter.',
      },
      {
        name: 'Absorption Rate Calculator',
        href: 'absorption-rate-calculator/',
        icon: 'trend',
        highlightBold: 'Months of',
        highlightRest: ' supply.',
        description: 'See whether buyers or sellers hold the power.',
      },
    ],
  },
  {
    id: 'investing',
    label: 'Investing',
    // 7 tools made this panel three rows tall, so the homepage shows the
    // 3 most-used tools and links the rest from the explore button.
    // seeAll is unused while featuredOnly is on.
    featuredOnly: true,
    exploreLabel: 'Explore the remaining investing calculators',
    seeAll: { desktopSpan: 0, tabletSpan: 1 },
    tools: [
      {
        featured: true,
        name: 'Cap Rate Calculator',
        href: 'cap-rate-calculator/',
        icon: 'chart',
        highlightBold: 'Income vs.',
        highlightRest: ' price.',
        description: "Compare a property's income to what it costs.",
      },
      {
        featured: true,
        name: 'Rental Yield Calculator',
        href: 'rental-yield-calculator/',
        icon: 'key-house',
        highlightBold: 'Rent vs. what',
        highlightRest: ' you paid.',
        description: 'Measure annual rental income against the purchase price.',
      },
      {
        name: 'NOI Calculator',
        href: 'noi-calculator/',
        icon: 'calculator',
        highlightBold: 'Income after',
        highlightRest: ' costs.',
        description: "See a property's income after operating expenses.",
      },
      {
        name: 'Cash Flow Calculator',
        href: 'cash-flow-calculator/',
        icon: 'calculator',
        highlightBold: 'Cash left',
        highlightRest: ' each month.',
        description: 'See what a rental leaves after every cost and the loan.',
      },
      {
        name: 'ARV Calculator',
        href: 'arv-calculator/',
        icon: 'calculator',
        highlightBold: 'Finished value',
        highlightRest: ' from comps.',
        description: 'Estimate after repair value from comparable renovated sales.',
      },
      {
        featured: true,
        name: 'ROI Calculator',
        href: 'roi-calculator/',
        icon: 'trend',
        highlightBold: 'Return on',
        highlightRest: ' your cash.',
        description: 'Measure the total return on the money you invested.',
      },
      {
        name: 'IRR Calculator',
        href: 'irr-calculator/',
        icon: 'cycle',
        highlightBold: 'Annualized',
        highlightRest: ' return.',
        description:
          'Calculate your return over the holding period, including cash flow and sale.',
      },
      {
        name: 'Commercial Real Estate Calculator',
        href: 'commercial-real-estate-calculator/',
        icon: 'building',
        highlightBold: 'Analyze a commercial',
        highlightRest: ' deal.',
        description: 'Review income, loan and returns on commercial properties.',
      },
      {
        name: 'Property Investment Calculator',
        href: 'property-investment-calculator/',
        icon: 'layers',
        highlightBold: 'Cash flow',
        highlightRest: ' and return.',
        description: 'Project the performance of a rental purchase.',
      },
      {
        name: 'Rental Property Calculator',
        href: 'rental-property-calculator/',
        icon: 'key-house',
        highlightBold: 'The whole deal,',
        highlightRest: ' one screen.',
        description: 'Cash flow, cap rate and cash-on-cash together.',
      },
      {
        name: '1% Rule Calculator',
        href: '1-percent-rule-calculator/',
        icon: 'percent',
        highlightBold: 'Screen in',
        highlightRest: ' seconds.',
        description: 'Rent-to-price ratio on the all-in cost.',
      },
      {
        name: 'MAO Calculator',
        href: 'mao-calculator/',
        icon: 'tag',
        highlightBold: 'Your ceiling',
        highlightRest: ' offer.',
        description: 'Maximum allowable offer after repairs and fee.',
      },
      {
        name: 'Buy and Hold Calculator',
        href: 'buy-and-hold-calculator/',
        icon: 'trend',
        highlightBold: 'Total return',
        highlightRest: ' over the hold.',
        description: 'Cash flow, appreciation and paydown combined.',
      },
      {
        name: 'Carrying Costs Calculator',
        href: 'carrying-costs-calculator/',
        icon: 'calculator',
        highlightBold: 'Cost per',
        highlightRest: ' month and day.',
        description: 'What holding the property really costs.',
      },
      {
        name: 'Value-Add Calculator',
        href: 'value-add-calculator/',
        icon: 'layers',
        highlightBold: 'Forced',
        highlightRest: ' appreciation.',
        description: 'Value created by raising the income.',
      },
    ],
  },
  {
    id: 'tax',
    label: 'Tax',
    seeAll: { desktopSpan: 0, tabletSpan: 1, belowDesktopOnly: true },
    tools: [
      {
        name: 'Depreciation Calculator',
        href: 'depreciation-calculator/',
        icon: 'doc-down',
        highlightBold: 'Yearly',
        highlightRest: ' deductions.',
        description: 'Estimate annual depreciation on a rental property.',
      },
      {
        name: 'Capital Gains Tax Calculator',
        href: 'capital-gains-tax-calculator/',
        icon: 'receipt',
        highlightBold: 'Tax on',
        highlightRest: ' your profit.',
        description: 'Estimate the tax owed when you sell a property.',
      },
      {
        name: 'Cost Segregation Calculator',
        href: 'cost-segregation-calculator/',
        icon: 'doc-down',
        highlightBold: 'Year-one tax',
        highlightRest: ' saving.',
        description: 'Estimate the benefit of reclassifying property.',
      },
    ],
  },
];
