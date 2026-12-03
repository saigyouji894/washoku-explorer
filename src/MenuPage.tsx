import { useRef,useState } from 'react';
import { DishGuide,guideFor,type OpenKnowledge } from './DishGuide';
import { formatAmount,formatPrice,type MenuPrice } from './money';
import { hasDishes,type Dish,type MenuDocument,type Region,type Section } from './menuDocument';

export const remember = (key: string, value?: string) => {
  try {
    if (value !== undefined) localStorage.setItem('wacho.'+key,value);
    return localStorage.getItem('wacho.'+key) ?? '';
  } catch {
    return '';
  }
};

type Props = {
  menu: MenuDocument; onKnowledge: OpenKnowledge; onPhoto: (region?: Region) => void;
  onEdit: () => void; onFavorite: () => void; onConfirm: () => void;
};

function groupDishes(dishes: Dish[]) {
  const groups: {name:string; dishes:Dish[]}[] = [];
  for (const dish of dishes) {
    const last = groups.at(-1);
    if (last?.name === dish.group) last.dishes.push(dish);
    else groups.push({name:dish.group,dishes:[dish]});
  }
  return groups;
}

function Stepper({ label,value,onChange }: {label:string; value:number; onChange:(value:number)=>void}) {
  return <div className="stepper" aria-label={label}>
    <button type="button" disabled={!value} aria-label={'减少'+label} onClick={() => onChange(value-1)}>−</button>
    <output aria-label={label}>{value}</output>
    <button type="button" disabled={value >= 99} aria-label={'增加'+label} onClick={() => onChange(value+1)}>＋</button>
  </div>;
}

function bill(items: {price:MenuPrice|null; qty:number}[]) {
  const values = new Map<'元'|'円',number>();
  let incomplete = false;
  for (const {price,qty} of items) {
    if (!qty) continue;
    if (!price?.currency) {
      incomplete = true;
      continue;
    }
    values.set(price.currency,(values.get(price.currency) ?? 0)+Math.round(price.amount*100)*qty);
  }
  return {incomplete, formatted:[...values].map(([currency,cents]) => formatAmount(cents/100,currency)).join(' ＋ ')};
}

function PackagePrice({section, cover = false}: {section:Section; cover?:boolean}) {
  const primary = section.offerPrice ?? section.price;
  if (!primary) return null;
  return <p className={cover ? 'cover-price' : 'dish-price'}>
    {section.offerPrice && <span className="price-context">截图团购价 </span>}{formatPrice(primary)}
    {section.offerPrice && section.price && <span className="price-context listed-price">菜单列价 {formatPrice(section.price)}</span>}
  </p>;
}

function BillValue({ title,total }: {title:string; total:ReturnType<typeof bill>}) {
  return <p className="bill-value"><span>{total.incomplete ? '已计价小计' : title}</span>
    <strong>{total.formatted || (total.incomplete ? '—' : '0')}</strong></p>;
}

