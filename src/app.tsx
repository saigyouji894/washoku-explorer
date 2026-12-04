import { useEffect,useRef,useState,type FormEvent,type ReactNode } from 'react';
import { Catalog } from './CatalogPage';
import { MenuPage,remember } from './MenuPage';
import { MenuEditor } from './MenuEditor';
import { PhotoDialog } from './PhotoDialog';
import { LibraryPage } from './LibraryPage';
import { Modal } from './Modal';
import { hasDishes,makeSection,parseDocument,textLines,type Dish,type MenuDocument,type Region } from './menuDocument';
import { findPrice } from './money';
import { listRecords,removeRecord,saveRecord } from './storage';

type Mode='menu'|'knowledge';
type View='home'|'menu'|'knowledge'|'editor'|'library';
type Overlay={kind:'photo';region?:Region}|{kind:'favorite'}|{kind:'confirm'};
type Query={query:string;id?:string;key:number};
const asset = (name:string) => import.meta.env.BASE_URL+'media/'+name;
const muteIssue = '本机保存失败。当前编辑仍在，可重试。';

function PageGlyph() {
  return <span className="page-glyph" aria-hidden="true"/>;
}

function LibraryLink({onClick}: {onClick:()=>void}) {
  return <button type="button" className="library-link" onClick={onClick}><PageGlyph/>菜单库</button>;
}

function Searchbar({mode,value,busy,onMode,onInput,onPhoto,onSubmit,compact}: {
  mode:Mode;value:string;busy:boolean;onMode:()=>void;onInput:(text:string)=>void;
  onPhoto:(file:File)=>void;onSubmit:(text:string)=>void;compact:boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  const composing=useRef(false);
  const hasText=value.trim().length>0;
  const menu=mode==='menu';
  const label=menu?'读菜单':'查日料';
  const placeholder=menu ? compact ? '换一份菜单' : '粘贴或输入菜单' : '查食材、料理或做法';

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!composing.current && hasText)onSubmit(value);
  }

  return <form className="searchbar" onSubmit={submit} role="search" aria-label={label}>
    <button type="button" className="mode-choice" aria-label={'当前'+label+'，切换到'+(menu?'查日料':'读菜单')} onClick={onMode}>
      <span>{label}</span><span aria-hidden="true">⇄</span>
    </button>
    <input aria-label={menu?'菜单文字':'查日料'} value={value} placeholder={placeholder} autoComplete="off"
      enterKeyHint="search" onChange={event=>onInput(event.target.value)}
      onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}
      onKeyDown={event=>{
        if(event.key==='Enter' && (event.nativeEvent.isComposing || event.keyCode===229 || composing.current))event.preventDefault();
      }}
      onPaste={event=>{
        if(!menu)return;
        const pasted=event.clipboardData.getData('text');
        const lines=textLines(pasted).filter(line=>line.text.trim());
        if(lines.length>1 || findPrice(pasted)){
          event.preventDefault();onSubmit(pasted);
        }
      }}/>
    {menu && !hasText ? <button type="button" className="search-action" onClick={()=>{
      void import('./ocr').then(({preparePhotoRecognition})=>preparePhotoRecognition()).catch(()=>{});
      file.current?.click();
    }}>
      <span className="camera-glyph" aria-hidden="true"/><span>{busy?'换图':'选图'}</span>
    </button> : <button type="submit" className="search-action" disabled={!hasText}>
      {!menu && <span className="search-glyph" aria-hidden="true"/>}<span>{menu?'整理':'搜索'}</span>
    </button>}
    <input className="sr-only" type="file" ref={file} tabIndex={-1} aria-label="选图" accept="image/*" onChange={event=>{
      const chosen=event.target.files?.[0];
      event.target.value='';
      if(chosen)onPhoto(chosen);
    }}/>
  </form>;
}

function FavoriteDialog({menu,onClose,onSave}: {menu:MenuDocument;onClose:()=>void;onSave:(name:string)=>void}) {
  const [name,setName]=useState(menu.restaurant);
  return <Modal label="加入我的菜单" onClose={onClose}>
    <form onSubmit={event=>{event.preventDefault();onSave(name.trim());}}>
      <label>店名 <small>可选</small><input value={name} onChange={event=>setName(event.target.value)} /></label>
      <div className="dialog-actions"><button type="button" className="quiet-link" onClick={onClose}>取消</button>
        <button type="submit" className="solid-button">收藏</button></div>
    </form>
  </Modal>;
}

function Paper({children,hidden=false}: {children:ReactNode;hidden?:boolean}) {
  return <main className="paper-shell" hidden={hidden}><div className="paper-page">{children}</div></main>;
}

