// content 폴더의 개념 글과 번역을 읽어 한 덩어리로 만든다.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './load.mjs';

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const dir = join(ROOT, 'content/concepts');

export const EXAMS = json(join(ROOT, 'tools/exams.json'));

/** 개념 목록(outline.tsv)의 이름·묶음·과제에 개념 글(json)을 합친다. */
export function readConcepts() {
  const rows = readFileSync(join(dir, 'outline.tsv'), 'utf8').replace(/\r/g, '').trim().split('\n').slice(1).map((l) => l.split('\t'));
  const out = { outline: rows.map(([id, term, en, group, dva, saa]) => ({ id, term, en, group, tasks: { ...(dva && { dva }), ...(saa && { saa }) } })), texts: new Map(), comparisons: [], relations: [], dup: [] };
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const d = json(join(dir, f));
    for (const c of d.concepts || []) { if (out.texts.has(c.id)) out.dup.push(c.id); out.texts.set(c.id, { ...c, file: f }); }
    out.comparisons.push(...(d.comparisons || []));
    out.relations.push(...(d.relations || []));
  }
  return out;
}

export const readOptional = (file, fallback) => (existsSync(join(ROOT, file)) ? json(join(ROOT, file)) : fallback);
