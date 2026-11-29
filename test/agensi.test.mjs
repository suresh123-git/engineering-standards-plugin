import test from 'node:test';
import assert from 'node:assert/strict';
import { loadItems, planPackage, checkPackage, selectNames } from '../scripts/build-agensi.mjs';
import { createZip, readZip, crc32 } from '../scripts/zip.mjs';

const items = loadItems();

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

test('every command and skill packages cleanly for Agensi', () => {
  for (const { item, kind } of items.values()) {
    assert.deepEqual(checkPackage(planPackage(item, kind)), []);
  }
});

test('a command package is self-contained with name, description and references', () => {
  const { item, kind } = items.get('review');
  const pkg = planPackage(item, kind);
  const skill = pkg.files.find((f) => f.path === 'SKILL.md').content;
  assert.match(skill, /^---\nname: "review"\ndescription: ".+"\n/);
  assert.match(skill, /\(references\/standards\/global\/review-findings\.md\)/);
  assert.ok(pkg.files.some((f) => f.path === 'references/standards/global/review-findings.md'));
  assert.doesNotMatch(skill, /CLAUDE_PLUGIN_ROOT|\.engineering-standards\//);
});

test('stack skills are packaged under their skill name, not their source folder', () => {
  const { item, kind } = items.get('stack-postgresql');
  assert.equal(planPackage(item, kind).name, 'stack-postgresql');
});

test('agensi.config.json only names existing commands or skills', () => {
  for (const n of selectNames([], items)) assert.ok(items.has(n), `unknown name in agensi.config.json: ${n}`);
});
