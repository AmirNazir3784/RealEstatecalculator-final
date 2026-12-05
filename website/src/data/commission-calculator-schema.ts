const faq = [
  {
    '@type': 'Question',
    name: 'How do you calculate real estate commission on a house sale?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Multiply the sale price by the negotiated commission percentage and divide by 100. For example, a 3% Realtor commission on a $450,000 sale equals $13,500, while a 5% combined commission equals $22,500.',
    },
  },
  {
    '@type': 'Question',
    name: 'How do you find the commission rate from a dollar amount?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Divide the total commission paid by the property sale price and multiply by 100. For example, $13,500 divided by $450,000 times 100 equals 3%.',
    },
  },
  {
    '@type': 'Question',
    name: 'Who pays the real estate commission?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: "Payment terms are negotiated in the listing agreement, buyer representation agreement, and purchase contract. Sellers pay their listing brokerage out of sale proceeds at closing, while buyers agree to their own agent's fee in writing and often negotiate a seller concession in the offer to cover part or all of that cost.",
    },
  },
  {
    '@type': 'Question',
    name: 'Are real estate commission rates negotiable?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Yes. There is no standard, mandatory, or legally fixed commission rate anywhere in the US. Every percentage, flat fee, and broker split is negotiable before signing an agreement.',
    },
  },
  {
    '@type': 'Question',
    name: 'What is a typical real estate agent commission split?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'New agents commonly start around 50/50 or 60/40 while receiving mentorship and leads. Experienced agents typically negotiate 70/30, 80/20, or 90/10 splits, often with an annual commission cap after which they keep 100% minus a flat transaction fee.',
    },
  },
  {
    '@type': 'Question',
    name: 'What is the difference between a referral fee and a brokerage split?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'A referral fee is paid to an outside agent or lead source for sending you the client and is usually taken off the gross commission first. A broker commission split is the percentage you share with your sponsoring brokerage on the remaining balance.',
    },
  },
];

export function createCommissionCalculatorSchema(url: string) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: 'Real Estate Commission Calculator',
        url,
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'All',
        browserRequirements: 'Requires JavaScript',
        description: 'Free online real estate and Realtor commission calculator to estimate gross commission, agent brokerage splits, referral and franchise fees, and seller net proceeds.',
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
        mainEntity: faq,
      },
    ],
  };
}
