// How much of the panel the checks ran: node coverage.mjs <folder> [least per cent]. A line counts when all of it ran.
import {readFileSync, readdirSync} from 'node:fs';
const [folder, least = 0] = process.argv.slice(2);
const files = new Map();
for (const file of readdirSync(folder).filter(name => /^panel\..*json$/.test(name))) {
  for (const {url, source: text, functions} of JSON.parse(readFileSync(`${folder}/${file}`))) {
    const name = url.match(/\/(panel|describe)\.js/)?.[0].slice(1);
    // A page that is left at once takes the source with it.
    if (!name || !text) continue;
    if (!files.has(name)) files.set(name, {source: text, ran: new Uint8Array(text.length)});
    const {source, ran} = files.get(name);
    if (text !== source) throw new Error(`${file} is about another ${name}`);
    const here = new Uint8Array(source.length).fill(1);
    for (const {ranges} of functions) for (const {startOffset, endOffset, count} of ranges) here.fill(count ? 1 : 0, startOffset, endOffset);
    here.forEach((yes, i) => { ran[i] |= yes; });
  }
}
for (const [name, {source, ran}] of files) {
  let at = 0, all = 0, missed = 0;
  source.split('\n').forEach((line, i) => {
    const from = at;
    at += line.length + 1;
    if (!/\w/.test(line) || /^\s*(\/\/|\/?\*)/.test(line)) return;
    all++;
    const gap = [...line].findIndex((sign, j) => /\w/.test(sign) && !ran[from + j]);
    if (gap < 0) return;
    missed++;
    console.log(`${i + 1}: ${line.slice(gap).trim().slice(0, 110)}`);
  });
  const share = 100 * (1 - missed / all);
  console.log(`${name}: ${all} lines, ${missed} missed, ${share.toFixed(1)} %`);
  if (share < +least) process.exitCode = 1;
}
if (files.size < 2) throw new Error('The checks did not reach the panel');
