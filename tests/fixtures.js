export const inputs = {
  idea: "Launch a refillable coffee cup at local cafes",
  audience: "Canadian commuters who buy coffee daily",
  goal: "100 sales in four weeks",
  type: "launch",
  budget: "CAD $2000 for four weeks",
};
export const plan = {
  title: "A better daily ritual",
  objective: "Introduce a reusable cup through local cafe partners.",
  audienceInsight:
    "Assumption: convenience matters to daily commuters. Validate this with cafe interviews.",
  messaging: {
    headlines: [
      "Bring a better habit.",
      "Your daily coffee, rethought.",
      "Refill your routine.",
    ],
    tagline: "Keep the ritual. Lose the waste.",
    coreMessage: "An easy cup to bring along every day.",
    toneOfVoice: "Clear and grounded",
  },
  funnel: {
    awareness: "Cafe counter signage and partner posts.",
    consideration: "Show cleaning and carrying in a short demonstration.",
    conversion: "Offer a partner pickup discount.",
  },
  customerJourneyFlow: [
    {
      step: 1,
      touchpoint: "Cafe counter",
      action: "Scans the product QR code",
      emotion: "Curious",
    },
  ],
  channels: [
    {
      name: "Cafe partners",
      tactic: "Put a QR code beside the register at three pilot cafes.",
      priority: "High",
    },
  ],
  kpis: [
    {
      metric: "Sales",
      target: "Planning assumption: 100 units",
      timeframe: "Four weeks",
    },
  ],
  optimizations: ["Interview five customers before buying media."],
  budget: {
    recommended: "Estimate: CAD $2000",
    split: "CAD $1000 partner materials, $700 media, $300 contingency",
  },
};
