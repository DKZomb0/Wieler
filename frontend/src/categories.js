// Value is what gets stored (matches what is already in the data); label is what people see.
// Codes in brackets are the race-calendar classes from the customer's legend.
export const CATEGORY_GROUPS = [
  {
    label: 'Jongens en elite',
    items: [
      ['U13', 'U13'],
      ['U14', 'U14'],
      ['U15', 'U15'],
      ['U17', 'U17 – Nieuwelingen (1.17)'],
      ['U19', 'U19 – Junioren (1.14)'],
      ['U23', 'U23 – Beloften (1.12)'],
      ['Elite 2', 'Elite 2 – Liefhebbers (1.12)'],
      ['Elite', 'Elite'],
      ['Elite Indi', 'Elite Indi – Beroepsrenners'],
    ],
  },
  {
    label: 'Meisjes en dames',
    items: [
      ['WU13', 'WU13'],
      ['WU14', 'WU14'],
      ['WU15', 'WU15'],
      ['WU17', 'WU17 – Dames jeugd (1.16)'],
      ['WU19', 'WU19'],
      ['WU23', 'WU23'],
      ['Women Elite', 'Women Elite – Dames elite (1.15)'],
    ],
  },
  { label: 'Overig', items: [['IC', 'IC – Interclub']] },
];

export const KNOWN_CATEGORIES = new Set(CATEGORY_GROUPS.flatMap((g) => g.items.map(([v]) => v)));
