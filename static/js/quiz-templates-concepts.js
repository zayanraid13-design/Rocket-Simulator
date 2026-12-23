// Eight conceptual quiz items tagged across the five curriculum levels.
export const CONCEPT_ITEMS = [
  {
    id: 'concept_newton_third',
    tags: [
      { level: 'ks3', topic: 'forces' },
      { level: 'gcse-foundation', topic: 'forces' },
      { level: 'gcse-higher', topic: 'forces' },
    ],
    correct: 'A',
    options: {
      A: 'A forward force on the rocket, equal in size and opposite in direction.',
      B: 'A downward force on the rocket, equal to its weight.',
      C: 'No force on the rocket; the exhaust carries all of it.',
    },
  },
  {
    id: 'concept_energy_transfer',
    tags: [
      { level: 'ks3', topic: 'energy' },
      { level: 'gcse-foundation', topic: 'energy' },
      { level: 'gcse-higher', topic: 'energy' },
    ],
    correct: 'B',
    options: {
      A: 'Mass created inside the engine.',
      B: 'Chemical energy stored in the propellant.',
      C: 'Air pushing on the nose.',
    },
  },
  {
    id: 'concept_mass_weight',
    tags: [
      { level: 'ks3', topic: 'forces' },
      { level: 'gcse-foundation', topic: 'forces' },
    ],
    correct: 'C',
    options: {
      A: 'Mass becomes nearly zero; weight stays the same.',
      B: 'Both mass and weight become nearly zero.',
      C: 'Mass stays the same; weight becomes nearly zero.',
    },
  },
  {
    id: 'concept_thrust_direction',
    tags: [
      { level: 'gcse-foundation', topic: 'rocket' },
      { level: 'gcse-higher', topic: 'forces' },
    ],
    correct: 'A',
    options: {
      A: 'Opposite to the direction the exhaust is thrown.',
      B: 'In the same direction as the exhaust is thrown.',
      C: 'At right angles to the exhaust.',
    },
  },
  {
    id: 'concept_orbit_fall',
    tags: [
      { level: 'gcse-higher', topic: 'orbits' },
      { level: 'a-level', topic: 'orbits' },
    ],
    correct: 'B',
    options: {
      A: 'Gravity stops acting on it above the atmosphere.',
      B: 'It moves sideways fast enough that its curved fall matches the curve of Earth.',
      C: 'Its engine keeps it lifted.',
    },
  },
  {
    id: 'concept_tsiolkovsky_massratio',
    tags: [
      { level: 'a-level', topic: 'rocket' },
      { level: 'university', topic: 'propulsion' },
    ],
    correct: 'C',
    options: {
      A: 'Delta-v stays the same because Isp is fixed.',
      B: 'Delta-v decreases because the rocket starts heavier.',
      C: 'Delta-v increases, but with diminishing returns from the logarithm.',
    },
  },
  {
    id: 'concept_maxq_altitude',
    tags: [
      { level: 'a-level', topic: 'atmosphere' },
      { level: 'university', topic: 'atmosphere' },
    ],
    correct: 'A',
    options: {
      A: 'Density falls with altitude while speed rises, so q = 1/2 rho v^2 peaks between them.',
      B: 'Density increases with altitude, so q rises until engine cutoff.',
      C: 'Dynamic pressure is largest where air density is zero.',
    },
  },
  {
    id: 'concept_static_margin_sign',
    tags: [{ level: 'university', topic: 'stability' }],
    correct: 'A',
    options: {
      A: 'Stable; a small tilt produces a restoring moment.',
      B: 'Unstable; a small tilt grows without fins or gimbal control.',
      C: 'Neutral; the tilt neither grows nor recovers.',
    },
  },
];
