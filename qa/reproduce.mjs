import { chromium, firefox, webkit } from 'playwright';
import { resolve } from 'node:path';

const [url, fixtures] = process.argv.slice(2);
const scenarios = [
  ['12mp-photo.png','0'], ['24mp-landscape-q99.jpg','2560'],
  ['24mp-portrait-q85.jpg','2560'], ['24mp-8kchunks.png','1200'],
  ['large-metadata-600k.jpg','0'], ['12mp-photo.jpg','1200'], ['24mp-exif6.jpg','1200'],
];
for (const engine of [chromium, firefox, webkit]) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({viewport:{width:360,height:740}, acceptDownloads:true,serviceWorkers:'block'});
    await page.goto(url + 'compress/');
    const probe = await page.evaluate(async () => {
      const png = document.createElement('canvas').toDataURL();
      const workerSource = `onmessage = async ({data}) => {
        const caps = {canvas:typeof OffscreenCanvas, bitmap:typeof createImageBitmap, encoder:typeof ImageEncoder};
        try {
          const image = await createImageBitmap(data, {resizeWidth:2,resizeHeight:2});
          postMessage({caps,image},[image]);
        } catch(error) { postMessage({caps,error:String(error)}); }
      }`;
      const blob = await fetch(png).then(res => res.blob());
      const ref = URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}));
      const worker = new Worker(ref);
      try {
        return await new Promise(resolve => {
          worker.onmessage = ({data}) => {
            data.transferred = data.image ? [data.image.width,data.image.height] : null;
            data.image?.close();
            delete data.image;
            resolve(data);
          };
          worker.postMessage(blob);
        });
      } finally { worker.terminate(); URL.revokeObjectURL(ref); }
    });
    const output = {browser:engine.name(),probe,scenarios:[]};
    for (const [file,width] of engine === chromium ? scenarios : scenarios.filter(([f]) => f.endsWith('.jpg')).slice(-3)) {
      await page.goto(url+'compress/');
      await page.locator('#tool-file-input').setInputFiles(resolve(fixtures,file));
      await page.waitForFunction(() => document.querySelector('#tool-alert:not([hidden])') || !document.querySelector('#compress-start').disabled);
      let outcome;
      if (await page.locator('#tool-alert').isVisible()) outcome = await page.locator('#tool-alert').innerText();
      else {
        await page.locator('#max-width').selectOption(width);
        await page.locator('#compress-start').scrollIntoViewIfNeeded();
        const statusY = await page.locator('#compression-state').evaluate(node => node.getBoundingClientRect().top);
        await page.locator('#compress-start').click();
        await page.waitForFunction(() => /Готово \d+ из 1/.test(document.querySelector('#compression-state').textContent));
        outcome = {statusY, status:await page.locator('#compression-state').innerText(), size:await page.locator('#result-size').innerText()};
      }
      output.scenarios.push({file,width,outcome});
    }
    await page.goto(url+'compress/');
    await page.locator('#tool-file-input').setInputFiles(resolve(fixtures,engine===firefox?'quality-alpha.webp':'quality-alpha.png'));
    await page.locator('#compress-start').click();
    await page.locator('#compress-download').waitFor();
    output.pngPresetsVisible = await page.locator('.u-preset-list').isVisible();
    output.metricUnits = [await page.locator('#source-size').innerText(),await page.locator('#result-size').innerText()];
    output.resultLabel = await page.getByText('Результат',{exact:true}).count();
    await page.evaluate(() => {
      const revoke = URL.revokeObjectURL;
      window.revokes = [];
      URL.revokeObjectURL = url => { window.revokes.push(url); revoke(url); };
    });
    const download = page.waitForEvent('download',{timeout:3500}).catch(() => undefined);
    await page.locator('#compress-download').focus();
    await page.keyboard.press('Enter');
    const file = await download;
    output.download = file ? {name:file.suggestedFilename(),failure:await file.failure()} : 'no Playwright event';
    await page.waitForTimeout(1100);
    output.revokedAfterClick = await page.evaluate(() => window.revokes.length);
    console.log(JSON.stringify(output));
  } finally { await browser.close(); }
}
