import { entryById, findConcepts, fishAlias, type Entry } from './catalog';

export type OpenKnowledge = (query: string, id?: string) => void;
const priority = { technique:0, fish:1, ingredient:2, dish:3, term:4, origin:5 };
const firstSentence = (text: string) => text.split(/[。！？]/u)[0] + '。';

export function dishConcepts(name: string) {
  return findConcepts(name).map(concept => ({
    term:concept.term,
    entries:concept.candidateIds.flatMap(id => entryById.get(id) ?? []),
  })).filter(concept => concept.entries.length);
}

export function guideFor(name: string) {
  const concepts = dishConcepts(name);
  const uncertain = concepts.find(concept => concept.entries.length > 1);
  if (uncertain) return fishAlias.has(uncertain.term)
    ? '寿司菜单里的「アジ」常指真鲹。「鲹」也可用于其他鲹类。'
    : '「'+uncertain.term+'」可能指'+uncertain.entries.map(entry => entry.name).join('、')+'。';
  const entries = concepts.flatMap(concept => concept.entries).sort((a,b) =>
    (priority[a.category as keyof typeof priority] ?? 9) - (priority[b.category as keyof typeof priority] ?? 9));
  const entry = entries[0];
  if (!entry) return '';
  const statement = entry.statements.find(claim => claim.kind === 'fact')?.text;
  return firstSentence(entry.summary || statement || '');
}

export function DishGuide({ name, onKnowledge }: { name:string; onKnowledge:OpenKnowledge }) {
  const concepts = dishConcepts(name);
  if (!concepts.length) return <p className="muted">暂未查到这道菜名里的食材或做法。</p>;
  const seen = new Set<string>();
  return <div className="dish-guide">
    {concepts.map(concept => <div key={concept.term}>
      {concept.entries.length > 1 && <p className="muted">{fishAlias.has(concept.term)
        ? '寿司菜单里的「アジ」常指真鲹。「鲹」也可用于其他鲹类。'
        : '「'+concept.term+'」有几种常见用法。'}</p>}
      {concept.entries.filter(entry => {
        if (seen.has(entry.id)) return false;
        seen.add(entry.id);
        return true;
      }).map((entry: Entry) => <p className="guide-fact" key={entry.id}>
        <button type="button" className="text-link" onClick={() => onKnowledge(entry.name,entry.id)}>{entry.name}</button>
        <span>{firstSentence(entry.summary)}</span>
      </p>)}
    </div>)}
    {seen.size > 1 && <button type="button" className="text-link" onClick={() => onKnowledge(
      concepts.flatMap(concept => concept.entries.length === 1 ? concept.entries[0].name : []).join('＋') || concepts[0].term
    )}>查看这些食材和做法的关系</button>}
  </div>;
}
