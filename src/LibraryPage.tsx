import { useState } from 'react';
import type { MenuDocument } from './menuDocument';

const dateFormat = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'short',day:'numeric'});
const locale = new Intl.Collator('zh-Hans',{numeric:true});
type Sort = 'restaurant'|'recent'|'date'|'name';

type Props = { menus:MenuDocument[]; loading:boolean; onOpen:(menu:MenuDocument)=>void; onRemove:(menu:MenuDocument,key:'viewedAt'|'favoriteAt')=>void };

function displayName(menu:MenuDocument) {
  if (menu.title !== '菜单') return menu.title;
  return menu.sections.flatMap(section=>section.dishes).find(dish=>!!dish.name)?.name || '菜单';
}

export function LibraryPage({menus,loading,onOpen,onRemove}:Props) {
  const [view,setView]=useState<'favorites'|'history'>('favorites');
  const [sort,setSort]=useState<Sort>('restaurant');
  const history=view==='history';
  const records=menus.filter(menu=>history ? menu.viewedAt!==null : menu.favoriteAt!==null);
  const groups=new Map<string,MenuDocument[]>();
  records.sort((a,b)=>{
    if(history)return (b.viewedAt ?? 0)-(a.viewedAt ?? 0);
    if(sort==='name')return locale.compare(a.restaurant||'未填写店名',b.restaurant||'未填写店名') || locale.compare(displayName(a),displayName(b));
    if(sort==='date'){
      const dateOrder = Number(!!b.menuDate)-Number(!!a.menuDate) || locale.compare(b.menuDate,a.menuDate);
      if(dateOrder)return dateOrder;
    }
    return (b.favoriteAt ?? 0)-(a.favoriteAt ?? 0);
  });
  if(!history && sort==='restaurant'){
    for(const menu of records){
      const key=menu.restaurant||'未填写店名';
      groups.set(key,[...(groups.get(key) ?? []),menu]);
    }
  }else groups.set('',records);

  return <section className="library" aria-label="菜单库">
    <header className="page-line"><h1>菜单库</h1></header>
    <div className="library-bar">
      <div className="section-tabs" role="group" aria-label="菜单库视图">
        <button type="button" aria-pressed={!history} onClick={()=>setView('favorites')}>我的菜单</button>
        <button type="button" aria-pressed={history} onClick={()=>setView('history')}>历史记录</button>
      </div>
      {!history && <label className="library-sort"><span className="sr-only">排序方式</span><select value={sort} onChange={event=>setSort(event.target.value as Sort)}>
        <option value="restaurant">按餐厅分组</option><option value="recent">按收藏时间</option><option value="date">按菜单日期</option><option value="name">按店名</option>
      </select></label>}
    </div>
    {loading ? <p className="muted">正在打开菜单库…</p> : !records.length ? <p className="muted">
      {history?'还没有读过的菜单。':'还没有收藏。在菜单阅读页可加入「我的菜单」。'}</p> :
      [...groups].map(([name,items])=><section className="library-group" key={name}>
        {name && <h2>{name}</h2>}
        <ul>{items.map(menu=><li key={menu.id}>
          <button type="button" className="library-record" onClick={()=>onOpen(menu)}>
            <span><strong>{displayName(menu)}</strong>
              {(!name&&menu.restaurant || menu.branch) && <small>{[!name?menu.restaurant:null,menu.branch].filter(Boolean).join(' · ')}</small>}
            </span>
            <time>{menu.menuDate || dateFormat.format((history?menu.viewedAt:menu.favoriteAt) ?? menu.time)}</time>
            <span className="record-chevron" aria-hidden="true">›</span>
          </button>
          <button type="button" className="quiet-link small" onClick={()=>onRemove(menu,history?'viewedAt':'favoriteAt')}>
            {history?'从历史移除':'取消收藏'}</button>
        </li>)}</ul>
      </section>)}
  </section>;
}
