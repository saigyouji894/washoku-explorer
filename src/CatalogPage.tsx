import { Fragment,useState } from 'react';
import { categories,entryById,findConcepts,fishAlias,searchEntries,sourceById,titleForCategory,type Entry } from './catalog';
import { compareChoices,intentFor,rankRelations,sharedPaths,stepName } from './graph';

type Step = ReturnType<typeof sharedPaths>[number][number];
type Query = {query:string; id?:string};

function Sources({ids}: {ids:string[]}) {
  return <ul className="source-list">{[...new Set(ids)].map(id => {
    const source=sourceById.get(id);
    return source && <li key={id}>
      <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a>
      <small>{[source.locator,source.region,'核实于 '+source.verified].filter(Boolean).join(' · ')}</small>
    </li>;
  })}</ul>;
}

function Path({steps,onOpen,showPath=true}: {steps:Step[];onOpen:(id:string)=>void;showPath?:boolean}) {
  return <div className="evidence-path">
    {showPath && <p className="path-label">
      <button type="button" className="text-link" onClick={()=>onOpen(steps[0].from)}>{entryById.get(steps[0].from)?.name}</button>
      {steps.map(step=><Fragment key={step.to}>
        <span aria-hidden="true"> → </span><button type="button" className="text-link" onClick={()=>onOpen(step.to)}>{entryById.get(step.to)?.name}</button>
      </Fragment>)}
    </p>}
    <details>
      <summary>{steps.length>1?'关联线索与出处':showPath?stepName(steps[0])+'与出处':'查看出处'}</summary>
      {steps.map(step=><div key={step.to} className="path-basis">
        <p>{step.edge.basis}</p>
        <Sources ids={step.edge.sources}/>
      </div>)}
    </details>
  </div>;
}

function facts(entry:Entry,onOpen:(id:string)=>void) {
  const details: {label:string;value:React.ReactNode}[] = [];
  if (entry.japanese) details.push({label:'日文名',value:<span lang="ja">{entry.japanese}</span>});
  const alternative=entry.aliases.filter(alias=>alias!==entry.name && alias!==entry.japanese);
  if(alternative.length)details.push({label:'别名',value:alternative.slice(0,4).join('、')});
  const binomial=[...entry.statements.map(claim=>claim.text),entry.summary].map(text=>text.match(/(?:学名(?:是|为)?)[：:\s]*([A-Z][a-z]+\s+[a-z]+)/u)?.[1]).find(Boolean);
  if(binomial)details.push({label:'学名',value:<i lang="la">{binomial}</i>});
  const related=rankRelations([entry.id],'',20).filter(item=>item.paths.some(path=>path.steps.length===1 && (
    entry.category==='dish' ? ['ingredient','technique','origin'].includes(path.steps[0].edge.type) :
      ['technique','dish','pairing','origin'].includes(path.steps[0].edge.type))));
  const field = entry.category==='dish'?'食材与做法':entry.category==='technique'?'搭配与用法':'相关用法';
  if(related.length && !entry.menuChoices?.length)details.push({label:field,value:related.slice(0,3).map((item,index)=><Fragment key={item.id}>
    {index>0?'、':''}<button type="button" className="text-link" onClick={()=>onOpen(item.id)}>{entryById.get(item.id)?.name}</button>
  </Fragment>)});
  return details;
}

