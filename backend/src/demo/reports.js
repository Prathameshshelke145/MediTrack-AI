export const reports = [
  {
    id: 'blood-count',
    title: 'Complete blood count',
    category: 'Hematology',
    date: '2026-11-28',
    tests: [
      { name: 'Hemoglobin', value: '11.2', unit: 'g/dL', range: '12.0–15.5', flag: 'Low', page: 1 },
      { name: 'White blood cells', value: '6.4', unit: '×10³/µL', range: '4.0–11.0', flag: 'In range', page: 1 },
      { name: 'Platelets', value: '244', unit: '×10³/µL', range: '150–450', flag: 'In range', page: 1 },
    ],
  },
  {
    id: 'lipid-panel',
    title: 'Lipid panel',
    category: 'Clinical chemistry',
    date: '2026-10-16',
    tests: [
      { name: 'Total cholesterol', value: '194', unit: 'mg/dL', range: '<200', flag: 'In range', page: 1 },
      { name: 'LDL cholesterol', value: '118', unit: 'mg/dL', range: '<100', flag: 'High', page: 1 },
      { name: 'Triglycerides', value: '112', unit: 'mg/dL', range: '<150', flag: 'In range', page: 1 },
    ],
  },
  {
    id: 'thyroid-panel',
    title: 'Thyroid panel',
    category: 'Endocrinology',
    date: '2026-09-04',
    tests: [
      { name: 'TSH', value: '2.1', unit: 'mIU/L', range: '0.4–4.0', flag: 'In range', page: 1 },
      { name: 'Free T4', value: '1.2', unit: 'ng/dL', range: '0.8–1.8', flag: 'In range', page: 1 },
    ],
  },
];
