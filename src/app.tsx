import { useEffect, useState } from 'react';
import { entryById, titleForCategory } from './catalog';
import { Catalog } from './CatalogPage';
import { applySuggestion, suggestProofreading } from './proofreading';
import { parseMenu, type MenuAnalysis, type MenuDraft, type MenuRecord, type MenuRow, type Price } from './menus';
import { listRecords, removeRecord, saveRecord } from './storage';

type View = 'menu' | 'catalog' | 'history';
const tabs: [View,string][] = [['menu','读菜单'],['catalog','日料百科'],['history','本机记录']];
const number = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const date = new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'short'});
type PickEntry = (id: string, query?: string) => void;

function makeRecordId() {
  return [...crypto.getRandomValues(new Uint32Array(4))].map(value => value.toString(16).padStart(8, '0')).join('');
}

function PriceNote({ price, budget }: {price: Price; budget: number | null}) {
  const unitPrice = !price.set && price.unit && price.count && price.currency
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
    const concepts = row.concepts ?? [{ term: row.raw, candidateIds: row.entryIds }];
    const supported = concepts.filter(concept => concept.candidateIds.length > 0);
    const confirmed = supported.flatMap(concept => concept.candidateIds.length === 1
      ? entryById.get(concept.candidateIds[0]) ?? [] : []);
    return <li key={index}>
      <h3>{row.raw}</h3>
      {supported.map((concept, conceptIndex) => {
        const matches = concept.candidateIds.flatMap(id => entryById.get(id) ?? []);
        return <div className="menu-concept" key={conceptIndex}>
          {matches.length > 1 && <p className="muted small">「{concept.term}」的候选鱼种或词条</p>}
          {matches.map(item => <div key={item.id}>
            <button type="button" className="text-button" onClick={() => onEntry(item.id)}>
              {item.name} · {titleForCategory(item.category)}
            </button>
            <p>{item.summary}</p>
          </div>)}
        </div>;
      })}
      {confirmed.length > 1 && <button type="button" className="chip" onClick={() => onEntry(
        confirmed[0].id, confirmed.map(item => item.name).join('＋'),
      )}>查看这些食材与做法的关系</button>}
      {!supported.length && <p className="muted">百科暂未找到这个菜名。保留原文供核对。</p>}
      {row.reviewDate && <p className="muted small">本行有日期或时段，请对照原文核对适用时间。</p>}
      {row.price ? <PriceNote price={row.price} budget={budget} /> : <p className="muted small">本行未见可确认的标价。</p>}
    </li>;
  })}</ol>;
}

function Menu({ onEntry }: {onEntry: PickEntry}) {
  const [text,setText] = useState('');
  const [photo,setPhoto] = useState('');
  const [photoUrl,setPhotoUrl] = useState('');
  const [before,setBefore] = useState('');
  const [ignored,setIgnored] = useState<Set<number>>(new Set());
  const suggestions = suggestProofreading(text).filter(item => !ignored.has(item.start));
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
  useEffect(() => {
    if (!record) return;
    const heading = document.getElementById('result-title');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  }, [record]);

  function editDraft(value: string) {
    setText(value);
    setIgnored(new Set());
    setDraftError('');
    setChecked(false);
    setRecord(null);
    setSaved(false);
  }

  async function selectPhoto(file: File) {
    setSavedDraft(null);
    setIgnored(new Set());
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
    <div className="menu-layout">
      <section className="workspace" aria-labelledby="menu-input-title">
        <div className="menu-heading">
          <h1 id="menu-input-title">读懂日料菜单</h1>
          <p>查菜名、食材、做法和标价。</p>
        </div>
        <div className="upload">
          <label htmlFor="photo-file" className={'button file-label' + (reading || savingDraft ? ' inactive' : '')}>
            <span className="upload-icon" aria-hidden="true"></span>
            选择菜单图片
          </label>
          <input id="photo-file" className="visually-hidden" type="file" accept="image/*" disabled={reading || savingDraft} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void selectPhoto(file);
          }} />
          <span>{photo ? photo : '照片留在本机'}</span>
          {photo && <button type="button" className="text-button" disabled={reading || savingDraft} onClick={resetPhoto}>移除图片</button>}
        </div>
        {photoUrl && <details className="mobile-original"><summary>查看菜单原图</summary>
          <a href={photoUrl} target="_blank" rel="noreferrer" aria-label="放大查看原图"><img src={photoUrl} alt="所选菜单原图" /></a>
        </details>}
        <label className="field-label" htmlFor="menu-text">{poster ? '待核对草稿' : photo ? '识别草稿' : '粘贴或输入菜单文字'}</label>
        <textarea id="menu-text" value={text} placeholder="每行一道菜，例如 醋渍真鲹握寿司 15 元／贯" disabled={reading || savingDraft}
          onChange={event => editDraft(event.target.value)} />
        {suggestions.length > 0 && !reading && <section className="proofreading" aria-label="文字校对建议">
          <h3>校对建议</h3>
          {suggestions.map(item => <div key={item.start} className="proof-item">
            <div><strong>{item.before} → {item.after}</strong><p className="small muted">{item.reason}</p></div>
            <button className="chip" type="button" onClick={() => editDraft(applySuggestion(text,item))}>采纳</button>
            <button className="text-button" type="button" onClick={() => setIgnored(new Set([...ignored, item.start]))}>跳过</button>
          </div>)}
        </section>}
        {photo && !reading && <div className="draft-actions">
          <button type="button" className="button secondary" onClick={() => void saveDraft()}
            disabled={!text.trim() || savingDraft || draftIsCurrent}>{savingDraft ? '保存中…' : draftIsCurrent ? '已保存草稿' : '保存草稿'}</button>
          <span className="muted small" aria-live="polite">{draftError || (draftIsCurrent ? '可在本机记录查看。' : '保存草稿文字。')}</span>
        </div>}
        {before && !reading && before !== text && <details><summary>查看识别原文</summary><pre>{before}</pre></details>}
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
        {photoUrl ? <section className="original"><h2>菜单原图</h2>
          <a href={photoUrl} target="_blank" rel="noreferrer" aria-label="放大查看原图"><img src={photoUrl} alt="所选菜单原图" /></a>
          <p className="muted small">点图片查看大图。</p></section> : <figure className="feature">
          <div className="feature-stage">
            <span className="feature-caption-ja" lang="ja">鯵の握り</span>
            <img className="feature-photo" src={import.meta.env.BASE_URL + 'media/maaji-plate.webp'}
              alt="石陶盘里的两贯真鲹握寿司" width="1120" height="746" />
          </div>
          <figcaption>
            <button type="button" className="feature-entry" onClick={() => onEntry('maaji')}>
              真鲹握寿司 <span aria-hidden="true">↗</span><span className="visually-hidden">，打开真鲹词条</span>
            </button>
            <p>鱼皮带银光，在寿司菜单上归为光物。</p>
          </figcaption>
        </figure>}
      </aside>
    </div>
    {record && <section className="result-panel" aria-labelledby="result-title">
      <div className="section-header"><h2 id="result-title" tabIndex={-1}>解析结果</h2>
        <button type="button" className="button secondary" disabled={saving || saved} onClick={() => void save()}>{saved ? '已保存' : '保存到本机'}</button></div>
      <Results rows={record.rows} budget={record.budget} onEntry={onEntry} />
      {before && <details><summary>识别原文</summary><pre>{before}</pre></details>}
    </section>}
  </>;
}