export function MenuPage({menu,onKnowledge,onPhoto,onEdit,onFavorite,onConfirm}:Props) {
  const [tab,setTab] = useState<'set'|'extras'>('set');
  const [guide,setGuide] = useState(() => remember('guide') === '1');
  const [expanded,setExpanded] = useState<Record<string,boolean>>({});
  const [calc,setCalc] = useState(false);
  const [quantities,setQuantities] = useState<Record<string,number>>({});
  const [packageId,setPackageId] = useState('');
  const [packageCount,setPackageCount] = useState(1);
  const swipe = useRef<{x:number;y:number}|null>(null);
  const packages = menu.sections.filter(section => section.kind === 'set');
  const individual = menu.sections.filter(section => section.kind !== 'set');
  const mixed = packages.length > 0 && individual.some(section => section.dishes.length > 0);
  const visible = mixed ? (tab === 'set' ? packages : individual) : menu.sections;
  const showCalc = (mixed && tab === 'extras') || !packages.length;
  const guideAllowed = !menu.handwritten || menu.confirmed;
  const selectedPackage = packages.find(section => section.id === packageId);
  const orderableDishes = individual.flatMap(section => section.dishes);
  const lines = orderableDishes.map(dish => ({
    price:dish.price, qty:quantities[dish.id] ?? 0,
    conflict:!!selectedPackage && !!dish.condition && packages.some(section =>
      section.id !== selectedPackage.id && dish.condition?.includes(section.title)) && !dish.condition.includes(selectedPackage.title),
  }));
  const conflict = lines.some(line => line.qty > 0 && line.conflict);
  const itemBill = bill(lines);
  const total = bill([...lines,{price:selectedPackage?.price ?? null,qty:selectedPackage ? packageCount : 0}]);
  const courseIndex=visible.flatMap(section=>groupDishes(section.dishes)).filter(group=>group.name);
  const coverPackage = packages.length === 1 && packages[0].title === menu.title ? packages[0] : null;

  function renderDish(dish: Dish, section: Section) {
    const isExpanded = !!expanded[dish.id];
    const summary = guideAllowed && guide ? guideFor(dish.name) : '';
    const active = calc && showCalc && section.kind !== 'set';
    const quantity = quantities[dish.id] ?? 0;
    return <li className="dish" key={dish.id} id={'dish-'+dish.id}>
      <div className="dish-line">
        <button type="button" className="dish-open" id={'open-'+dish.id} aria-expanded={isExpanded}
          aria-controls={'details-'+dish.id} onClick={() => setExpanded(previous => ({...previous,[dish.id]:!isExpanded}))}>
          <span>{dish.name}</span><span className="dish-chevron" aria-hidden="true">{isExpanded ? '⌄' : '›'}</span>
        </button>
        {dish.portion && <span className="dish-portion">{dish.portion}</span>}
        {section.kind !== 'set' && dish.price && <span className="dish-price">{formatPrice(dish.price)}</span>}
        {menu.image && dish.region && <button type="button" className="dish-photo icon-button" aria-label={'查看'+dish.name+'的原图位置'} onClick={() => onPhoto(dish.region)}><span className="photo-glyph" aria-hidden="true"/></button>}
      </div>
      {dish.period && <p className="dish-period">{dish.period}</p>}
      {dish.condition && <p className="dish-period">{dish.condition}</p>}
      {guideAllowed && guide && !isExpanded && <p className="dish-summary">{summary || '百科暂无这道菜的介绍。'}</p>}
      <div hidden={!isExpanded} id={'details-'+dish.id} className="dish-detail">
        {isExpanded && (guideAllowed ? <DishGuide name={dish.name} onKnowledge={onKnowledge} /> : <p className="muted">确认菜单后可以查看菜品导读。</p>)}
        {isExpanded && dish.price?.count && dish.price.count > 1 && <>
          <p className="dish-period">一份 {formatAmount(dish.price.amount,dish.price.currency)}，含 {dish.price.count} {dish.price.unit}。</p>
          {dish.price.currency && <p className="dish-period">每{dish.price.unit}约 {formatAmount(dish.price.amount/dish.price.count,dish.price.currency)}。</p>}
        </>}
      </div>
      {active && <div className="quantity-row">
        <Stepper label={dish.name+'份数'} value={quantity} onChange={value => setQuantities(previous => ({...previous,[dish.id]:value}))} />
        {quantity > 0 && dish.price?.count && dish.price.count > 1 && <span className="muted small">共 {quantity*dish.price.count} {dish.price.unit}</span>}
      </div>}
    </li>;
  }

  return <article className="menu-paper-layout" aria-label="当前菜单">
    <aside className="menu-cover">
      <h1>{menu.title}</h1>
      {menu.restaurant && <p className="restaurant-line">{menu.restaurant}{menu.branch ? ' · '+menu.branch : ''}</p>}
      {coverPackage && (!mixed || tab === 'set') && <PackagePrice section={coverPackage} cover />}
      {menu.period && <p className="menu-period">{menu.period}</p>}
      {!menu.period && menu.menuDate && <p className="menu-period">{menu.menuDate}</p>}
      <div className="menu-actions">
        {menu.image && <button type="button" onClick={() => onPhoto()}>原图</button>}
        <button type="button" onClick={onEdit}>编辑</button>
        <button type="button" onClick={onFavorite}>{menu.favoriteAt ? '已收藏' : '加入我的菜单'}</button>
      </div>
      {menu.notes && <p className="menu-notes">{menu.notes}</p>}
    </aside>
    <div className="menu-reading"
      onTouchStart={event => { if(event.touches.length === 1) swipe.current = {x:event.touches[0].clientX,y:event.touches[0].clientY}; }}
      onTouchCancel={() => {swipe.current = null;}}
      onTouchEnd={event => {
        const start = swipe.current, end = event.changedTouches[0];
        swipe.current = null;
        if (!mixed || !start || !end) return;
        const dx = end.clientX-start.x, dy = end.clientY-start.y;
        if (Math.abs(dx) >= 54 && Math.abs(dx) > Math.abs(dy)*1.45) setTab(dx < 0 ? 'extras' : 'set');
      }}>
      <div className="reading-bar">
        {mixed && <div className="section-tabs" role="group" aria-label="套餐与加点">
          <button type="button" aria-pressed={tab === 'set'} onClick={() => setTab('set')}>套餐</button>
          <button type="button" aria-pressed={tab === 'extras'} onClick={() => setTab('extras')}>加点</button>
        </div>}
        <div className="reading-controls">
          {showCalc && hasDishes(menu) && <button type="button" className="quiet-link" aria-pressed={calc} onClick={() => setCalc(value=>!value)}>{calc ? '收起合计' : '算合计'}</button>}
          {hasDishes(menu) && (guideAllowed
            ? <button type="button" className="quiet-link" aria-pressed={guide} aria-label={guide ? '收起逐道导读' : '显示每道菜的说明'}
              onClick={() => {remember('guide',guide ? '0' : '1');setGuide(value=>!value);}}>{guide ? '收起导读' : '逐道导读'}</button>
            : <button type="button" className="quiet-link" onClick={onConfirm}>确认菜单</button>)}
        </div>
      </div>
      {courseIndex.length>1 && <details className="course-index"><summary>菜单分组</summary><nav aria-label="菜单分组">
        {courseIndex.map(group=><button type="button" className="text-link" key={group.dishes[0].id} onClick={()=>{
          const heading=document.getElementById('group-'+group.dishes[0].id);
          heading?.focus();heading?.scrollIntoView({block:'start'});
        }}>{group.name}</button>)}
      </nav></details>}
      {!hasDishes(menu) && <div className="empty-menu"><p>{menu.image?'这张图还没读到菜名。':'这份菜单还没有菜品。'}</p>
        {menu.image && <button type="button" className="text-link" onClick={() => onPhoto()}>打开原图补识</button>}
        <button type="button" className="text-link" onClick={onEdit}>手动添菜</button>
      </div>}
      {visible.map(section => <section className="course-section" key={section.id}>
        {((section.kind === 'set' && section.title !== menu.title) || (visible.length > 1 && section.kind !== 'set')) &&
          <header className="course-heading"><h2>{section.title}</h2><PackagePrice section={section} /></header>}
        {section.kind === 'set' && section.title === menu.title && !coverPackage && <PackagePrice section={section} />}
        {groupDishes(section.dishes).map((group,index) => <div className="course-group" key={group.dishes[0].id}>
          {group.name && <h3 tabIndex={-1} id={'group-'+group.dishes[0].id}>{group.name}</h3>}
          <ul className="dish-list" aria-labelledby={group.name ? 'group-'+group.dishes[0].id : undefined} data-course={index+1}>
            {group.dishes.map(dish => renderDish(dish,section))}
          </ul>
        </div>)}
      </section>)}
      {showCalc && calc && <section className="calculation" aria-label="价格合计">
        {mixed && <div className="package-picker">
          <label>计入套餐<select value={packageId} onChange={event => setPackageId(event.target.value)}>
            <option value="">只算加点</option>{packages.map(section => <option key={section.id} value={section.id} disabled={!section.price?.currency}>
              {section.title}{section.price ? ' · '+formatPrice(section.price) : ''}</option>)}
          </select></label>
          {selectedPackage && <Stepper label={/位|人/.test(selectedPackage.price?.unit ?? '') ? '套餐人数' : '套餐套数'}
            value={packageCount} onChange={value => setPackageCount(Math.max(1,value))} />}
        </div>}
        <BillValue title={mixed ? '加点小计' : '合计'} total={itemBill} />
        {selectedPackage && (conflict ? <p className="muted">有已选加点仅随另一套菜单提供，请按菜单条件调整。</p>
          : <BillValue title="整单合计" total={total} />)}
      </section>}
    </div>
  </article>;
}