export function App() {
  const [mode,setMode]=useState<Mode>(()=>remember('mode')==='knowledge'?'knowledge':'menu');
  const [input,setInput]=useState('');
  const [view,setView]=useState<View>('home');
  const [current,setCurrent]=useState<MenuDocument|null>(null);
  const [records,setRecords]=useState<MenuDocument[]>([]);
  const [loading,setLoading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [saving,setSaving]=useState('');
  const [overlay,setOverlay]=useState<Overlay|null>(null);
  const [query,setQuery]=useState<Query>({query:'',key:0});
  const [pin,setPin]=useState('');
  const menuScroll=useRef(0);
  const returnFocus=useRef<HTMLElement|null>(null);
  const job=useRef(0);
  const active=useRef<string|null>(null);
  const writes=useRef(Promise.resolve());
  const revisions=useRef(new Map<string,number>());
  const locallyChanged=useRef(new Map<string,MenuDocument|null>());
  const failures=useRef(new Map<string,MenuDocument>());

  function updateRecords(menu:MenuDocument|null,id:string) {
    locallyChanged.current.set(id,menu);
    setRecords(previous=>[...previous.filter(record=>record.id!==id),...(menu?[menu]:[])]);
  }

  function persist(menu:MenuDocument) {
    if (menu.viewedAt === null && menu.favoriteAt === null) return;
    updateRecords(menu,menu.id);
    const revision=(revisions.current.get(menu.id) ?? 0)+1;
    revisions.current.set(menu.id,revision);
    setSaving('正在保存…');
    writes.current=writes.current.then(async()=>{
      if(revisions.current.get(menu.id)!==revision)return;
      try {
        await saveRecord(menu);
        if(revisions.current.get(menu.id)===revision){
          failures.current.delete(menu.id);
          setSaving('已保存');
        }
      }catch{
        if(revisions.current.get(menu.id)===revision){
          failures.current.set(menu.id,menu);
          setSaving(muteIssue);
        }
      }
    });
  }

  function change(menu:MenuDocument) {
    const now=Date.now();
    const next={...menu,updatedAt:now,viewedAt:menu.viewedAt ?? (hasDishes(menu)?now:null)};
    setCurrent(next);persist(next);
  }

  function select(menu:MenuDocument) {
    const next={...menu,viewedAt:hasDishes(menu)?Date.now():null};
    active.current=next.id;
    setCurrent(next);setOverlay(null);setView('menu');setInput('');setMode('menu');remember('mode','menu');
    window.scrollTo(0,0);
    persist(next);
  }

  function showLibrary() {
    stopPhoto();
    setView('library');window.scrollTo(0,0);setLoading(true);
    void listRecords().then(saved=>{
      const entries=new Map(saved.map(menu=>[menu.id,menu]));
      for (const [id,record] of locallyChanged.current) {
        if(record)entries.set(id,record);else entries.delete(id);
      }
      setRecords([...entries.values()]);
    }).catch(()=>setStatus('无法读取本机菜单库。')).finally(()=>setLoading(false));
  }

  function forget(menu:MenuDocument,key:'viewedAt'|'favoriteAt') {
    const next={...menu,[key]:null};
    if(active.current===menu.id)setCurrent(next);
    if(next.viewedAt!==null || next.favoriteAt!==null) {persist(next);return;}
    updateRecords(null,next.id);
    revisions.current.set(next.id,(revisions.current.get(next.id)??0)+1);
    failures.current.delete(next.id);
    writes.current=writes.current.then(async()=>{
      try{await removeRecord(next.id);}catch{
        updateRecords(menu,menu.id);if(active.current===menu.id)setCurrent(menu);
        setStatus('未能移除菜单，请重试。');
      }
    });
  }

  function lookup(value:string,id?:string) {
    if(view==='menu') {
      menuScroll.current=window.scrollY;
      returnFocus.current=document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    setQuery(previous=>({query:value,id,key:previous.key+1}));
    setView('knowledge');setMode('knowledge');remember('mode','knowledge');
    window.scrollTo(0,0);
  }

  function returnMenu() {
    if(!current)return;
    setView('menu');setMode('menu');remember('mode','menu');
    requestAnimationFrame(()=>{
      window.scrollTo(0,menuScroll.current);
      if(returnFocus.current?.isConnected)returnFocus.current.focus({preventScroll:true});
    });
  }

  function stopPhoto() {
    job.current++;
    setBusy(false);setStatus('');
  }

  function submit(value:string) {
    const text=value.trim();
    if(!text)return;
    stopPhoto();
    if(mode==='knowledge'){lookup(text);return;}
    const document=parseDocument(textLines(text),{sourceText:text});
    if(!hasDishes(document)&&!document.sections.some(section=>!!section.price)){
      setStatus('还没找到菜名，可检查输入或选择菜单图片。');
      return;
    }
    select(document);
  }

  async function recognize(image:File) {
    const nextJob=++job.current;
    const latest=()=>nextJob===job.current;
    setBusy(true);setStatus('正在识别菜单…');
    if(image.type && !image.type.startsWith('image/')){
      setStatus('请选择菜单图片，或粘贴菜单文字。');setBusy(false);return;
    }
    let readable=false;
    try {
      const bitmap=await createImageBitmap(image);bitmap.close();readable=true;
      if(!latest())return;
      const {recognizePhoto}=await import('./ocr');
      const progress = {
        table:'正在细读菜名及右侧标价…',
        vertical:'正在校正倾斜并读取竖排菜名…',
        poster:'正在细读海报的小字和版面…',
      };
      const result=await recognizePhoto(image,latest,kind=>{if(latest())setStatus(progress[kind]);});
      if(!latest())return;
      const document=parseDocument(result.lines,{image,sourceText:result.text,handwritten:result.kind==='photo'});
      select(document);
      setStatus('');
    }catch{
      if(!latest())return;
      if(readable)select(parseDocument([],{image,handwritten:true}));
      setStatus(readable?'识别未完成。可从原图补识、换图或粘贴文字。':'图片打不开。可以重新选图或粘贴菜单。');
    }finally{
      if(latest())setBusy(false);
    }
  }

  function addRecovered(dishes:Dish[],sectionId:string) {
    if(!current || !dishes.length)return;
    const sections=current.sections.length ? current.sections : [makeSection('items','菜单')];
    const destination=sections.find(section=>section.id===sectionId) ?? sections[0];
    change({...current,sections:sections.map(section=>section.id===destination.id
      ? {...section,dishes:[...section.dishes,...dishes]} : section)});
    setOverlay(null);
  }

  function home() {
    stopPhoto();setView('home');setInput('');setOverlay(null);window.scrollTo(0,0);
  }

  useEffect(() => {
    document.documentElement.lang='zh-CN';
    document.title='和帖 WACHŌ';
  },[]);

  const searchbar = <Searchbar mode={mode} value={input} busy={busy} compact={view!=='home'}
    onMode={()=>{const next=mode==='menu'?'knowledge':'menu';setMode(next);remember('mode',next);}}
    onInput={setInput} onPhoto={file=>void recognize(file)} onSubmit={submit} />;
  const cover=view==='home';
  return <>
    {cover ? <div className="hero">
      <picture className="hero-image">
        <source media="(max-width: 700px)" srcSet={asset('wacho-counter-mobile.webp')}/>
        <img src={asset('wacho-counter.webp')} alt="" fetchPriority="high"/>
      </picture>
      <div className="hero-inner">
        <header className="hero-tools"><LibraryLink onClick={showLibrary}/></header>
        <main className="hero-content">
          <h1 className="brand"><img src={asset('wacho-wordmark.webp')} alt="和帖 WACHŌ"/><span aria-hidden="true"/></h1>
          {searchbar}
          {status && <p className="input-status" role="status">{status}</p>}
        </main>
      </div>
    </div> : <div className="interior">
      <header className="interior-header">
        <button type="button" className="brand-small" onClick={home} aria-label="和帖首页"><span aria-hidden="true">和</span></button>
        {searchbar}
        <LibraryLink onClick={showLibrary}/>
      </header>
      {status && <p className="interior-status" role="status">{status}</p>}
      {saving===muteIssue && <div className="interior-status" role="status">{saving} <button type="button" className="text-link" onClick={()=>{
        for(const record of failures.current.values())persist(record);
      }}>重试</button></div>}
      {current && <Paper hidden={view!=='menu'}>
        <MenuPage key={current.id} menu={current} onKnowledge={lookup}
          onPhoto={region=>setOverlay({kind:'photo',region})}
          onEdit={()=>{menuScroll.current=window.scrollY;setView('editor');window.scrollTo(0,0);}}
          onFavorite={()=>setOverlay({kind:'favorite'})}
          onConfirm={()=>setOverlay({kind:'confirm'})}/>
      </Paper>}
      {view==='editor' && current && <Paper>
        <MenuEditor key={current.id} menu={current} saving={saving} onChange={change} onDone={returnMenu}
          onPhoto={()=>setOverlay({kind:'photo'})}/>
      </Paper>}
      {view==='knowledge' && <Paper><Catalog key={query.key} initial={query} pin={pin} onPin={setPin} onBack={current?returnMenu:undefined}/></Paper>}
      {view==='library' && <Paper><LibraryPage menus={records} loading={loading} onOpen={select} onRemove={forget}/></Paper>}
    </div>}
    {overlay?.kind==='photo' && current?.image && <PhotoDialog image={current.image} region={overlay.region} sections={current.sections}
      onClose={()=>setOverlay(null)} onAdd={addRecovered}/>}
    {overlay?.kind==='favorite' && current && <FavoriteDialog menu={current} onClose={()=>setOverlay(null)}
      onSave={name=>{change({...current,restaurant:name,favoriteAt:current.favoriteAt ?? Date.now()});setOverlay(null);}}/>}
    {overlay?.kind==='confirm' && current && <Modal label="确认菜单" onClose={()=>setOverlay(null)}>
      <p>可以先对照原图，在编辑中改正菜名或补菜。整份确认后即可展开逐道导读。</p>
      <div className="dialog-actions"><button className="quiet-link" type="button" onClick={()=>{
        setOverlay(null);menuScroll.current=window.scrollY;setView('editor');window.scrollTo(0,0);
      }}>先编辑</button><button className="solid-button" type="button" onClick={()=>{
        change({...current,confirmed:true});setOverlay(null);
      }}>确认整份菜单</button></div>
    </Modal>}
  </>;
}
