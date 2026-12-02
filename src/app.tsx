import { useEffect, useState } from 'react';
import { categories, entryById, searchEntries, sourceById, titleForCategory, type Entry } from './catalog';
import { parseMenu, type MenuAnalysis, type MenuDraft, type MenuRecord, type MenuRow, type Price } from './menus';
import { listRecords, removeRecord, saveRecord } from './storage';

type View = 'menu' | 'catalog' | 'history';
const tabs: [View,string][] = [['menu','读菜单'],['catalog','日料百科'],['history','本机记录']];
const number = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const date = new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'short'});
type PickEntry = (id: string) => void;

function makeRecordId() {
  return [...crypto.getRandomValues(new Uint32Array(4))].map(value => value.toString(16).padStart(8, '0')).join('');
}

function SourceLinks({ entry }: {entry: Entry}) {
  const ids = new Set(entry.statements.flatMap(statement => statement.sources));
  return <ul className="sources">{[...ids].map(id => {
    const source = sourceById.get(id);
    return source && <li key={id}>
      <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a>
      <span>{source.locator} · 核实于 {source.verified}</span>
    </li>;
  })}</ul>;
}

function Catalog({ selected, onSelect }: {selected: string; onSelect: PickEntry}) {
  const [query,setQuery] = useState('');
  const [category,setCategory] = useState('');
  const found = searchEntries(query,category);
  const entry = entryById.get(selected);
  return <>
    <div className="page-heading"><h1>日料百科</h1><p>按中日文菜名、食材和做法查词条。</p></div>
    <div className="catalog-layout">
      <section className="catalog-list panel" aria-label="百科列表">
        <label className="field-label" htmlFor="knowledge-search">查找词条</label>
        <input id="knowledge-search" type="search" value={query} placeholder="如 真鲹、マアジ、醋渍"
          onChange={event => setQuery(event.target.value)} />
        <div className="categories" aria-label="词条分类">
          <button type="button" className={category ? 'chip' : 'chip active'} aria-pressed={!category} onClick={() => setCategory('')}>全部</button>
          {categories.map(([id,label]) => <button type="button" key={id} className={category === id ? 'chip active' : 'chip'}
            aria-pressed={category === id} onClick={() => setCategory(id)}>{label}</button>)}
        </div>
        {found.length ? <div className="entry-list">{found.map(item => <button type="button" className="entry-button"
          aria-pressed={selected === item.id} key={item.id} onClick={() => onSelect(item.id)}>
          <span>{item.name}<small lang="ja">{item.japanese}</small></span>
          <span className="entry-kind">{titleForCategory(item.category)}</span>
        </button>)}</div> : <p className="empty">没有找到词条。可以试试日文原名或别名。</p>}
      </section>
      {entry && <article className="panel detail" aria-label="词条详情">
        <span className="eyebrow">{titleForCategory(entry.category)}</span>
        <h2>{entry.name} <span lang="ja">{entry.japanese}</span></h2>
        <p className="lead">{entry.summary}</p>
        <ul className="claim-list">{entry.statements.map(claim => <li key={claim.text}>
          <span className="claim-tag">{claim.kind === 'fact' ? '资料事实' : '阅读提示'} · {claim.region}</span>
          <span>{claim.text}</span>
        </li>)}</ul>
        <h3>出处</h3>
        <SourceLinks entry={entry} />
        <div className="related">{entry.related.map(id => <button className="chip" type="button" key={id}
          onClick={() => onSelect(id)}>{entryById.get(id)?.name}</button>)}</div>
      </article>}
    </div>
  </>;
}

function PriceNote({ price, budget }: {price: Price; budget: number | null}) {
  const unitPrice = price.unit && price.count && price.currency
    ? number.format(price.amount/price.count) + ' ' + price.currency + '/' + price.unit : null;
  const budgetText = price.currency === '元' && budget !== null
    ? (price.amount <= budget ? '这一份在你的预算内。' : '这一份超出你的预算。') : '';
  return <p className="price-note">
    {price.set ? '整套' : '标价'} <strong>{number.format(price.amount)} {price.currency ?? '（币种待核对）'}</strong>
    {unitPrice && <span> · {unitPrice}</span>}
    {!price.set && !price.unit && <span> · 计价单位待核对</span>}
    {price.canOrderOne !== null && <span>{price.canOrderOne ? ' · 可单点' : ' · 菜单注明不可单点'}</span>}
    {budgetText && <span className="budget-note">{budgetText}</span>}
  </p>;
}

