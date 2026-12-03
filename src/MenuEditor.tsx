import { useRef,useState } from 'react';
import { parseAmount,type MenuPrice } from './money';
import { makeDish,makeSection,type Dish,type MenuDocument,type Section } from './menuDocument';

export function PriceFields({price,onChange}: {price:MenuPrice|null;onChange:(price:MenuPrice|null)=>void}) {
  const [amount,setAmount] = useState(price ? String(price.amount) : '');
  const [currency,setCurrency] = useState<MenuPrice['currency']>(price?.currency ?? null);
  const [unit,setUnit] = useState(price?.unit ?? '');
  const [count,setCount] = useState(price?.count ? String(price.count) : '');
  function commit(nextAmount=amount,nextCurrency=currency,nextUnit=unit,nextCount=count) {
    const parsed = parseAmount(nextAmount.normalize('NFKC'));
    if (!nextAmount.trim()) {onChange(null);return;}
    if (parsed === null) return;
    const quantity = Number(nextCount.normalize('NFKC'));
    onChange({amount:parsed,currency:nextCurrency,unit:nextUnit.trim(),
      count:nextUnit.trim() ? Number.isInteger(quantity) && quantity > 0 ? quantity : 1 : null,
      ...(price?.symbol ? {symbol:price.symbol} : {}),
    });
  }
  const invalidAmount=amount.trim()!=='' && parseAmount(amount.normalize('NFKC'))===null;
  return <div className="price-fields">
    <label>金额<input type="text" inputMode="decimal" aria-invalid={invalidAmount} value={amount} placeholder="未标价"
      onChange={event => {setAmount(event.target.value);commit(event.target.value);}} /></label>
    <label>币种<select value={currency ?? ''} onChange={event => {
      const value = (event.target.value || null) as MenuPrice['currency'];
      setCurrency(value);commit(amount,value);
    }}><option value="">{price?.symbol ? '原图标 ¥' : '原图未注明'}</option><option value="元">元</option><option value="円">円</option></select></label>
    <label>计价单位<input value={unit} placeholder="份、贯、位" onChange={event=>{setUnit(event.target.value);commit(amount,currency,event.target.value);}} /></label>
    <label>每份数量<input inputMode="numeric" value={count} placeholder="1" onChange={event=>{setCount(event.target.value);commit(amount,currency,unit,event.target.value);}} /></label>
    {invalidAmount && <p className="field-error" role="status">请用数字填写金额。保留上一笔有效标价。</p>}
  </div>;
}

type Props = {menu:MenuDocument; saving:string; onChange:(menu:MenuDocument)=>void; onDone:()=>void; onPhoto:()=>void};
type Drag = {dishId:string; sectionId:string; startX:number; startY:number};

