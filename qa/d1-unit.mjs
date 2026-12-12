import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { allTools, tools, allToolRegistry } from '../src/tools.ts';
import { documentsPath, plannedDocumentTools, documentToolPath } from '../src/documents/registry.ts';
import { catalogContent, renderDocumentHtml } from '../src/documents/catalog.ts';
import { isDocumentPath, needsDocumentNavigation, documentCsp } from '../src/documents/privacy.ts';
import { validatePdfInputs, documentLimits, safeArtifactName } from '../src/documents/contracts.ts';
import { DocumentDispatcher } from '../src/documents/dispatcher.ts';
import { DocumentArtifacts } from '../src/documents/artifacts.ts';
import { verifiedPdfAssets } from '../scripts/pdf-assets.mjs';
const results = [];
async function test(name, fn) { await fn(); results.push(name); console.log('PASS', name); }
await test('legacy 12 tools, unified registry 25 unique entries; fourteen available document tools', () => {
  assert.equal(tools.length, 12); assert.equal(allTools.length, 25); assert.equal(allToolRegistry.size, 25);
  assert.deepEqual(allTools.filter(t => t.state === 'available' && t.sections.includes('documents')).map(t => t.id), ['photo-to-pdf','pdf-merge','pdf-split','pdf-rotate','pdf-organize','pdf-to-images','pdf-text','pdf-protect','pdf-unlock','pdf-compress','pdf-compress-target','pdf-watermark','pdf-signature','pdf-number']);
  assert.equal(plannedDocumentTools.length, 0);
});
const template = await readFile(new URL('../documents.html', import.meta.url), 'utf8');
for (const base of ['/', '/image-tools/']) for (const lang of ['ru', 'en']) {
  await test(`SSR catalog ${base} ${lang}: correct canonical, links and no planned tools`, () => {
    const html = renderDocumentHtml(template, lang, base, 'https://tools.goldlexx.ru');
    const path = base.slice(0,-1) + documentsPath(lang);
    assert.ok(html.includes(`<html lang="${lang}"`));
    assert.ok(html.includes(`href="https://tools.goldlexx.ru${path}"`));
    assert.ok(html.includes('Content-Security-Policy')); assert.ok(html.includes('no-referrer'));
    assert.ok(html.includes(`href="${base}${lang === 'en' ? 'en/' : ''}photo-to-pdf/"`));
    for (const planned of plannedDocumentTools) assert.ok(!html.includes(`href="${base.slice(0,-1)}${documentToolPath(planned.id,lang)}"`));
    const catalog = catalogContent(lang,base);
    assert.equal((catalog.match(/class="tool-card feat-card"/g) ?? []).length,4);
    assert.equal((catalog.match(/class="tool-card compact-tile"/g) ?? []).length,10);
    assert.ok(!html.includes('<!--DOCUMENT_'));
  });
  await test(`privacy routing ${base} ${lang}`, () => {
    const prefix = base + (lang === 'en' ? 'en/' : '');
    assert.ok(isDocumentPath(prefix+'photo-to-pdf/',base));
    assert.ok(isDocumentPath(prefix+'documents/pdf-merge/',base));
    assert.ok(!isDocumentPath(prefix+'compress/',base));
    assert.ok(needsDocumentNavigation(prefix+'compress/',prefix+'photo-to-pdf/',base));
    assert.ok(needsDocumentNavigation(prefix+'photo-to-pdf/',prefix+'compress/',base));
    assert.ok(!needsDocumentNavigation(prefix+'compress/',prefix+'crop/',base));
    assert.ok(!documentCsp.includes('https:')); assert.ok(!documentCsp.includes("'unsafe-eval'"));
  });
}
const valid = new File(['%PDF-1.7\n'], 'fixture.pdf', { type:'application/pdf' });
const invalid = new File(['notpdf'], 'bad.pdf', { type:'application/pdf' });
await test('input preflight accepts PDF signature and rejects false MIME', async () => { await validatePdfInputs([valid]); await assert.rejects(validatePdfInputs([invalid]), { code:'invalid-pdf' }); });
await test('input preflight reads a versioned PDF header near the start independently of the MIME type', async () => {
  const file = (prefix, header, type) => new File([' '.repeat(prefix), header], 'sample.pdf', { type });
  await validatePdfInputs([file(1015, '%PDF-1.7\n', 'application/octet-stream')]);
  await validatePdfInputs([file(4, '%PDF-2.0\r\n', '')]);
  await assert.rejects(validatePdfInputs([file(1024, '%PDF-1.7\n', 'application/pdf')]), { code:'invalid-pdf' });
  await assert.rejects(validatePdfInputs([file(4, '%PDF-not-a-header', 'application/pdf')]), { code:'invalid-pdf' });
});
await test('input preflight limits empty/oversize/count', async () => {
  await assert.rejects(validatePdfInputs([]),{code:'input-limit'});
  await assert.rejects(validatePdfInputs(Array(9).fill(valid)),{code:'input-limit'});
  const large = new File([new Uint8Array(documentLimits.totalBytes + 1)], 'big.pdf');
  await assert.rejects(validatePdfInputs([large]),{code:'input-limit'});
});
// Mock Worker is used ONLY to test transport/lifecycle, not PDF processing.
class Transport { terminated = false; onmessage=null; onerror=null; onmessageerror=null; postMessage(message){this.message=message;} terminate(){this.terminated=true;} emit(data){this.onmessage?.({data});} }
let transport;
const create = () => (transport = new Transport());
const job = {id:'1',operation:'inspect',files:[valid],options:{}};
await test('dispatcher progress, stale-id filter, BUSY, successful completion and worker termination (transport double)', async () => {
  const d = new DocumentDispatcher(create); let progress=0;
  const p = d.run(job,undefined,()=>progress++);
  transport.emit({id:'stale',type:'progress',progress:{stage:'read',completed:0,total:null}});
  transport.emit({id:'1',type:'progress',progress:{stage:'read',completed:0,total:null}});
  await assert.rejects(d.run(job),{code:'busy'});
  transport.emit({id:'1',type:'complete',result:{artifacts:[],pageCount:1}});
  assert.equal((await p).pageCount,1); assert.equal(progress,1); assert.ok(transport.terminated); assert.ok(!d.busy);
});
await test('dispatcher abort, retry, error, disposal (transport double)', async () => {
  const d = new DocumentDispatcher(create); const c = new AbortController();
  let p = d.run(job,c.signal); c.abort(); await assert.rejects(p,{code:'cancelled'}); assert.ok(transport.terminated);
  p=d.run(job); transport.emit({id:'1',type:'error',code:'password-required'}); await assert.rejects(p,{code:'password-required'});
  p=d.run(job); d.dispose(); await assert.rejects(p,{code:'cancelled'}); await assert.rejects(d.run(job),{code:'cancelled'});
});
await test('dispatcher rejects malformed artifact, no silent success (transport double)', async () => {
  const d=new DocumentDispatcher(create); const p=d.run(job); transport.emit({id:'1',type:'complete',result:{artifacts:[null]}}); await assert.rejects(p,{code:'result-limit'}); assert.ok(transport.terminated);
});
await test('Blob URL reuse/revocation and safe name', async () => {
  const a = new DocumentArtifacts(); const b = new Blob(['data']); const url = a.url(b); assert.equal(a.url(b),url);
  assert.equal(await (await fetch(url)).text(),'data'); a.clear(); await assert.rejects(fetch(url));
  a.dispose(); assert.throws(()=>a.url(b)); assert.ok(!safeArtifactName('../folder/name.pdf').includes('/'));
});
await test('optional asset absent accepted, unknown and partial packs rejected', async () => {
  const dir=await mkdtemp(join(tmpdir(),'d1-assets-')); const root=pathToFileURL(dir+'/');
  try { assert.deepEqual(await verifiedPdfAssets(new URL('not-here/',root)),[]); await mkdir(join(dir,'engine')); await writeFile(join(dir,'engine/qpdf.mjs'),'fake'); await assert.rejects(verifiedPdfAssets(root),/Unapproved PDF asset/); } finally { await rm(dir,{recursive:true,force:true}); }
});
console.log(`D1 unit tests: ${results.length} PASS; no PDF engine or browser verified here.`);