function Results({ rows, budget, onEntry }: {rows: MenuRow[]; budget: number|null; onEntry: PickEntry}) {
  return <ol className="results-list">{rows.map((row,index) => {
    const matched = row.entryIds.flatMap(id => entryById.get(id) ?? []);
    const item = matched.length === 1 ? matched[0] : null;
    return <li key={index}>
      <h3>{row.raw}</h3>
      {item && <><p>{item.summary}</p><button type="button" className="text-button" onClick={() => onEntry(item.id)}>查看{item.name}与出处</button></>}
      {matched.length > 1 && <div><p>有多个候选，请结合菜单核对。</p><div className="related">
        {matched.map(entry => <button className="chip" type="button" key={entry.id} onClick={() => onEntry(entry.id)}>{entry.name}</button>)}
      </div></div>}
      {!matched.length && <p className="muted">百科暂未找到这个菜名。保留原文供核对。</p>}
      {row.price ? <PriceNote price={row.price} budget={budget} /> : <p className="muted small">本行未见可确认的标价。</p>}
    </li>;
  })}</ol>;
}

function Menu({ onEntry }: {onEntry: PickEntry}) {
  const [text,setText] = useState('');
  const [photo,setPhoto] = useState('');
  const [photoUrl,setPhotoUrl] = useState('');
  const [before,setBefore] = useState('');
  const [reading,setReading] = useState(false);
  const [poster,setPoster] = useState(false);
  const [checked,setChecked] = useState(false);
  const [budget,setBudget] = useState('');
  const [notice,setNotice] = useState('');
  const [record,setRecord] = useState<MenuAnalysis|null>(null);
  const [saving,setSaving] = useState(false);
  const [saved,setSaved] = useState(false);
  const [savedDraft,setSavedDraft] = useState<MenuDraft|null>(null);
  const [savingDraft,setSavingDraft] = useState(false);
  const [draftError,setDraftError] = useState('');
  const draftIsCurrent = savedDraft?.text === text && savedDraft?.before === before;

  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);

  function editDraft(value: string) {
    setText(value);
    setDraftError('');
    setChecked(false);
    setRecord(null);
    setSaved(false);
  }

  async function selectPhoto(file: File) {
    setSavedDraft(null);
    setDraftError('');
    setRecord(null);
    setSaved(false);
    setChecked(false);
    setBefore('');
    setPhoto('');
    setPhotoUrl('');
    setPoster(false);
    setNotice('正在打开菜单图片…');
    if (file.type && !file.type.startsWith('image/')) {
      setNotice('请选择可打开的菜单图片。');
      return;
    }
    setReading(true);
    setText('');
    setPhoto(file.name);
    setPhotoUrl(URL.createObjectURL(file));
    try {
      setNotice('正在本机识别。首次使用需要加载识别资源。');
      const { recognizePhoto } = await import('./ocr');
      const draft = await recognizePhoto(file);
      setBefore(draft.text);
      setText(draft.text);
      setPoster(draft.poster);
      setNotice(draft.poster ? '检测到复杂海报，已生成待核对草稿。'
        : draft.text ? '草稿已生成。请核对菜名、金额和计价单位。'
        : '没有识别到文字。可换张清楚的照片，或粘贴菜单文字。');
    } catch {
      setNotice('图片识别暂不可用。可换一张图片，或对照原图输入菜单文字。');
    } finally {
      setReading(false);
    }
  }

  function resetPhoto() {
    setSavedDraft(null);
    setPhoto('');
    setPhotoUrl('');
    setBefore('');
    setPoster(false);
    setNotice('');
    editDraft('');
  }

  function analyze() {
    if (!text.trim() || (photo && !checked) || poster || reading) return;
    const id = makeRecordId();
    const rows = parseMenu(text);
    const amount = budget.trim() && Number.isFinite(Number(budget)) && Number(budget) >= 0 ? Number(budget) : null;
    setRecord({kind:'analysis',id,time:Date.now(),before:before || text,text,rows,budget:amount});
    setSaved(false);
    setNotice('');
  }

  async function saveDraft() {
    if (!photo || !text.trim() || reading || savingDraft || draftIsCurrent) return;
    const draft: MenuDraft = {
      kind:'draft', id:savedDraft?.id ?? makeRecordId(), time:Date.now(), before, text,
    };
    setDraftError('');
    setSavingDraft(true);
    try {
      await saveRecord(draft);
      setSavedDraft(draft);
    } catch {
      setDraftError('草稿保存失败，请重试。');
    } finally {
      setSavingDraft(false);
    }
  }

  async function save() {
    if (!record || saving) return;
    setSaving(true);
    try {
      await saveRecord(record);
      setSaved(true);
      setNotice('已保存到本机记录。');
    } catch {
      setNotice('保存失败。请检查浏览器的站点存储设置后重试。');
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="page-heading"><h1>读懂日料菜单</h1><p>选一张菜单照片，或粘贴菜名，查清食材、做法和标价。</p></div>
    <div className="menu-layout">
      <section className="panel workspace" aria-labelledby="menu-input-title">
        <h2 id="menu-input-title">菜单输入</h2>
        <div className="upload">
          <label htmlFor="photo-file" className={'button file-label' + (reading || savingDraft ? ' inactive' : '')}>选择菜单图片</label>
          <input id="photo-file" className="visually-hidden" type="file" accept="image/*" disabled={reading || savingDraft} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void selectPhoto(file);
          }} />
          <span>{photo ? photo : '选图后自动识别，照片留在本机。'}</span>
          {photo && <button type="button" className="text-button" disabled={reading || savingDraft} onClick={resetPhoto}>移除图片</button>}
        </div>
        {photoUrl && <details className="mobile-original"><summary>查看菜单原图</summary>
          <a href={photoUrl} target="_blank" rel="noreferrer" aria-label="放大查看原图"><img src={photoUrl} alt="所选菜单原图" /></a>
        </details>}
        <label className="field-label" htmlFor="menu-text">{poster ? '待核对草稿' : photo ? '识别草稿' : '粘贴或输入菜单文字'}</label>
        <textarea id="menu-text" value={text} placeholder="每行一道菜，例如 真鲹握寿司 16 元／贯" disabled={reading || savingDraft}
          onChange={event => editDraft(event.target.value)} />
        {photo && !reading && <div className="draft-actions">
          <button type="button" className="button secondary" onClick={() => void saveDraft()}
            disabled={!text.trim() || savingDraft || draftIsCurrent}>{savingDraft ? '保存中…' : draftIsCurrent ? '已保存草稿' : '保存草稿'}</button>
          <span className="muted small" aria-live="polite">{draftError || (draftIsCurrent ? '可在本机记录查看。' : '保存草稿文字。')}</span>
        </div>}
        {photo && !poster && <label className="check-label"><input type="checkbox" checked={checked} disabled={reading || !text.trim()}
          onChange={event => { setChecked(event.target.checked); if (!event.target.checked) setRecord(null); }} /> 我已对照原图</label>}
        {poster ? <p className="muted small">请按原图核对菜名、价格和日期。此草稿按识别顺序保留文字。</p> : <>
          <div className="analyze-row">
            <div><label className="field-label" htmlFor="budget">预算（元，可选）</label>
              <input type="number" min="0" step="0.01" inputMode="decimal" id="budget" placeholder="如 40" value={budget}
                onChange={event => {setBudget(event.target.value);setRecord(null);setSaved(false);}} /></div>
            <button className="button primary" type="button" onClick={analyze} disabled={reading || !text.trim() || (!!photo && !checked)}>解析菜单</button>
          </div>
        </>}
        {notice && <p className="status" role="status">{notice}</p>}
      </section>
      <aside className={photoUrl ? 'menu-aside photo-aside' : 'menu-aside'}>
        {photoUrl ? <section className="panel original"><h2>菜单原图</h2>
          <a href={photoUrl} target="_blank" rel="noreferrer" aria-label="放大查看原图"><img src={photoUrl} alt="所选菜单原图" /></a>
          <p className="muted small">点图片查看大图。</p></section> : <section className="feature" aria-labelledby="feature-title">
          <span className="eyebrow">鱼类海鲜</span>
          <p lang="ja" className="japanese-display">マアジ</p>
          <h2 id="feature-title">真鲹</h2>
          <p>从寿司配料到伊豆诸岛的产地记录，查一条好奇已久的鱼。</p>
          <button type="button" className="button quiet" onClick={() => onEntry('maaji')}>打开词条</button>
        </section>}
      </aside>
    </div>
    {record && <section className="panel result-panel" aria-labelledby="result-title">
      <div className="section-header"><h2 id="result-title">解析结果</h2>
        <button type="button" className="button secondary" disabled={saving || saved} onClick={() => void save()}>{saved ? '已保存' : '保存到本机'}</button></div>
      <Results rows={record.rows} budget={record.budget} onEntry={onEntry} />
      {before && <details><summary>识别原文</summary><pre>{before}</pre></details>}
    </section>}
  </>;
}

