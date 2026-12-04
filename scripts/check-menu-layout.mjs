import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });

try {
  const { joinRows, posterLines } = await vite.ssrLoadModule('/src/posterLayout.ts');
  const { findPriceColumn, layoutPriceColumn } = await vite.ssrLoadModule('/src/tableLayout.ts');
  const { horizontalMenuLines } = await vite.ssrLoadModule('/src/horizontalLayout.ts');
  const { dealMenuLines } = await vite.ssrLoadModule('/src/dealLayout.ts');
  const { findVerticalFrame, verticalMenuLines } = await vite.ssrLoadModule('/src/verticalLayout.ts');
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


  await test('deal screenshots separate checkout amounts and text from the selected set', () => {
    const screenshot = [
      box('单人餐',.12,.13,.10,.026),box('¥299',.13,.18,.06,.023),box('¥189',.63,.18,.06,.023),
      box('山岛',.08,.22,.06,.024),box('Omakase 御献立>',.10,.26,.28,.024),
      box('(1份)',.76,.26,.055,.024),box('¥399',.90,.26,.065,.024),
      box('先付',.06,.31,.08,.025),box('柚子豆腐 >',.10,.36,.20,.025),
      box('酒肴',.06,.41,.08,.025),box('味噌茄子',.10,.46,.19,.025),
      box('鮨',.06,.51,.05,.025),box('比目鱼〉推荐菜 TOP.2',.10,.56,.48,.025),
      box('时令鱼',.10,.61,.19,.025),box('时令鱼',.10,.66,.19,.025),box('8',.93,.66,.023,.016),
      box('加入购物车',.43,.89,.18,.030),box('立即团购',.76,.89,.20,.027),box('折后 ¥299',.76,.925,.20,.027),
      ...[.36,.46,.56,.61,.66].map(y=>box('（1贯）',.76,y,.07,.025)),
      ...[.36,.46,.56,.61].map(y=>box('¥0',.92,y,.04,.025)),
    ];
    assert.equal(dealMenuLines(screenshot.filter(block=>block.text!=='立即团购')),null);
    const lines = dealMenuLines(screenshot);
    assert(lines);
    const menu = parseDocument(lines);
    const [set] = menu.sections;
    assert.equal(menu.sections.length,1);
    assert.equal(menu.restaurant,'山岛');
    assert.equal(set.title,'Omakase 御献立');
    assert.equal(set.price.amount,399);
    assert.equal(set.offerPrice.amount,299);
    assert.deepEqual(set.dishes.map(({name,group,portion,price})=>[name,group,portion,price?.amount]),[
      ['柚子豆腐','先付','1贯',0],['味噌茄子','酒肴','1贯',0],
      ['比目鱼','鮨','1贯',0],['时令鱼','鮨','1贯',0],['时令鱼','鮨','1贯',undefined],
    ]);
  });


  await test('repeated price pairs keep two neighboring menus independent', () => {
    const rows = [
      box('前菜',.08,.13,.12,.035),box('飲品',.56,.13,.10,.035),
      box('清酒蒸贝',.08,.23,.21,.032),box('¥46',.36,.23,.07,.03),
      box('青梅气泡茶',.56,.23,.25,.032),box('¥26',.88,.23,.07,.030),
      box('醋拌裙带菜',.08,.33,.24,.033),box('¥29',.36,.33,.07,.03),
      box('烤米拿铁',.56,.334,.19,.028),box('¥31',.88,.334,.07,.028),
      box('云岭小盏',.08,.43,.16,.031),box('扫码查看点单详情',.56,.50,.29,.03),
    ];
    const [section] = parseDocument(horizontalMenuLines(rows)).sections;
    assert.deepEqual(section.dishes.map(({name,group,price})=>[name,group,price?.amount]),[
      ['清酒蒸贝','前菜',46],['醋拌裙带菜','前菜',29],['云岭小盏','前菜',undefined],
      ['青梅气泡茶','饮品',26],['烤米拿铁','饮品',31],
    ]);
  });

  await test('isolated package prices and quantities survive filtering of platform and promotional copy', () => {
    const rows = [
      box('19:08',.08,.08,.08,.022),box('品牌故事',.56,.14,.14,.03),
      box('秋月双人套餐',.08,.21,.25,.035),box('128 元／位',.08,.27,.14,.025),
      box('先付',.08,.34,.07,.025),box('盐渍山药',.08,.40,.20,.025),box('(2份)',.72,.40,.06,.024),
      box('炙烧鳗鱼',.08,.48,.20,.025),box('>',.29,.48,.02,.024),box('人气菜 NO.2',.33,.48,.17,.024),
      box('温馨提示',.07,.80,.18,.022),box('扫码查看时令寿司',.36,.84,.24,.022),box('立即下单',.62,.90,.18,.026),
    ];
    const [set] = parseDocument(horizontalMenuLines(rows)).sections;
    assert.equal(set.price.amount,128);
    assert.equal(set.price.unit,'位');
    assert.deepEqual(set.dishes.map(dish=>[dish.name,dish.portion]),[['盐渍山药','2份'],['炙烧鳗鱼',undefined]]);
  });

  await test('checkout amounts may be in separate boxes and ambiguous offers stay unset', () => {
    const rows = [
      box('晚间会席套餐',.08,.24,.30,.032),box('¥500',.88,.24,.08,.030),
      box('先付',.06,.31,.08,.026),
      ...['山药豆腐','萝卜味噌','银叶小卷'].flatMap((name,index)=>{
        const y=.35+.075*index;
        return [box(name,.08,y,.20,.028),box('2份',.65,y,.06,.026),box('套餐內',.80,y,.12,.026)];
      }),
      box('马上购买',.68,.86,.20,.030),box('券后价',.68,.91,.11,.023),box('¥399',.82,.91,.10,.026),
    ];
    const [set] = parseDocument(dealMenuLines(rows)).sections;
    assert.equal(set.price.amount,500);
    assert.equal(set.offerPrice.amount,399);
    assert(set.dishes.every(dish=>dish.price===null && dish.portion==='2份'));
    const [conflict] = parseDocument(dealMenuLines([...rows,box('到手价 ¥410',.71,.951,.19,.024)])).sections;
    assert.equal(conflict.offerPrice,undefined);
    const [cropped] = parseDocument(dealMenuLines(rows.slice(0,-3))).sections;
    assert.equal(cropped.price.amount,500);
    assert.equal(cropped.offerPrice,undefined);
    assert.equal(cropped.dishes.length,3);
  });

  await test('vertical menu layout follows the heading row and attaches the wine price to extras', () => {
    const headings = ['先付','椀物','向付','菓子'];
    const slanted = headings.map((text,index)=>{
      const x = .80-index*.17, y = .44+index*.038;
      return {...box(text,x,y,.047,.08),corners:[[x,y+.01],[x+.032,y],[x+.047,y+.07],[x+.015,y+.08]]};
    });
    assert.equal(findVerticalFrame(slanted.slice(0,3),{width:1000,height:1000}),null);
    const frame = findVerticalFrame(slanted,{width:1000,height:1000});
    assert(frame && frame.horizontal < 0 && frame.vertical > 0);
    const upright = {...frame, horizontal:0, vertical:0, top:0, left:0, width:1000, height:500, heading:40, headingHeight:42};
    const boxes = [
      box('品牌故事',.31,.02,.23,.055),
      ...headings.map((text,index)=>box(text,.84-index*.18,.04,.026,.080)),
      box('昆布豆腐',.84,.17,.028,.15),box('海苔清汤',.66,.17,.028,.15),
      box('赤贝',.48,.17,.028,.10),box('比目鱼',.39,.17,.028,.13),
      box('抹茶冰糕',.30,.17,.028,.14),
      box('如需佐餐酒',.28,.81,.16,.06),box('另加 ¥98／位（三杯）',.48,.81,.30,.06),
      box('起泡酒',.43,.89,.08,.04),box('清酒',.55,.89,.08,.04),box('梅酒',.67,.89,.08,.04),
      box('关注公众号',.18,.90,.18,.04),
    ];
    const menu = parseDocument(verticalMenuLines(boxes,upright,{width:1000,height:1000},[]));
    const [set,extras] = menu.sections;
    assert.equal(set.price,null);
    assert.deepEqual(set.dishes.map(dish=>[dish.group,dish.name]),[
      ['先付','昆布豆腐'],['椀物','海苔清汤'],['向付','赤贝'],['向付','比目鱼'],['菓子','抹茶冰糕'],
    ]);
    assert.equal(extras.kind,'extras');
    assert.equal(extras.dishes[0].name,'佐餐酒(起泡酒、清酒、梅酒)');
    assert.equal(extras.dishes[0].price.amount,98);
    assert.equal(extras.dishes[0].price.unit,'位');
    assert.equal(extras.dishes[0].portion,'3杯');
  });

  await test('ambiguous fish alias and exact ingredient lookups remain discoverable', () => {
    assert.deepEqual(findConcepts('アジ')[0].candidateIds,['maaji','meaji']);
    assert.equal(searchEntries('海胆','')[0].id,'sea-urchin');
    assert.equal(searchEntries('うに','')[0].id,'sea-urchin');
  });
  await test('menu names link the named ingredients and cooking terms', () => {
    const examples = [
      ['备长碳炙松叶蟹腿', ['binchotan','aburi','matsuba-crab']],
      ['牡丹蝦天麩羅', ['botan-shrimp','tempura']],
      ['縞鰺お造り', ['shimaaji','sashimi']],
      ['牛舌和牛烧肉拼盘', ['beef-tongue','wagyu','yakiniku']],
      ['蟹肉茶泡饭', ['ochazuke']],
      ['木棉豆腐涮涮锅', ['momen-tofu','shabu-shabu']],
    ];
    for(const [label,ids] of examples){
      assert.deepEqual(findConcepts(label).flatMap(concept=>concept.candidateIds),ids,label);
    }
    assert.deepEqual(findConcepts('油甘鱼')[0].candidateIds,['oil-amberjack-name']);
    const [section]=parseDocument(textLines('刺身套餐 268 元\n赤贝刺身')).sections;
    assert.equal(section.kind,'set');
    assert.equal(section.price.amount,268);
  });
  await test('poster dish names expose both the cooking method and the specific ingredients', () => {
    const examples = [
      ['角煮猪五花', ['kakuni','pork-belly']],
      ['日式软煮章鱼', ['yawarakani','tako']],
      ['南方蓝鳍金枪鱼大腩', ['southern-bluefin','otoro']],
      ['爆盛糟渍红虾', ['zao-marinade','red-shrimp-menu']],
      ['芝麻渍肥嫩真鲹', ['gomazuke','maaji']],
      ['白玉团子红豆甜汤', ['shiratama-dango','azuki-dessert-soup']],
    ];
    for (const [dish,ids] of examples)
      assert.deepEqual(findConcepts(dish).flatMap(concept=>concept.candidateIds),ids,dish);
    assert(!findConcepts('牛大腩').some(concept=>concept.candidateIds.includes('otoro')));
    const items = posterLines([box('芝麻渍肥嫩真修',.16,.18,.28,.04),box('黄尾师鱼双味',.55,.35,.22,.045)]);
    assert.deepEqual(items.map(item=>item.text),['芝麻渍肥嫩真鲹','黄尾鰤鱼双味']);
    assert.deepEqual(findConcepts('金吉鱼')[0].candidateIds,['kichiji']);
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
