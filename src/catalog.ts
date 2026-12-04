import catalog from '../data/knowledge/catalog.json';

export const categories = [
  ['ingredient', '食材'], ['fish', '鱼类海鲜'], ['technique', '技法'],
  ['dish', '料理'], ['term', '术语'], ['origin', '旬与产地'],
] as const;

export type Entry = typeof catalog.entries[number];
export type Relation = typeof catalog.relations[number];
export type Concept = { term: string; candidateIds: string[] };
export const entries = catalog.entries;
export const relations = catalog.relations;
export const entryById = new Map(entries.map(entry => [entry.id, entry]));
export const sourceById = new Map(catalog.sources.map(source => [source.id, source]));
export const titleForCategory = (id: string) => categories.find(([key]) => key === id)?.[1] ?? id;
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const names = new Map<string, string[]>();
const entryForms = new Map<string, string[]>();
for (const entry of entries) {
  const forms = [...new Set([entry.name, entry.japanese, ...entry.aliases].map(normalize).filter(Boolean))];
  entryForms.set(entry.id, forms);
  for (const name of forms) {
    const ids = names.get(name) ?? [];
    names.set(name, [...ids, entry.id]);
  }
}
export const fishAlias = new Set(['鲹', '鯵', 'アジ', 'あじ']);
for (const alias of fishAlias) names.set(alias, ['maaji', 'meaji']);
const vocabulary = [...names].sort(([left], [right]) => right.length - left.length);

export function findConcepts(text: string): Concept[] {
  const normalized = normalize(text);
  const occupied = new Uint8Array(normalized.length);
  const matches: (Concept & { start: number })[] = [];
  for (const [term, ids] of vocabulary) {
    if (term.length < 2 && normalized !== term && !fishAlias.has(term) && term !== '炙') continue;
    for (let start = normalized.indexOf(term); start !== -1; start = normalized.indexOf(term, start + term.length)) {
      if (term === '大腩' && /(?:[牛豬猪]肉?|牛腩)$/u.test(normalized.slice(0,start))) continue;
      if (occupied.subarray(start, start + term.length).some(Boolean)) continue;
      if (fishAlias.has(term) && matches.some(match =>
        match.candidateIds.some(id => (names.get(term) ?? []).includes(id)))) continue;
      occupied.fill(1, start, start + term.length);
      matches.push({ start, term, candidateIds: names.get(term) ?? ids });
    }
  }
  return matches.sort((left, right) => left.start - right.start)
    .map(({ term, candidateIds }) => ({ term, candidateIds }));
}

export function searchEntries(query: string, category: string) {
  const keyword = normalize(query);
  const filtered = category ? entries.filter(entry => entry.category === category) : entries;
  if (!keyword) return filtered;

  const ids = new Set(findConcepts(query).flatMap(concept => concept.candidateIds));
  return filtered.flatMap(entry => {
    const forms = entryForms.get(entry.id) ?? [];
    const score = forms.includes(keyword) ? 3 : ids.has(entry.id) ? 2 : forms.some(form => form.includes(keyword)) ? 1 : 0;
    return score ? [{ entry, score }] : [];
  }).sort((left, right) => right.score - left.score).map(result => result.entry);
}
