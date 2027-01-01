export const bridgeLoanFaqItems = [
  {
    question: 'How much does a bridge loan cost?',
    answer: 'Total bridge loan cost equals total interest over the loan term plus origination fees and closing or exit fees. For example, a $160,000 bridge loan at 9% annual interest for 6 months with a 1% origination fee ($1,600) and $3,000 in closing costs has $7,200 in serviced interest and a total financing cost of $11,800.',
  },
  {
    question: 'What is the maximum LTV or CLTV for a bridge loan?',
    answer: 'Enter the cap from your lender. With a $450,000 property, an 80% combined cap allows $360,000 of total debt. An existing $200,000 mortgage leaves $160,000 of potential bridge borrowing before fees.',
  },
  {
    question: 'What is the difference between serviced, rolled-up, and retained bridge interest?',
    answer: "With serviced interest, you pay interest-only monthly payments out of pocket each month. With rolled-up interest, you pay $0 monthly and interest compounds onto the loan balance until exit. With retained interest, the lender deducts the term's simple interest upfront from your day-1 loan proceeds, reducing the net cash you receive.",
  },
  {
    question: 'How do you calculate monthly bridging loan interest?',
    answer: 'Multiply the bridge loan amount by the monthly interest rate (or annual interest rate divided by 12). For example, on a $160,000 loan at 9% annual interest (0.75% per month), monthly interest is $1,200.',
  },
  {
    question: 'Can I use a bridge loan for commercial or investment real estate?',
    answer: 'Select Standard / Commercial Bridge to model an acquisition or renovation. Enter the requested loan, current debt, property value and lender cap. Test a later payoff date if a lease or refinance takes longer than planned.',
  },
  {
    question: 'What happens if my home does not sell before the bridge loan term ends?',
    answer: 'Because bridge loans are short-term debt with a balloon payoff at maturity, failing to sell or refinance on time may require a paid extension, higher default interest, or refinancing into a longer-term loan. Always confirm extension terms and fees with your lender upfront.',
  },
] as const;
