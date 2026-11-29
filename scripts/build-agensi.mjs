#!/usr/bin/env node
// Packages commands and skills as standalone SKILL.md zips for the Agensi marketplace
// (one skill per zip; linked standards/checklists/templates copied into references/).
//
//   node scripts/build-agensi.mjs                 build the selection in agensi.config.json
//   node scripts/build-agensi.mjs --all           build every command and skill
//   node scripts/build-agensi.mjs --only=review,security
//   node scripts/build-agensi.mjs --flat          put SKILL.md at the zip root (default: <name>/SKILL.md)
//   node scripts/build-agensi.mjs --out=dir       output directory (default: dist/agensi)
//
// Sources are the canonical commands/ and skills/ folders, not plugins/moonlight/
// (the plugin copies are user-invoked only, which is wrong for a marketplace skill).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT, KEBAB, INSTALL_DIR, read, rel, loadCommands, loadSkills, frontmatter, mapOutsideFences,
  extractLinks, READ_ONLY_NOTICE, MODIFYING_NOTICE,
} from './lib.mjs';
import { createZip } from './zip.mjs';

export const CONFIG_FILE = 'agensi.config.json';
const REPO_URL_RE = /github\.com\/suresh123-git\/engineering-standards-plugin/i;
const LINK = /(\[[^\]]*\]\()([^)\s]+)(\))/g;
const isExternal = (t) => /^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(t);
const REF_DIR = 'references';

/** Resolve a link found in `sourceFile` to a repo-relative path (or null if outside the repo). */
function resolveLink(sourceFile, target) {
  const [file, anchor] = target.split('#');
  if (!file) return null;
  const r = path.relative(ROOT, path.resolve(path.dirname(sourceFile), file)).split(path.sep).join('/');
  return r.startsWith('..') ? null : { r, anchor };
}

/** Rewrite internal links in `text` (from `sourceFile`, placed at `placedAt` inside the package). */
function rewrite(text, sourceFile, placedAt, included) {
  return mapOutsideFences(text, (line) =>
    line.replace(LINK, (all, open, target, close) => {
      if (isExternal(target)) return all;
      const res = resolveLink(sourceFile, target);
      if (!res || !included.has(res.r)) return all.slice(1, all.indexOf('](')); // keep the label only
      const to = `${REF_DIR}/${res.r}`;
      const relTo = path.posix.relative(path.posix.dirname(placedAt), to) || path.posix.basename(to);
      return `${open}${relTo}${res.anchor ? '#' + res.anchor : ''}${close}`;
    }),
  );
}

