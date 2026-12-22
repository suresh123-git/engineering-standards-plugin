import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadItems, loadConfig, checkConfig, planAll, planPackage, checkPackage, applyRenames, mentionedCompanions,
} from '../scripts/build-agensi.mjs';
import { createZip, readZip, crc32 } from '../scripts/zip.mjs';

const items = loadItems();
const cfg = loadConfig();
const skillMd = (pkg) => pkg.files.find((f) => f.path === 'SKILL.md').content;

test('crc32 matches the reference value', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('zip round trip preserves paths and content and is deterministic', () => {
  const entries = [
    { path: 'demo/SKILL.md', content: '---\nname: demo\n---\n# Demo\n' },
    { path: 'demo/references/a.md', content: 'ünïcode ✓\n'.repeat(50) },
  ];
  const zip = createZip(entries);
  assert.deepEqual(readZip(zip), entries);
  assert.ok(createZip(entries).equals(zip));
});

test('agensi.config.json is valid', () => {
  assert.deepEqual(checkConfig(cfg, items), []);
});

test('every command and skill packages cleanly with the configured listings', () => {
  for (const pkg of planAll([...items.keys()], items, cfg)) assert.deepEqual(checkPackage(pkg), []);
});

test('a listing renames the package, its title and its own invocations, and ships the example', () => {
  const [pkg] = planAll(['review'], items, cfg);
  const md = skillMd(pkg);
  assert.equal(pkg.name, cfg.listings.review.name);
  assert.match(md, new RegExp(`^---\nname: "${cfg.listings.review.name}"\ndescription: ".*Use when`));
  assert.match(md, new RegExp(`^# ${cfg.listings.review.title}$`, 'm'));
  assert.doesNotMatch(md, /(^|[\s`])\/review(?![a-z-])/m);
  assert.match(md, /\(references\/example-output\.md\)/);
  assert.ok(pkg.files.some((f) => f.path === 'references/example-output.md'));
  assert.doesNotMatch(md, /CLAUDE_PLUGIN_ROOT|\.engineering-standards\//);
});

test('commands without a listing still get a readable title instead of "/name"', () => {
  const { item, kind } = items.get('debug');
  assert.match(skillMd(planPackage(item, kind)), /^# Debug$/m);
});

test('the companion note lists only names the skill actually mentions', () => {
  const known = new Set(['refactor', 'implement', 'code-review', 'secure-coding']);
  assert.deepEqual(mentionedCompanions('Use `/refactor` and `stack-*`; see `code-review`.', 'self', known), ['/refactor', 'code-review', 'stack-*']);
  const [migration] = planAll(['migration'], items, cfg);
  assert.doesNotMatch(skillMd(migration), /secure-coding|`\/implement`/);
});

test('applyRenames rewrites invocations and backticked names but not longer words', () => {
  const renames = new Map([['review', 'senior-code-review']]);
  assert.equal(
    applyRenames('Run `/review src` then /review; not /review-all or /pr-review; skill `review`.', renames),
    'Run `/senior-code-review src` then /senior-code-review; not /review-all or /pr-review; skill `senior-code-review`.',
  );
});

test('stack skills are packaged under their skill name, not their source folder', () => {
  const { item, kind } = items.get('stack-postgresql');
  assert.equal(planPackage(item, kind).name, 'stack-postgresql');
});
