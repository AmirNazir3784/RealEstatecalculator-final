import { bridgeLoanFaqItems } from './bridge-loan-calculator';

export function createBridgeLoanCalculatorSchema(url: string) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: 'Bridge Loan Calculator',
        url,
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'All',
        browserRequirements: 'Requires JavaScript',
        description: 'Free online bridge and bridging loan calculator to estimate total financing cost, monthly serviced or rolled-up interest, net day-1 proceeds, and maximum LTV/CLTV cap for residential and commercial deals.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        publisher: {
          '@type': 'Organization',
          name: 'Every Real Estate Calculator',
          url: 'https://everyrealestatecalculator.com/',
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: bridgeLoanFaqItems.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer,
          },
        })),
      },
    ],
  };
}
