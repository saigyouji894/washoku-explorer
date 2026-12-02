import { Fragment, useState } from 'react';
import { categories, entryById, findConcepts, searchEntries, sourceById, titleForCategory, type Entry } from './catalog';
import { compareChoices, intentFor, rankRelations, sharedPaths, stepName } from './graph';

type Props = { selected: string; onSelect: (id: string) => void };
type Step = ReturnType<typeof sharedPaths>[number][number];

function Sources({ ids }: { ids: string[] }) {
  return <ul className="sources">{[...new Set(ids)].map(id => {
    const source = sourceById.get(id);
    return source && <li key={id}>
      <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a>
      <span>{source.locator} · {source.region} · 核实于 {source.verified}</span>
    </li>;
  })}</ul>;
}

function RelationPath({ steps, onSelect }: { steps: Step[]; onSelect: Props['onSelect'] }) {
  return <div className="relation-path">
    <div className="path-names">
      <button type="button" className="text-button" onClick={() => onSelect(steps[0].from)}>
        {entryById.get(steps[0].from)?.name}
      </button>
      {steps.map(step => <Fragment key={step.to}>
        <span aria-hidden="true"> → </span>
        <button type="button" className="text-button" onClick={() => onSelect(step.to)}>{entryById.get(step.to)?.name}</button>
      </Fragment>)}
    </div>
    <details>
      <summary>{steps.length > 1 ? '关联线索与出处' : stepName(steps[0]) + ' · 出处'}</summary>
      {steps.map(step => <div className="path-evidence" key={step.to}>
        <p>{entryById.get(step.from)?.name} → {entryById.get(step.to)?.name} · {stepName(step)}</p>
        <p className="muted small">{step.edge.basis} {step.edge.kind === 'inference' ? '（资料对照）' : ''}</p>
        <Sources ids={step.edge.sources} />
      </div>)}
    </details>
  </div>;
}

function EntryDetail({ entry }: { entry: Entry }) {
  return <>
    <span className="eyebrow">{titleForCategory(entry.category)}</span>
    <h2>{entry.name} <span lang="ja">{entry.japanese}</span></h2>
    <p className="lead">{entry.summary}</p>
    <ul className="claim-list">{entry.statements.filter(claim => claim.text !== entry.summary).map(claim => <li key={claim.text}>
      <span className="claim-tag">{claim.kind === 'fact' ? '资料事实' : '阅读提示'} · {claim.region}</span>
      <span>{claim.text}</span>
    </li>)}</ul>
    {entry.aliases.length > 0 && <p className="muted small">别名或菜单写法 · {entry.aliases.slice(0, 5).join('、')}</p>}
    <h3>出处</h3>
    <Sources ids={entry.statements.flatMap(claim => claim.sources)} />
  </>;
}

function Compare({ first, second }: { first: Entry; second: Entry }) {
  return <div className="comparison" aria-label="词条比较">
    {[first, second].map(entry => <div key={entry.id}>
      <h3>{entry.name} <span lang="ja">{entry.japanese}</span></h3>
      <p>{entry.summary}</p>
      <p className="muted small">{entry.statements.find(claim => claim.kind === 'fact')?.region}</p>
    </div>)}
  </div>;
}

