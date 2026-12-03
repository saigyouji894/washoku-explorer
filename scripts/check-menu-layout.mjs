import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });

try {
  const { joinRows, posterLines } = await vite.ssrLoadModule('/src/posterLayout.ts');
  const { findPriceColumn, layoutPriceColumn } = await vite.ssrLoadModule('/src/tableLayout.ts');
  const { formatPrice } = await vite.ssrLoadModule('/src/money.ts');
  const { parseDocument, textLines } = await vite.ssrLoadModule('/src/menuDocument.ts');
  const { entries, entryById, findConcepts, relations, searchEntries, sourceById } = await vite.ssrLoadModule('/src/catalog.ts');

  const box = (text, x, y, width, height) => ({ text, region: { x, y, width, height } });

  await test('poster prices only join neighboring amounts with printed currencies', () => {
    const poster = [
      box('秋季限定', .10, .06, .24, .06), box('8', .44, .10, .06, .05),
      box('刺身拼盘', .08, .28, .035, .16), box('56', .13, .41, .05, .036), box('元', .19, .423, .02, .02),
      box('海胆', .53, .27, .038, .13), box('85', .60, .36, .044, .036), box('元', .656, .37, .019, .02),
      box('盐烤秋刀鱼', .11, .52, .20, .034), box('36', .36, .52, .04, .03),
      box('销售活动期间', .04, .86, .105, .023), box('10月18日~11月04日', .18, .86, .20, .025),
      box('10月20日~10月24日', .027, .30, .021, .10), box('2月1日~2月4日', .51, .47, .022, .08),
    ];
    const lines = posterLines(poster);
    const result = parseDocument(lines);
    const dishes = result.sections.flatMap(section => section.dishes);
    assert.equal(result.period,'10月18日~11月04日');
    assert.deepEqual(dishes.map(({name,price})=>[name,price?.amount]),[
      ['刺身拼盘',56],['海胆',85],['盐烤秋刀鱼',undefined],
    ]);
    assert.equal(dishes[0].period,'10月20日~10月24日');
    assert.equal(dishes[1].period,undefined);
    assert(dishes[0].region.width > .1);
  });

  await test('a price equidistant from two dishes is left unassigned', () => {
    const result = parseDocument(posterLines([
      box('海胆', .30, .25, .18, .024), box('扇贝', .30, .35, .18, .024),
      box('30 元', .37, .30, .06, .024),
    ]));
    const dishes = result.sections.flatMap(section=>section.dishes);
    assert.equal(dishes.length,2);
    assert(dishes.every(dish=>dish.price===null));
  });

  await test('two complete prices on a visual row stay with their own dishes', () => {
    const rows = joinRows([
      box('海胆', .08, .22, .15, .025), box('68 元', .31, .22, .10, .027),
      box('真鲹 28 元', .55, .224, .24, .025),
    ]);
    assert.deepEqual(rows.map(row=>row.text),['海胆 68 元','真鲹 28 元']);
  });

  await test('a single price column keeps currency markers, units and sections out of dish names', () => {
    const blocks = [
      box('青柚前菜',.10,.10,.26,.024),box('¥22',.67,.104,.06,.022),box('O',.81,.104,.032,.025),
      box('甜蝦甘工ビ',.10,.20,.27,.024),box('¥18隻',.67,.204,.08,.022),
      box('鲜鱼刺身',.10,.25,.30,.024),box('¥36片',.67,.254,.08,.022),
      box('赤貝',.10,.30,.23,.024),box('v38R',.67,.304,.06,.022),
      box('海苔卷',.10,.35,.28,.024),box('¥25貫',.67,.354,.08,.022),
      box('飲品MAKASE',.10,.40,.29,.03),
      box('绿茶',.10,.45,.21,.024),box('¥12杯',.67,.454,.08,.022),
      box('梅子苏打',.10,.50,.29,.024),box('¥14',.67,.504,.05,.022),
      box('收藏并打卡享优惠 9.9元/份',.09,.57,.67,.032),
    ];
    const profile = findPriceColumn(blocks);
    assert(profile && profile.matches>=5);
    const extra = [box('¥38隻',.67,.303,.07,.022),box('刺 身',.10,.15,.17,.03)];
    const menu = parseDocument(layoutPriceColumn(blocks,profile,extra));
    const dishes = menu.sections.flatMap(section=>section.dishes);
    assert.deepEqual(dishes.map(dish=>dish.name),['青柚前菜','甜蝦甘エビ','鲜鱼刺身','赤貝','海苔卷','绿茶','梅子苏打']);
    assert.deepEqual(dishes.map(dish=>dish.price.amount),[22,18,36,38,25,12,14]);
    assert.equal(dishes[1].group,'刺身');
    assert.equal(dishes[1].price.unit,'只');
    assert.equal(dishes[3].price.unit,'只');
    assert.equal(dishes[4].price.unit,'贯');
    assert.equal(dishes[5].group,'饮品');
    assert.equal(formatPrice(dishes[1].price),'¥18／只');
    assert.equal(dishes[1].price.currency,null);
  });

  await test('two priced menus side by side do not activate the single column parser', () => {
    const blocks=Array.from({length:6},(_,index)=>{
      const y=.15+index*.045;
      return [box('鸡肉盖饭',.02,y,.27,.022),box('¥28',.36,y,.07,.02),
        box('海鲜乌冬',.53,y,.22,.022),box('¥42',.83,y,.07,.02)];
    }).flat();
    assert.equal(findPriceColumn(blocks),null);
  });
  await test('pasted bilingual and fixed-price menus retain units and groups', () => {
    const menu = parseDocument(textLines([
      'おまかせ 15,000 円／人前', '先付け', 'あじのなめろう', '追加', '海鲜啦面 24 元／碗',
      '真鲹握寿司／マアジの握り 28 元／两贯', '海胆 40',
    ].join('\n')));
    const [set, extras] = menu.sections;
    assert.equal(set.kind,'set');
    assert.equal(set.price.amount,15000);
    assert.equal(set.price.currency,'円');
    assert.equal(set.price.unit,'人前');
    assert.equal(set.dishes[0].group,'先付け');
    assert.equal(extras.kind,'extras');
    assert.equal(extras.dishes[0].name,'海鲜拉面');
    assert.equal(extras.dishes[0].price.amount,24);
    assert.equal(extras.dishes[1].price.count,2);
    assert.equal(extras.dishes[2].price.currency,null);
  });

  await test('ambiguous fish alias and exact ingredient lookups remain discoverable', () => {
    assert.deepEqual(findConcepts('アジ')[0].candidateIds,['maaji','meaji']);
    assert.equal(searchEntries('海胆','')[0].id,'sea-urchin');
    assert.equal(searchEntries('うに','')[0].id,'sea-urchin');
  });
  await test('encyclopedia entries point to useful introductions and traceable sources', () => {
    const filler = /^日语菜单可见|^日本农林水产省(?:的乡土料理目录)?收录了|^日本.+?的地方料理案例/u;
    for (const entry of entries) {
      assert(entry.summary.trim() && !filler.test(entry.summary), entry.id);
      assert(entry.statements.length && entry.statements.every(claim=>
        claim.sources.length && claim.sources.every(source=>sourceById.has(source))), entry.id);
      assert((entry.menuChoices ?? []).every(id=>entryById.has(id)), entry.id);
    }
    for (const edge of relations) {
      assert(entryById.has(edge.from) && entryById.has(edge.to));
      assert(edge.sources.length && edge.sources.every(source=>sourceById.has(source)));
    }
    assert.deepEqual(entryById.get('maguro').menuChoices,['akami','chutoro','otoro']);
    assert.equal(findConcepts('金枪鱼赤身握寿司')[0].candidateIds[0],'akami');
    assert.match(entryById.get('inari').summary,/豆腐皮/);
    assert.match(entryById.get('chan-chan').summary,/鲑鱼/u);
  });
} finally {
  await vite.close();
}
