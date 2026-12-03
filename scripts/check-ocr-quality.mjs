import { readFileSync } from 'node:fs';

function indexRows(model, label) {
  if (!Array.isArray(model?.scored) || model.scored.length === 0) {
    throw new Error(label + ' has no scored menu fixtures');
  }
  const rows = new Map();
  for (const row of model.scored) {
    const validPrices = prices => Array.isArray(prices) && prices.every(price => typeof price === 'string');
    if (!row.name || rows.has(row.name) || !Number.isInteger(row.edits) || row.edits < 0 ||
        !Number.isInteger(row.characters) || row.characters < 1 ||
        !validPrices(row.expectedPrices) || !validPrices(row.actualPrices)) {
      throw new Error(label + ' has an invalid or duplicate fixture');
    }
    rows.set(row.name, row);
  }
  return rows;
}

const equalPrices = (first, second) =>
  first.length === second.length && first.every((price, index) => price === second[index]);

function compare({ baseline, tuned }) {
  const before = indexRows(baseline, 'Baseline');
  const after = indexRows(tuned, 'Candidate');
  // The benchmark names declare the language of each fixture.
  const groups = new Map([
    ['all', { before: 0, after: 0, characters: 0, count: 0 }],
    ['Chinese', { before: 0, after: 0, characters: 0, count: 0 }],
    ['Japanese', { before: 0, after: 0, characters: 0, count: 0 }],
    ['Bilingual', { before: 0, after: 0, characters: 0, count: 0 }],
  ]);
  if (before.size !== after.size) throw new Error('The compared runs have different fixture counts');
  const issues = [];
  let confirmedPrices = 0;
  for (const [name, original] of before) {
    const candidate = after.get(name);
    if (!candidate || original.characters !== candidate.characters ||
        !equalPrices(original.expectedPrices, candidate.expectedPrices)) {
      throw new Error('Fixture differs between runs: ' + name);
    }
    const language = /双语|中日/u.test(name) ? 'Bilingual' : /中文/u.test(name) ? 'Chinese' : /日文/u.test(name) ? 'Japanese' : null;
    for (const key of language ? ['all', language] : ['all']) {
      const group = groups.get(key);
      group.before += original.edits;
      group.after += candidate.edits;
      group.characters += original.characters;
      group.count++;
    }
    if (!original.expectedPrices.length) continue;
    if (!equalPrices(original.expectedPrices, original.actualPrices)) continue;
    confirmedPrices++;
    if (!equalPrices(candidate.expectedPrices, candidate.actualPrices)) {
      issues.push('Previously correct amount, currency, or unit changed: ' + name);
    }
  }
  for (const [name, group] of groups) {
    if (!group.count) issues.push('No fixtures in group: ' + name);
    else if (group.after > group.before) issues.push(name + ' has more character errors: ' + group.before + ' → ' + group.after);
  }
  if (!confirmedPrices) issues.push('No previously correct price rows to check');
  return { passed: issues.length === 0, fixtures: before.size, confirmedPrices, groups: Object.fromEntries(groups), issues };
}

try {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: node scripts/check-ocr-quality.mjs <browser-comparison.json>');
  const evidence = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''));
  const result = compare(evidence);
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.passed ? 0 : 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