export function MenuEditor({menu,saving,onChange,onDone,onPhoto}:Props) {
  const drag = useRef<Drag|null>(null);
  const [dragged,setDragged] = useState('');
  const [openDish,setOpenDish] = useState('');
  const sections = menu.sections;
  const writeSections = (next:Section[]) => onChange({...menu,sections:next});
  const updateSection = (id:string,update:Partial<Section>) => writeSections(sections.map(section =>
    section.id === id ? {...section,...update} : section));
  const updateDish = (section:Section,id:string,update:Partial<Dish>) => updateSection(section.id,{
    dishes:section.dishes.map(dish => dish.id === id ? {...dish,...update} : dish),
  });
  type DetailField = 'title'|'restaurant'|'branch'|'menuDate'|'notes'|'period';
  const metadataInput = (field:DetailField) => ({
    value:menu[field],
    onChange:(event:React.ChangeEvent<HTMLInputElement>)=>onChange({...menu,[field]:event.target.value}),
    onBlur:(event:React.FocusEvent<HTMLInputElement>)=>{
      const trimmed=event.target.value.trim() || (field==='title'?'菜单':'');
      if(trimmed!==menu[field])onChange({...menu,[field]:trimmed});
    },
  });

  function move(from:string,id:string,to:string,relative?: {id:string; after:boolean}) {
    const source = sections.find(section => section.id === from);
    const target = sections.find(section => section.id === to);
    const dish = source?.dishes.find(item => item.id === id);
    if (!source || !target || !dish || relative?.id === id) return;
    const receiving = target.dishes.filter(item => item.id !== id);
    const anchor = relative ? receiving.find(item => item.id === relative.id) : undefined;
    const index = anchor && relative ? receiving.indexOf(anchor) + Number(relative.after) : receiving.length;
    receiving.splice(index,0,{...dish,group:anchor?.group ?? (from === to ? dish.group : '')});
    writeSections(sections.map(section => section.id === to ? {...section,dishes:receiving} :
      section.id === from ? {...section,dishes:section.dishes.filter(item=>item.id!==id)} : section));
  }

  function addDish(section: Section) {
    const dish = makeDish('新菜品');
    updateSection(section.id,{dishes:[...section.dishes,dish]});
    setOpenDish(dish.id);
    requestAnimationFrame(()=>document.getElementById('edit-'+dish.id)?.focus());
  }

  return <section className="editor" aria-label="编辑菜单">
    <header className="page-line"><div><h1>编辑菜单</h1><span className="muted small" role="status">{saving || '改动自动保存在本机'}</span></div>
      <button className="solid-button" type="button" onClick={onDone}>完成</button></header>
    <div className="menu-metadata">
      <label>菜单名称<input {...metadataInput('title')} /></label>
      <label>店名<input {...metadataInput('restaurant')} /></label>
      <label>分店<input {...metadataInput('branch')} /></label>
      <label>菜单日期<input {...metadataInput('menuDate')} placeholder="例如 2026-12-03" /></label>
      <label>活动期<input {...metadataInput('period')} /></label>
      <label>备注<input {...metadataInput('notes')} /></label>
    </div>
    {menu.image && <button className="text-link" type="button" onClick={onPhoto}>打开原图补识</button>}
    {sections.map(section => <section className="edit-section" key={section.id} data-drop-section={section.id}>
      <header className="edit-section-head">
        <label>区块名称<input defaultValue={section.title} onBlur={event=>updateSection(section.id,{title:event.target.value.trim() || section.title})} /></label>
        <label>计价方式<select value={section.kind} onChange={event=>updateSection(section.id,{kind:event.target.value as Section['kind']})}>
          <option value="set">套餐</option><option value="items">单点</option><option value="extras">加点</option>
        </select></label>
        <button type="button" className="text-link" onClick={()=>addDish(section)}>＋ 添加菜品</button>
        {!section.dishes.length && sections.length > 1 && <button type="button" className="quiet-link"
          onClick={()=>writeSections(sections.filter(other=>other.id!==section.id))}>移除空区块</button>}
      </header>
      {section.kind === 'set' && <div className="edit-package-price"><h3>{section.offerPrice ? '菜单列价' : '套餐价'}</h3><PriceFields price={section.price} onChange={price=>updateSection(section.id,{price})} /></div>}
      {section.kind === 'set' && section.offerPrice !== undefined && <div className="edit-package-price"><h3>截图团购价</h3>
        <PriceFields price={section.offerPrice} onChange={offerPrice=>updateSection(section.id,{offerPrice})} /></div>}
      <ol className="edit-dishes">{section.dishes.map((dish,index) => <li key={dish.id} data-drop-dish={dish.id} className={dragged===dish.id ? 'dragged' : ''}>
        <div className="edit-dish-line">
          <button className="drag-handle icon-button" type="button" aria-label={'拖动排序'+dish.name}
            onPointerDown={event=>{
              if(event.button !== 0) return;
              drag.current={dishId:dish.id,sectionId:section.id,startX:event.clientX,startY:event.clientY};
              event.currentTarget.setPointerCapture(event.pointerId);
              setDragged(dish.id);
            }}
            onPointerCancel={()=>{drag.current=null;setDragged('');}}
            onPointerUp={event=>{
              const source=drag.current;
              drag.current=null;setDragged('');
              if (!source || Math.hypot(event.clientX-source.startX,event.clientY-source.startY)<6) return;
              const target=document.elementFromPoint(event.clientX,event.clientY);
              const sectionElement=target?.closest<HTMLElement>('[data-drop-section]');
              const dishElement=target?.closest<HTMLElement>('[data-drop-dish]');
              if(!sectionElement?.dataset.dropSection) return;
              const rect=dishElement?.getBoundingClientRect();
              const targetId=dishElement?.dataset.dropDish;
              move(source.sectionId,source.dishId,sectionElement.dataset.dropSection,targetId&&rect
                ? {id:targetId,after:event.clientY>rect.top+rect.height/2}:undefined);
            }}>≡</button>
          <label className="dish-edit-name"><span className="sr-only">菜名</span><input id={'edit-'+dish.id}
            value={dish.name} onFocus={event=>{if(dish.name==='新菜品')event.target.select();}}
            onChange={event=>updateDish(section,dish.id,{name:event.target.value})}
            onBlur={event=>{const name=event.target.value.trim() || '新菜品';if(name!==dish.name)updateDish(section,dish.id,{name});}} /></label>
          <button type="button" className="icon-button" aria-label={'上移'+dish.name} disabled={index===0}
            onClick={()=>move(section.id,dish.id,section.id,{id:section.dishes[index-1].id,after:false})}>↑</button>
          <button type="button" className="icon-button" aria-label={'下移'+dish.name} disabled={index===section.dishes.length-1}
            onClick={()=>move(section.id,dish.id,section.id,{id:section.dishes[index+1].id,after:true})}>↓</button>
          <button type="button" className="quiet-link small" aria-expanded={openDish===dish.id} onClick={()=>setOpenDish(openDish===dish.id?'':dish.id)}>详情</button>
          <button type="button" className="icon-button" aria-label={'删除'+dish.name} onClick={()=>
            updateSection(section.id,{dishes:section.dishes.filter(row=>row.id!==dish.id)})}>×</button>
        </div>
        {openDish===dish.id && <div className="dish-fields">
          <PriceFields price={dish.price} onChange={price=>updateDish(section,dish.id,{price})} />
          <div className="dish-secondary-fields">
            {dish.portion !== undefined && <label>份量<input value={dish.portion}
              onChange={event=>updateDish(section,dish.id,{portion:event.target.value})} /></label>}
            <label>分组<input defaultValue={dish.group} placeholder="先付、刺身等"
              onBlur={event=>updateDish(section,dish.id,{group:event.target.value.trim()})} /></label>
            <label>单品活动期<input defaultValue={dish.period ?? ''}
              onBlur={event=>updateDish(section,dish.id,{period:event.target.value.trim() || undefined})} /></label>
            <label>加点条件<input defaultValue={dish.condition ?? ''}
              onBlur={event=>updateDish(section,dish.id,{condition:event.target.value.trim() || undefined})} /></label>
            {sections.length > 1 && <label>移到区块<select value={section.id}
              onChange={event=>move(section.id,dish.id,event.target.value)}>
              {sections.map(other=><option value={other.id} key={other.id}>{other.title}</option>)}
            </select></label>}
          </div>
        </div>}
      </li>)}</ol>
    </section>)}
    <button type="button" className="text-link" onClick={()=>writeSections([...sections,makeSection('extras','加点')])}>＋ 添加区块</button>
  </section>;
}
