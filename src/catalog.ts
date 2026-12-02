import catalog from '../data/knowledge/catalog.json';

export const categories = [
  ['ingredient', '食材'], ['fish', '鱼类海鲜'], ['technique', '技法'],
  ['dish', '料理'], ['term', '术语'], ['origin', '旬与产地'],
] as const;

export type Entry = typeof catalog.entries[number];
export const entries = catalog.entries;
export const entryById = new Map(entries.map(entry => [entry.id, entry]));
export const sourceById = new Map(catalog.sources.map(source => [source.id, source]));
export const titleForCategory = (id: string) => categories.find(([key]) => key === id)?.[1] ?? id;
export const normalize = (text: string) => text.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '');
const searchable = (entry: Entry) => [entry.name, entry.japanese, ...entry.aliases].map(normalize);

export function searchEntries(query: string, category: string) {
  const keyword = normalize(query);
  return entries.filter(entry => (
    (!category || entry.category === category) &&
    (!keyword || searchable(entry).some(form => form.includes(keyword)))
  ));
}

export function matchMenuLine(line: string) {
  const name = normalize(line);
  const scored = entries.map(entry => ({
    entry,
    score: Math.max(0, ...searchable(entry).filter(form => name.includes(form)).map(form => form.length)),
  }));
  const best = Math.max(0, ...scored.map(candidate => candidate.score));
  return best ? scored.filter(candidate => candidate.score === best).map(candidate => candidate.entry) : [];
}
