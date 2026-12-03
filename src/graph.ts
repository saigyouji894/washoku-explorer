import { entryById, relations, type Relation } from './catalog';

export const relationKinds = {
  ingredient: ['用料', '用于'], technique: ['做法', '用于'],
  dish: ['典型料理', '相关食材'], pairing: ['搭配', '搭配'],
  group: ['归类', '包括'], origin: ['产地或传承地', '当地相关'],
  season: ['当季', '适用鱼种'], confused: ['辨别', '辨别'],
} as const;
type Kind = keyof typeof relationKinds;
type Step = { from: string; to: string; edge: Relation; reverse: boolean };
type Path = { steps: Step[]; score: number };
type Candidate = { id: string; score: number; paths: Path[] };
const weights: Record<Kind, number> = {
  ingredient: 1, technique: 1, dish: 1, pairing: 0.8, group: 0.9, origin: 0.85, season: 0.85, confused: 0.8,
};
const adjacent = new Map<string, Step[]>();
for (const edge of relations) {
  const outgoing = adjacent.get(edge.from) ?? [];
  const incoming = adjacent.get(edge.to) ?? [];
  outgoing.push({ from: edge.from, to: edge.to, edge, reverse: false });
  incoming.push({ from: edge.to, to: edge.from, edge, reverse: true });
  adjacent.set(edge.from, outgoing);
  adjacent.set(edge.to, incoming);
}
export const stepName = (step: Step) => relationKinds[step.edge.type as Kind][Number(step.reverse)];
const intentions = [
  { pattern: /怎么做|做法|怎麼做|作り方|調理/u, name: '看用法', kinds: ['technique', 'dish'] },
  { pattern: /区别|區別|違い|差别|比较/u, name: '看区别', kinds: ['confused', 'group'] },
  { pattern: /哪里产|哪裡產|产地|哪儿产|産地|哪里/u, name: '看产地', kinds: ['origin'] },
  { pattern: /当季|季节|何时|何時|旬/u, name: '看当季', kinds: ['season', 'origin'] },
];
export const intentFor = (text: string) => intentions.find(intent => intent.pattern.test(text));
const places = [
  [/大陆|中国/u, '中国大陆'], [/东京|東京|伊豆/u, '东京'], [/千叶|千葉|房总|房総/u, '千叶'],
  [/北海道|札幌|函馆|函館/u, '北海道'], [/大分|关鲹|関あじ/u, '大分'],
  [/京都/u, '京都'], [/大阪/u, '大阪'],
] as const;

export function rankRelations(seeds: string[], query: string, total = 8) {
  const roots = new Set(seeds);
  const intent = intentFor(query);
  const place = places.find(([pattern]) => pattern.test(query))?.[1];
  const candidates = new Map<string, Candidate>();
  for (const root of roots) {
    const strongest = new Map<string, Path>();
    function visit(steps: Step[]) {
      const next = steps[steps.length - 1];
      if (roots.has(next.to)) return;
      const kind = next.edge.type as Kind;
      const intentWeight = intent?.kinds.includes(kind) ? 1.35 : 1;
      const placeWeight = place && next.edge.region.includes(place) ? 1.15 : 1;
      const confidence = Math.min(...steps.map(step => weights[step.edge.type as Kind] *
        (step.edge.kind === 'inference' ? 0.9 : 1)));
      const score = confidence * intentWeight * placeWeight * (steps.length === 2 ? 0.55 : 1);
      if ((strongest.get(next.to)?.score ?? 0) < score) strongest.set(next.to, { steps, score });
    }
    for (const first of adjacent.get(root) ?? []) {
      visit([first]);
      for (const second of adjacent.get(first.to) ?? []) visit([first, second]);
    }
    for (const [id, path] of strongest) {
      const candidate = candidates.get(id) ?? { id, score: 0, paths: [] };
      candidate.score += path.score;
      candidate.paths.push(path);
      candidates.set(id, candidate);
    }
  }
  const count = new Map<string, number>();
  return [...candidates.values()]
    .sort((a, b) => b.score - a.score || b.paths.length - a.paths.length || a.id.localeCompare(b.id))
    .filter(candidate => {
      const kind = entryById.get(candidate.id)?.category;
      if (!kind || (count.get(kind) ?? 0) >= 3) return false;
      count.set(kind, (count.get(kind) ?? 0) + 1);
      return true;
    }).slice(0, total);
}

export function sharedPaths(seeds: string[]) {
  if (seeds.length < 2) return [];
  const first = seeds[0];
  return seeds.slice(1).flatMap(end => (adjacent.get(first) ?? []).flatMap(step =>
    step.to === end ? [[step]] : (adjacent.get(step.to) ?? []).filter(next => next.to === end)
      .map(next => [step, next])))
    .sort((left, right) => Number(right[0].edge.type === 'group') - Number(left[0].edge.type === 'group'))
    .slice(0, 3);
}

export function compareChoices(id: string) {
  return (adjacent.get(id) ?? []).filter(step => step.edge.type === 'confused').map(step => step.to);
}