function History({ active, onEntry }: {active:boolean; onEntry:PickEntry}) {
  const [records,setRecords] = useState<MenuRecord[]>([]);
  const [opened,setOpened] = useState('');
  const [notice,setNotice] = useState('');
  const [pending,setPending] = useState('');
  const [loading,setLoading] = useState(false);
  useEffect(() => {
    if (!active) return;
    let ignore = false;
    setLoading(true);
    setNotice('');
    listRecords().then(items => { if (!ignore) setRecords(items); })
      .catch(() => { if (!ignore) setNotice('无法读取本机记录。'); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  },[active]);

  async function deleteOne(id: string) {
    setPending(id);
    try {
      await removeRecord(id);
      setRecords(items => items.filter(item => item.id !== id));
      if (opened === id) setOpened('');
      setNotice('已删除。');
    } catch {
      setNotice('删除失败，请重试。');
    } finally {
      setPending('');
    }
  }

  const record = records.find(item=>item.id === opened);
  return <>
    <div className="page-heading"><h1>本机记录</h1><p>在当前浏览器里打开以前保存过的菜单。</p></div>
    <section className="panel history">
      {notice && <p className="status" role="status">{notice}</p>}
      {loading ? <p>正在读取记录…</p> : records.length ? <ul className="record-list">{records.map(item => <li key={item.id}>
        <button type="button" className="record-open" onClick={() => setOpened(item.id)}>
          <strong>{item.kind === 'draft'
            ? (item.text.split(/\r?\n/).find(line => line.trim())?.trim().slice(0, 80) || '菜单草稿')
            : item.rows[0]?.raw ?? '菜单记录'}</strong>
          <span>{date.format(item.time)} · {item.kind === 'draft' ? '草稿 · 待核对' : item.rows.length + ' 项'}</span>
        </button>
        <button type="button" className="text-button" disabled={!!pending} onClick={() => void deleteOne(item.id)}>删除</button>
      </li>)}</ul> : <p className="empty">还没有记录。识别后可以保存草稿，也可以保存解析结果。</p>}
    </section>
    {record && (record.kind === 'draft' ?
      <section className="panel result-panel"><h2>已保存的草稿</h2>
        <p className="muted small">待核对</p><pre>{record.text}</pre>
        {record.before && record.before !== record.text && <details><summary>识别原文</summary><pre>{record.before}</pre></details>}
      </section> :
      <section className="panel result-panel"><h2>已保存的解析</h2>
        <Results rows={record.rows} budget={record.budget} onEntry={onEntry} />
        <details><summary>查看保存的确认稿</summary><pre>{record.text}</pre></details>
      </section>)}
  </>;
}

export function App() {
  const [view,setView] = useState<View>('menu');
  const [selected,setSelected] = useState('maaji');
  function viewEntry(id: string) {
    setSelected(id);
    setView('catalog');
  }
  return <>
    <header className="header"><div className="shell top-bar">
      <button type="button" className="brand" onClick={() => setView('menu')}>
        <span className="brand-mark" aria-hidden="true">和</span><span>Washoku Explorer<small>日料探索</small></span>
      </button>
      <nav aria-label="主要页面">{tabs.map(([id,label]) =>
        <button type="button" key={id} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>{label}</button>)}</nav>
    </div></header>
    <main className="shell content">
      <div hidden={view !== 'menu'}><Menu onEntry={viewEntry} /></div>
      {view === 'catalog' && <Catalog selected={selected} onSelect={viewEntry} />}
      <div hidden={view !== 'history'}><History active={view === 'history'} onEntry={viewEntry} /></div>
    </main>
    <footer className="shell footer"><span>Washoku Explorer</span><span>菜单处理与记录保存在本机浏览器</span></footer>
  </>;
}
