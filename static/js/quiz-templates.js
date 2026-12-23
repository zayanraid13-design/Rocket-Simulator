// Quiz template registry: 32 numeric templates and 8 concept items with level and topic tags.
import { KS3_TEMPLATES } from './quiz-templates-ks3.js';
import { GCSE_TEMPLATES } from './quiz-templates-gcse.js';
import { ALEVEL_TEMPLATES } from './quiz-templates-alevel.js';
import { UNIVERSITY_TEMPLATES } from './quiz-templates-university.js';
import { CONCEPT_ITEMS } from './quiz-templates-concepts.js';

export const LEVELS = Object.freeze(['ks3', 'gcse-foundation', 'gcse-higher', 'a-level', 'university']);

export const TOPICS = Object.freeze({
  ks3: Object.freeze(['motion', 'forces', 'energy', 'ratio']),
  'gcse-foundation': Object.freeze(['motion', 'forces', 'energy', 'rocket']),
  'gcse-higher': Object.freeze(['motion', 'forces', 'energy', 'orbits']),
  'a-level': Object.freeze(['mechanics', 'orbits', 'rocket', 'atmosphere']),
  university: Object.freeze(['propulsion', 'orbits', 'atmosphere', 'stability']),
});

export const ALL_TOPICS = Object.freeze(
  Array.from(new Set(LEVELS.flatMap((level) => TOPICS[level])))
);

export const NUMERIC_TEMPLATES = Object.freeze([
  ...KS3_TEMPLATES,
  ...GCSE_TEMPLATES,
  ...ALEVEL_TEMPLATES,
  ...UNIVERSITY_TEMPLATES,
]);

export const CONCEPTS = Object.freeze(CONCEPT_ITEMS);

const byId = new Map();
for (const item of [...NUMERIC_TEMPLATES, ...CONCEPT_ITEMS]) byId.set(item.id, item);

export function itemById(id) {
  return byId.get(id) || null;
}

export function isNumericId(id) {
  return NUMERIC_TEMPLATES.some((item) => item.id === id);
}

export function isConceptId(id) {
  return CONCEPT_ITEMS.some((item) => item.id === id);
}

export function tagTopic(item, level) {
  const tag = item.tags.find((entry) => entry.level === level);
  return tag ? tag.topic : item.tags[0].topic;
}
