/** Onboarding answers. Stored as the words shown, so they read well in the report too. */
export const BODY_AREAS = [
  'Neck', 'Shoulder', 'Elbow', 'Wrist or hand', 'Upper back', 'Lower back',
  'Hip', 'Knee', 'Ankle or foot', 'Somewhere else',
];

export const GOALS = [
  'Get rid of the pain', 'Get back to my sport', 'Recover from surgery',
  'Build strength', 'Move more easily', 'Stop it happening again',
];

export const MIN_AGE = 13;

export const ageBand = (age: number) => (age < 18 ? ('13_17' as const) : ('18_plus' as const));
