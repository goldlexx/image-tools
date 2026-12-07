// Real PDF-lib diagnostic in a dedicated Worker, isolated Vite dev fixture only.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium, firefox, webkit } from 'playwright';
import { PDFDocument } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
const server = await createServer({ configFile:false, root:process.cwd(), server:{host:'127.0.0.1',port:0}, worker:{format:'es'} });
await server.listen(); const address=server.httpServer.address(); const url=`http://127.0.0.1:${address.port}/qa/d1-worker.html`;
try {
  const pdf=await PDFDocument.create();pdf.addPage();pdf.addPage();const bytes=await pdf.save();
  for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
    const browser=await engine.launch();
    try {
      const page=await browser.newPage();await page.goto(url);await page.waitForFunction(()=>typeof window.d1Inspect==='function');
      const inspect=(b,abort=false)=>page.evaluate(({bytes,abort})=>window.d1Inspect(bytes,abort),{bytes:Array.from(b),abort});
      assert.deepEqual(await inspect(bytes),{pageCount:2,artifacts:[]});
      assert.deepEqual(await inspect(await readFile('qa/fixtures/d1-protected.pdf')),{code:'password-required'});
      assert.deepEqual(await inspect(await readFile('qa/fixtures/d1-damaged.pdf')),{code:'invalid-pdf'});
      assert.deepEqual(await inspect(bytes,true),{code:'cancelled'});
      await page.locator('[data-doc-input]').setInputFiles({name:'two.pdf',mimeType:'application/pdf',buffer:Buffer.from(bytes)});
      await page.locator('[data-doc-run]').click();await page.waitForFunction(()=>document.querySelector('[data-doc-status]')?.textContent==='Pages: 2');
      await page.locator('[data-doc-clear]').click();assert.equal(await page.locator('[data-doc-files] li').count(),0);
      console.log('PASS',name,'real PDF-lib dedicated Worker, protected/damaged/cancel, workspace');
    }finally{await browser.close();}
  }
}finally{await server.close();}
