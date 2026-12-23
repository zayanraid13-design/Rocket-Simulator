// Mission definitions, locked criteria and the frozen Falcon 9 MECO state (generated from the built WASM engine).
// Reference preset overlays mirror the calibrated schema/presets/*.json configs used by the Rust mission tests.
export const REFERENCE_PRESETS = Object.freeze({
  electron: Object.freeze({
    1: 9300, 2: 900, 3: 270000, 4: 343, 5: 0.45, 6: 0, 7: 3000, 8: 200, 9: 90000, 10: 360,
    11: 4.0, 12: 3, 13: 0, 14: 0, 15: 0, 19: 200, 20: 50, 21: 1.2, 22: 12.1, 23: 6.0, 24: 4.0,
    25: 1.2, 26: 2.4, 27: 1.2, 28: 0.9, 33: 1.13, 34: 1.2, 35: 0.32, 37: 3.0, 38: 8.6, 40: 0.12,
    43: 1500, 45: 3.0, 46: 8, 47: 2, 48: 200000, 54: 0,
  }),
  falcon9: Object.freeze({
    6: 1, 9: 2000000, 10: 360, 19: 12000, 47: 2, 48: 200000,
  }),
});

export const BOOSTER_MECO_STATE = Object.freeze({
  format: 1,
  dim: 18,
  source: 'falcon9 seed 0 MECO',
  sha256: '757f368a49c3380b154990ec76bf48020bfc81b3a077d20dbea22a1dab46ed47',
  values: Object.freeze([
    143.47500000003384, 1024540.9878230455, -5557191.410052004, 3097756.4793174895,
    1711.2826600837084, 465.3066075153667, 1335.8784698629693, 0.41953298621021373,
    -0.8200378997238054, -0.38800864104947047, -0.03129234681282744, -0.000005576440804635041,
    0.057273782403451386, 0.004899891247389333, 24660, 111500, 0, 0,
  ]),
});

// Criteria metadata only: grading owns the values, missions.js owns the table cells.
const KARMAN_CRITERIA = [
  { id: 'karman.apo', unit: 'm', digits: 0, kind: 'num' },
  { id: 'karman.maxn', unit: 'g', digits: 2, kind: 'num' },
];
const MAXQ_CRITERIA = [
  { id: 'maxq.alt', unit: 'm', digits: 0, kind: 'num' },
  { id: 'maxq.q', unit: 'Pa', digits: 1, kind: 'num' },
  { id: 'maxq.alpha', unit: 'deg', digits: 2, kind: 'num' },
];
const LEO_CRITERIA = [
  { id: 'leo.peri', unit: 'm', digits: 0, kind: 'num' },
  { id: 'leo.apo', unit: 'm', digits: 0, kind: 'num' },
  { id: 'leo.ecc', unit: '1', digits: 4, kind: 'num' },
  { id: 'leo.prop', unit: 'kg', digits: 1, kind: 'num' },
  { id: 'leo.alive', unit: '1', digits: 0, kind: 'bool' },
];
// Recovery grading: no orbital deployment check. Grade MECO altitude, landing burn and touchdown speed.
const BOOSTER_CRITERIA = [
  { id: 'booster.mecoalt', unit: 'm', digits: 0, kind: 'num' },
  { id: 'booster.burn', unit: '1', digits: 0, kind: 'bool' },
  { id: 'booster.vtd', unit: 'm/s', digits: 2, kind: 'num' },
];

export const MISSIONS = Object.freeze([
  {
    id: 'karman_hop',
    kind: 'suborbital',
    level: 'ks3',
    presetId: 'electron',
    nameKey: 'missions.karman_hop.name',
    objectiveKey: 'missions.karman_hop.objective',
    setupKey: 'missions.karman_hop.setup',
    criteriaKey: 'missions.karman_hop.criteria',
    hintKey: 'missions.karman_hop.hint',
    overrides: {},
    stop: 'seco',
    loadState: false,
    criteria: KARMAN_CRITERIA,
  },
  {
    id: 'max_q_survival',
    kind: 'suborbital',
    level: 'gcse-foundation',
    presetId: 'electron',
    nameKey: 'missions.max_q_survival.name',
    objectiveKey: 'missions.max_q_survival.objective',
    setupKey: 'missions.max_q_survival.setup',
    criteriaKey: 'missions.max_q_survival.criteria',
    hintKey: 'missions.max_q_survival.hint',
    overrides: {},
    stop: 'alt50',
    loadState: false,
    criteria: MAXQ_CRITERIA,
  },
  {
    id: 'leo_insertion',
    kind: 'orbital',
    level: 'gcse-higher',
    presetId: 'electron',
    nameKey: 'missions.leo_insertion.name',
    objectiveKey: 'missions.leo_insertion.objective',
    setupKey: 'missions.leo_insertion.setup',
    criteriaKey: 'missions.leo_insertion.criteria',
    hintKey: 'missions.leo_insertion.hint',
    overrides: {},
    stop: 'seco',
    loadState: false,
    criteria: LEO_CRITERIA,
  },
  {
    id: 'booster_pinpoint',
    kind: 'recovery',
    level: 'university',
    presetId: 'falcon9',
    nameKey: 'missions.booster_pinpoint.name',
    objectiveKey: 'missions.booster_pinpoint.objective',
    setupKey: 'missions.booster_pinpoint.setup',
    criteriaKey: 'missions.booster_pinpoint.criteria',
    hintKey: 'missions.booster_pinpoint.hint',
    overrides: { 47: 3, 49: 2500 },
    stop: 'landing',
    loadState: true,
    criteria: BOOSTER_CRITERIA,
  },
]);