export function Catalog({ selected, onSelect, initialQuery }: Props & { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState('');
  const pageSize = 24;
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [pinned, setPinned] = useState('');
  const [compared, setCompared] = useState('');
  const [trail, setTrail] = useState<{ id: string; query: string }[]>([]);
  const concepts = findConcepts(query);
  const exact = concepts.flatMap(concept => concept.candidateIds.length === 1 ? concept.candidateIds : []);
  const ambiguous = concepts.filter(concept => concept.candidateIds.length > 1);
  const list = searchEntries(query, category);
  const center = exact[0] ?? selected;
  const entry = entryById.get(center);
  const pinnedEntry = entryById.get(pinned);
  const peers = entry ? compareChoices(entry.id) : [];
  const compare = peers.includes(compared) ? entryById.get(compared) : undefined;
  const seeds = [...new Set([pinned, ...(exact.length ? exact : [center])].filter(Boolean))];
  const candidates = rankRelations(seeds, query);
  const common = sharedPaths(seeds);
  const showDetails = !query.trim() || !!exact.length || (!ambiguous.length && list.some(item => item.id === selected));

  function go(id: string) {
    if (id !== center || query) setTrail(items => [...items, { id: center, query }]);
    setQuery('');
    setVisibleCount(pageSize);
    setCompared('');
    onSelect(id);
  }

  function back() {
    const previous = trail.at(-1);
    if (!previous) return;
    setTrail(trail.slice(0, -1));
    setQuery(previous.query);
    setVisibleCount(pageSize);
    setCompared('');
    onSelect(previous.id);
  }

  return <>
    <div className="page-heading"><h1>日料百科</h1><p>从菜名或食材出发，沿着做法、料理和产地继续查。</p></div>
    <div className="catalog-layout">
      <section className="catalog-list panel" aria-label="百科列表">
        <label className="field-label" htmlFor="knowledge-search">查找词条</label>
        <input id="knowledge-search" type="search" value={query} placeholder="真鲹怎么做、真鲹＋醋渍"
          onChange={event => { setQuery(event.target.value); setVisibleCount(pageSize); setCompared(''); }} />
        {pinnedEntry && <button type="button" className="chip pinned" onClick={() => setPinned('')}>已固定 {pinnedEntry.name} · 取消</button>}
        <div className="categories" aria-label="词条分类">
          <button type="button" className={category ? 'chip' : 'chip active'} aria-pressed={!category} onClick={() => { setCategory(''); setVisibleCount(pageSize); }}>全部</button>
          {categories.map(([id,label]) => <button type="button" key={id} className={category === id ? 'chip active' : 'chip'}
            aria-pressed={category === id} onClick={() => { setCategory(id); setVisibleCount(pageSize); }}>{label}</button>)}
        </div>
        {ambiguous.map(concept => <p className="status small" key={concept.term}>
          「{concept.term}」有多个候选。请打开词条核对名称和鱼种。
        </p>)}
        {list.length ? <>
          <p className="small muted catalog-count" aria-live="polite">{list.length} 个词条</p>
          <div className="entry-list">{list.slice(0, visibleCount).map(item => <button type="button" className="entry-button"
          aria-pressed={showDetails && center === item.id} key={item.id} onClick={() => go(item.id)}>
          <span>{item.name}<small lang="ja">{item.japanese}</small></span>
          <span className="entry-kind">{titleForCategory(item.category)}</span>
        </button>)}</div>
          {list.length > visibleCount && <div className="related"><button type="button" className="chip"
            onClick={() => setVisibleCount(count => count + pageSize)}>再看 {Math.min(pageSize, list.length - visibleCount)} 个</button></div>}
        </> : <p className="empty">没有找到词条。可以试试日文原名或别名。</p>}
      </section>
      {entry && showDetails && <article className="panel detail" aria-label="词条详情">
        <div className="detail-actions">
          {trail.length > 0 && <button type="button" className="text-button" onClick={back}>← 返回 {entryById.get(trail.at(-1)?.id ?? '')?.name}</button>}
          <button type="button" className="chip" aria-pressed={pinned === entry.id}
            onClick={() => setPinned(pinned === entry.id ? '' : entry.id)}>{pinned === entry.id ? '取消固定' : '固定词条'}</button>
        </div>
        <EntryDetail entry={entry} />
        {peers.length > 0 && <>
          <h3>相近词条</h3>
          <div className="related">{peers.map(id => <button className="chip" type="button" key={id}
            aria-pressed={compared === id} onClick={() => setCompared(compared === id ? '' : id)}>对比{entryById.get(id)?.name}</button>)}</div>
          {compare && <Compare first={entry} second={compare} />}
        </>}
      </article>}
      {showDetails && <section className="panel connections" aria-label="知识关系">
        <h2>{seeds.length > 1 ? '共同线索' : '知识关系'}</h2>
        {intentFor(query) && <p className="muted small">{intentFor(query)?.name} · 相关关系优先</p>}
        {common.map(steps => <RelationPath steps={steps} onSelect={go} key={steps.map(s => s.from + s.to).join('/')} />)}
        {candidates.map(candidate => <div className="connection" key={candidate.id}>
          <button type="button" className="connection-title" onClick={() => go(candidate.id)}>{entryById.get(candidate.id)?.name}<span aria-hidden="true">↗</span></button>
          {candidate.paths.length > 1 && <span className="muted small">连接 {candidate.paths.length} 个查询词</span>}
          {candidate.paths.map(path => <RelationPath steps={path.steps} onSelect={go} key={path.steps[0].from} />)}
        </div>)}
        {!candidates.length && <p className="empty">这个词条的关系仍在整理。</p>}
      </section>}
    </div>
  </>;
}