/** Collect every repo file the item links to, following links inside standards/checklists. */
function collectReferences(item) {
  const included = new Set();
  const queue = extractLinks(item.body).map((t) => resolveLink(item.file, t)).filter(Boolean).map((x) => x.r);
  while (queue.length) {
    const r = queue.shift();
    if (included.has(r) || !fs.existsSync(path.join(ROOT, r))) continue;
    if (!/^(standards|checklists|templates)\//.test(r)) continue;
    included.add(r);
    if (r.startsWith('templates/')) continue; // templates contain placeholder links
    const full = path.join(ROOT, r);
    for (const t of extractLinks(read(full))) {
      const res = resolveLink(full, t);
      if (res) queue.push(res.r);
    }
  }
  return included;
}

const COMPANION_NOTE = [
  '',
  '## Companion skills',
  '',
  'This skill mentions related skills (such as `stack-*`, `code-review`, `secure-coding`) and commands (such as `/refactor`, `/implement`) from the same engineering-standards collection. Use them if they are installed; otherwise apply the same guidance directly, and only for technologies the project actually uses.',
  '',
].join('\n');

function renderCommand(cmd) {
  const notice = cmd.data.mode === 'read-only' ? READ_ONLY_NOTICE : MODIFYING_NOTICE;
  const lines = cmd.body.trim().split('\n');
  const h1 = lines.findIndex((l) => /^#\s+/.test(l));
  lines.splice(h1 + 1, 0, '', `> ${notice}`, '>', '> **User input:** $ARGUMENTS', '');
  const footer = [
    '',
    '## Shared Requirements',
    '',
    '- Run [project context discovery](../../standards/global/project-discovery.md) first.',
    '- Follow the [safety rules](../../standards/global/safety-rules.md); audit-style output uses the [findings format](../../standards/global/review-findings.md).',
    '- Project conventions override generic advice unless they cause a concrete problem; never force a framework or architecture the project does not use.',
    '',
  ];
  return lines.join('\n') + '\n' + footer.join('\n');
}

/** Build the in-memory package for one command or skill. */
export function planPackage(item, kind) {
  const name = item.data.name;
  // Command footers link relative to commands/<category>/<name>.md, which the footer paths assume.
  const body = kind === 'command' ? renderCommand(item) : item.body.trim() + '\n';
  const withBody = { ...item, body };
  const included = collectReferences(withBody);

  let skillMd = rewrite(body, item.file, 'SKILL.md', included);
  if (kind === 'command' || /`stack-/.test(skillMd)) skillMd = skillMd.trimEnd() + '\n' + COMPANION_NOTE;

  const fm = { name, description: item.data.description };
  if (kind === 'command' && item.data['argument-hint']) fm['argument-hint'] = item.data['argument-hint'];

  const files = [{ path: 'SKILL.md', content: frontmatter(fm) + skillMd }];
  for (const r of [...included].sort()) {
    const full = path.join(ROOT, r);
    const placedAt = `${REF_DIR}/${r}`;
    const text = r.startsWith('templates/') ? read(full) : rewrite(read(full), full, placedAt, included);
    files.push({ path: placedAt, content: text });
  }
  return { name, kind, description: item.data.description, source: rel(item.file), files };
}

/** Structural checks on a package; returns a list of problems. */
export function checkPackage(pkg) {
  const problems = [];
  const p = (m) => problems.push(`[${pkg.name}] ${m}`);
  if (!KEBAB.test(pkg.name) || pkg.name.length > 64) p('name must be lowercase kebab-case, ≤ 64 chars');
  if (!pkg.description || pkg.description.length > 1024) p('description missing or > 1024 chars');
  const paths = new Set(pkg.files.map((f) => f.path));
  for (const f of pkg.files) {
    if (f.content.includes('${CLAUDE_PLUGIN_ROOT}') || f.content.includes(`${INSTALL_DIR}/`)) p(`${f.path}: install-path link left over`);
    if (REPO_URL_RE.test(f.content)) p(`${f.path}: links to the source repository (not allowed in Agensi packages)`);
    if (f.path.startsWith(`${REF_DIR}/templates/`)) continue;
    for (const t of extractLinks(f.content)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(f.path), t.split('#')[0]));
      if (!paths.has(target)) p(`${f.path}: broken link → ${t}`);
    }
  }
  return problems;
}

export function loadItems() {
  const items = new Map();
  for (const c of loadCommands()) items.set(c.data.name, { item: c, kind: 'command' });
  for (const s of loadSkills()) items.set(s.data.name, { item: s, kind: 'skill' });
  return items;
}

export function selectNames(argv, items) {
  if (argv.includes('--all')) return [...items.keys()].sort();
  const only = argv.find((a) => a.startsWith('--only='));
  if (only) return only.slice(7).split(',').map((s) => s.trim()).filter(Boolean);
  const cfgPath = path.join(ROOT, CONFIG_FILE);
  if (!fs.existsSync(cfgPath)) throw new Error(`${CONFIG_FILE} not found; pass --all or --only=<names>`);
  return JSON.parse(read(cfgPath)).include;
}

function main(argv) {
  const items = loadItems();
  const names = selectNames(argv, items);
  const flat = argv.includes('--flat');
  const outArg = argv.find((a) => a.startsWith('--out='));
  const outDir = path.resolve(ROOT, outArg ? outArg.slice(6) : 'dist/agensi');

  const unknown = names.filter((n) => !items.has(n));
  if (unknown.length) {
    console.error(`Unknown command/skill name(s): ${unknown.join(', ')}`);
    process.exit(1);
  }
  const pkgs = names.map((n) => planPackage(items.get(n).item, items.get(n).kind));
  const problems = pkgs.flatMap(checkPackage);
  if (problems.length) {
    console.error('Agensi packaging failed:');
    problems.forEach((m) => console.error(`  ✗ ${m}`));
    process.exit(1);
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  const rows = [];
  for (const pkg of pkgs) {
    for (const f of pkg.files) {
      const full = path.join(outDir, pkg.name, f.path);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, f.content);
    }
    const zip = createZip(pkg.files.map((f) => ({ path: flat ? f.path : `${pkg.name}/${f.path}`, content: f.content })));
    fs.writeFileSync(path.join(outDir, `${pkg.name}.zip`), zip);
    rows.push(`| \`${pkg.name}\` | ${pkg.kind} | ${pkg.files.length} | ${(zip.length / 1024).toFixed(1)} KB | ${pkg.description} |`);
  }
  fs.writeFileSync(
    path.join(outDir, 'LISTINGS.md'),
    ['# Agensi packages', '', '| Skill | From | Files | Zip | Description |', '|---|---|---|---|---|', ...rows, ''].join('\n'),
  );
  console.log(`Agensi: ${pkgs.length} package(s) → ${path.relative(ROOT, outDir) || outDir}/ (${flat ? 'flat' : 'folder'} zips)`);
  for (const pkg of pkgs) console.log(`  ${pkg.name}.zip  (${pkg.files.length} files)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