export function Catalog({initial,onBack,pin,onPin}: {initial:Query;onBack?:()=>void;pin:string;onPin:(id:string)=>void}) {
  const [location,setLocation]=useState(initial);
  const [trail,setTrail]=useState<Query[]>([]);
  const [compare,setCompare]=useState('');
  const [category,setCategory]=useState('');
  const [limit,setLimit]=useState(18);
  const query=location.query;
  const matches = findConcepts(query);
  const direct = matches.flatMap(concept=>concept.candidateIds.length===1 ? concept.candidateIds : []);
  const search = searchEntries(query,'');
  const entry = location.id
    ? entryById.get(location.id)
    : direct.length ? entryById.get(direct[0]) : matches.some(concept=>concept.candidateIds.length>1) ? undefined : search[0];
  const seeds = [...new Set([pin,...(direct.length?direct:entry?[entry.id]:[])].filter(Boolean))];
  const intent = intentFor(query);
  const ranked = rankRelations(seeds,query);
  const paths = sharedPaths(seeds);
  const lead = intent && ranked.find(result => result.paths.some(path =>
    intent.kinds.includes(path.steps.at(-1)?.edge.type ?? '')));
  const leadPath = lead && intent && lead.paths.find(path => intent.kinds.includes(path.steps.at(-1)?.edge.type ?? ''));
  const candidates=entry ? compareChoices(entry.id).flatMap(id=>entryById.get(id) ?? []) : [];
  const contrasted=candidates.find(item=>item.id===compare);
  const factRows=entry ? facts(entry,open) : [];
  const claims=entry?.statements.filter(claim=>claim.text.trim() && claim.text.trim()!==entry.summary.trim()) ?? [];
  const choices=entry?.menuChoices?.flatMap(id=>entryById.get(id) ?? []) ?? [];
  const choiceIds=new Set(choices.map(item=>item.id));
  const related=seeds.length>1 ? ranked : ranked.filter(item=>!choiceIds.has(item.id));
  const index=category ? searchEntries('',category) : [];

  function open(id:string) {
    if(location.id===id)return;
    setTrail(history=>[...history,location]);setCompare('');
    setLocation({id,query:entryById.get(id)?.name ?? ''});
    requestAnimationFrame(()=>document.getElementById('entry-title')?.focus());
  }
  function back() {
    const previous=trail.at(-1);
    if(!previous)return;
    setLocation(previous);setCompare('');setTrail(history=>history.slice(0,-1));
    requestAnimationFrame(()=>document.getElementById('entry-title')?.focus());
  }

  return <article className="encyclopedia" aria-label="日料百科">
    <div className="return-links">
      {onBack && <button type="button" className="quiet-link" onClick={onBack}>‹ 返回菜单</button>}
      {!!trail.length && <button type="button" className="quiet-link" onClick={back}>‹ 上一个词条</button>}
    </div>
    {entry ? <>
      <header className="entry-head">
        <div><p className="entry-category">{titleForCategory(entry.category)}</p>
          <h1 id="entry-title" tabIndex={-1}>{entry.name} {entry.japanese && entry.japanese!==entry.name && <small lang="ja">{entry.japanese}</small>}</h1></div>
        <button className="quiet-link" type="button" aria-pressed={pin===entry.id} onClick={()=>onPin(pin===entry.id?'':entry.id)}>
          {pin===entry.id?'取消固定':'固定词条'}</button>
      </header>
      {direct.length>1 && <p className="lead">「{direct.map(id=>entryById.get(id)?.name).filter(Boolean).join('」与「')}」的关联</p>}
      {paths[0] && direct.length>1 && <p className="lead">{paths[0].map(step=>step.edge.basis).join(' ')}</p>}
      {leadPath && direct.length<2 && <>
        <p className="lead">{leadPath.steps.map(step=>step.edge.basis).join(' ')}</p>
        <Sources ids={leadPath.steps.flatMap(step=>step.edge.sources)}/>
      </>}
      <p className="lead">{entry.summary}</p>
      {choices.length>0 && <section className="menu-choices" aria-label="菜单上的部位">
        <h2>菜单上的部位</h2>
        <dl>{choices.map(item=><div key={item.id}>
          <dt><button type="button" className="text-link" onClick={()=>open(item.id)}>{item.name}</button></dt>
          <dd>{item.summary}</dd>
        </div>)}</dl>
      </section>}
      {factRows.length>0 && <dl className="entry-facts">
        {factRows.map(item=><div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
      </dl>}
      {claims.length>0 && <section className="entry-section">
        <h2>用法与说明</h2>
        {claims.map(claim=><div key={claim.text} className="claim">
          <p>{claim.text}</p>
          {claim.kind==='inference' && <small>{claim.region==='点菜提示'?'点菜建议':'阅读提示'}</small>}
        </div>)}
      </section>}
      {(related.length>0||paths.length>0) && <section className="entry-section">
        <h2>{seeds.length>1?'共同线索':'相关知识'}</h2>
        {paths.map(steps=><Path key={steps.map(step=>step.from+step.to).join('/')} steps={steps} onOpen={open}/>)}
        {related.map(result=>{
          const neighbor=entryById.get(result.id);
          if(!neighbor)return null;
          const straight=result.paths.length===1 && result.paths[0].steps.length===1;
          return <div className="entry-relation" key={result.id}>
            <button type="button" className="text-link" onClick={()=>open(neighbor.id)}>{neighbor.name}</button>
            <p className="relation-intro">{neighbor.summary}</p>
            {result.paths.map(path=><Path key={path.steps[0].from} steps={path.steps} onOpen={open} showPath={!straight}/>)}
          </div>;
        })}
      </section>}
      {candidates.length>0 && <section className="entry-section"><h2>相近词条</h2>
        <div className="related-links">{candidates.map(item=><button type="button" className="text-link" key={item.id}
          onClick={()=>setCompare(compare===item.id?'':item.id)}>对比{item.name}</button>)}</div>
        {contrasted && <div className="comparison">{[entry,contrasted].map(item=><div key={item.id}>
          <h3>{item.name} <small lang="ja">{item.japanese}</small></h3><p>{item.summary}</p></div>)}</div>}
      </section>}
      <section className="entry-section"><h2>出处</h2><Sources ids={entry.statements.flatMap(claim=>claim.sources)}/></section>
    </> : <>
      <h1 id="entry-title" tabIndex={-1}>{query}</h1>
      {matches.some(concept=>fishAlias.has(concept.term)) && <p className="lead">日文寿司菜单里的「アジ」常指真鲹。「鲹」也可用于其他鲹类，可以从下面的词条继续了解。</p>}
      {!search.length && <p className="muted">百科还没有收录这个名称。可以换别名、日文名或查其中的食材。</p>}
    </>}
    {!entry && search.map(item=><section className="entry-section" key={item.id}>
      <h2><button type="button" className="text-link" onClick={()=>open(item.id)}>{item.name} <small lang="ja">{item.japanese}</small></button></h2>
      <p>{item.summary}</p><Sources ids={item.statements.flatMap(claim=>claim.sources)}/>
    </section>)}
    <details className="entry-section entry-index">
      <summary>按类别浏览词条</summary>
      <label>类别<select value={category} onChange={event=>{setCategory(event.target.value);setLimit(18);}}>
        <option value="">选择类别</option>
        {categories.map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      {index.length>0 && <ul>{index.slice(0,limit).map(item=><li key={item.id}>
        <button type="button" className="text-link" onClick={()=>open(item.id)}>{item.name}</button>
      </li>)}</ul>}
      {index.length>limit && <button type="button" className="quiet-link" onClick={()=>setLimit(previous=>previous+18)}>查看更多</button>}
    </details>
  </article>;
}