function History({ active, onEntry, onMenu }: {active:boolean; onEntry:PickEntry; onMenu:()=>void}) {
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
    <div className="page-heading"><h1>本机记录</h1></div>
    <section className="history">
      {notice && <p className="status" role="status">{notice}</p>}
      {loading ? <p>正在读取记录…</p> : records.length ? <ul className="record-list">{records.map(item => <li key={item.id}>
        <button type="button" className="record-open" onClick={() => setOpened(item.id)}>
          <strong>{item.kind === 'draft'
            ? (item.text.split(/\r?\n/).find(line => line.trim())?.trim().slice(0, 80) || '菜单草稿')
            : item.rows[0]?.raw ?? '菜单记录'}</strong>
          <span>{date.format(item.time)} · {item.kind === 'draft' ? '草稿 · 待核对' : item.rows.length + ' 项'}</span>
        </button>
        <button type="button" className="text-button" disabled={!!pending} onClick={() => void deleteOne(item.id)}>删除</button>
      </li>)}</ul> : <div className="history-empty">
        <p>还没有保存的菜单。</p>
        <button type="button" className="text-button" onClick={onMenu}>去读菜单 <span aria-hidden="true">↗</span></button>
      </div>}
    </section>
    {record && (record.kind === 'draft' ?
      <section className="result-panel"><h2>已保存的草稿</h2>
        <p className="muted small">待核对</p><pre>{record.text}</pre>
        {record.before && record.before !== record.text && <details><summary>识别原文</summary><pre>{record.before}</pre></details>}
      </section> :
      <section className="result-panel"><h2>已保存的解析</h2>
        <Results rows={record.rows} budget={record.budget} onEntry={onEntry} />
        <details><summary>查看保存的确认稿</summary><pre>{record.text}</pre></details>
      </section>)}
  </>;
}

export function App() {
  const [view,setView] = useState<View>('menu');
  const [selected,setSelected] = useState('maaji');
  const [catalogStart, setCatalogStart] = useState({ query: '', version: 0 });
  function navigate(next: View) {
    if (view === next) return;
    setView(next);
    window.scrollTo(0,0);
  }
  function viewEntry(id: string, query = '') {
    setSelected(id);
    setCatalogStart(start => ({ query, version: start.version + 1 }));
    setView('catalog');
    requestAnimationFrame(() => {
      const article = document.getElementById('catalog-entry');
      article?.focus({ preventScroll: true });
      if (matchMedia('(max-width: 700px)').matches) article?.scrollIntoView({ block: 'start' });
      else window.scrollTo(0,0);
    });
  }
  return <>
    <header className="header"><div className="shell top-bar">
      <button type="button" className="brand" onClick={() => navigate('menu')}>
        <span>日料探索</span><small>Washoku Explorer</small>
      </button>
      <nav aria-label="主要页面">{tabs.map(([id,label]) =>
        <button type="button" key={id} aria-current={view === id ? 'page' : undefined} onClick={() => navigate(id)}>{label}</button>)}</nav>
    </div></header>
    <main className="shell content">
      <div hidden={view !== 'menu'}><Menu onEntry={viewEntry} /></div>
      {view === 'catalog' && <Catalog key={catalogStart.version} initialQuery={catalogStart.query} selected={selected} onSelect={setSelected} />}
      <div hidden={view !== 'history'}><History active={view === 'history'} onEntry={viewEntry} onMenu={() => navigate('menu')} /></div>
    </main>
    <footer className="shell footer"><span>Washoku Explorer</span><span>菜单和记录留在当前浏览器</span></footer>
  </>;
}
