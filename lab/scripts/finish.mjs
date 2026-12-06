// The artifact host wraps the page in its own <!doctype>/<html>/<head>/<body> skeleton (with charset and viewport),
// so strip those from the single-file build, outside script and style blocks only.
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../dist/index.html', import.meta.url);
let html = readFileSync(file, 'utf8');
const parts = html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>)/i);
html = parts.map((p, i) => i % 2 ? p : p
  .replace(/<!doctype html>/i, '').replace(/<\/?html\b[^>]*>/gi, '').replace(/<\/?head>/gi, '').replace(/<\/?body>/gi, '')
  .replace(/<meta charset="utf-8">/i, '').replace(/<meta name="viewport"[^>]*>/i, '').replace(/\n{2,}/g, '\n')).join('').trim() + '\n';
html = '<meta charset="utf-8">\n' + html;  // redundant inside the host's skeleton, needed when the file is opened on its own
// the page has one script block; a "</script" inside the bundle would end it early
if ((html.match(/<\/script/gi) || []).length !== 1) throw new Error('expected exactly one </script> in the page');
if (!html.includes('<title>')) throw new Error('title missing');
writeFileSync(file, html);
console.log(`dist/index.html: ${(html.length / 1024 / 1024).toFixed(2)} MB (artifact limit 16 MB)`);
