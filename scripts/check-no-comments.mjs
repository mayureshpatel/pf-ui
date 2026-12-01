import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const DIRECTIVE = /^(\/\/|\/\*)\s*(eslint-disable|eslint-enable|@ts-(expect-error|ignore|nocheck)|prettier-ignore)/;
const roots = ['e2e', 'playwright.config.ts', 'src'];
const skip = ['src/app/generated'];

const walk = (path) => {
  if (skip.some((s) => path.startsWith(s))) return [];
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((name) => walk(join(path, name)));
};

const tsComments = (file, text) => {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found = new Map();
  const add = (list) => (list || []).forEach((r) => found.set(r.pos, r));
  const visit = (node) => {
    add(ts.getLeadingCommentRanges(text, node.getFullStart()));
    add(ts.getTrailingCommentRanges(text, node.getEnd()));
    node.getChildren(sf).forEach(visit);
  };
  visit(sf);
  add(ts.getLeadingCommentRanges(text, sf.endOfFileToken.getFullStart()));
  return [...found.values()].filter((r) => !DIRECTIVE.test(text.slice(r.pos, r.end))).map((r) => r.pos);
};

const cssComments = (text) => [...text.matchAll(/\/\*/g)].map((m) => m.index);

const htmlComments = (file, text) => {
  const markup = [...text.matchAll(/<!--/g)].map((m) => m.index);
  const scripts = [...text.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/g)].flatMap((m) => {
    const start = m.index + m[1].length;
    return tsComments(`${file}.js`, m[2]).map((pos) => start + pos);
  });
  return [...markup, ...scripts];
};

const standaloneHtml = ['src/index.html'];

const violations = [];
for (const file of roots.flatMap((root) => walk(root))) {
  const isTs = file.endsWith('.ts') && !file.startsWith('src/');
  const isCss = file.endsWith('.css') || file.endsWith('.scss');
  const isHtml = standaloneHtml.includes(file);
  if (!isTs && !isCss && !isHtml) continue;
  const text = readFileSync(file, 'utf8');
  const found = isTs
    ? tsComments(file, text)
    : isHtml
      ? htmlComments(file, text)
      : cssComments(text);
  for (const pos of found) {
    const line = text.slice(0, pos).split('\n').length;
    violations.push(`${file}:${line}`);
  }
}

if (violations.length > 0) {
  console.error('Comments are not allowed in code:');
  violations.forEach((v) => console.error(`  ${v}`));
  process.exit(1);
}
console.log('check-no-comments: OK');
