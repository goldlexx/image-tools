import { loadQpdfFactory } from '../src/documents/engines.ts';

self.onmessage = async (event: MessageEvent<number[]>) => {
  try {
    const { factory, wasmUrl } = await loadQpdfFactory();
    const lines: string[] = [];
    const engine = await factory({
      thisProgram: 'qpdf', noInitialRun: true, locateFile: () => wasmUrl,
      print: (line: string) => lines.push(line), printErr: (line: string) => lines.push(line),
    });
    engine.callMain(['--version']);
    const version = lines[0];
    const file = '/d1-probe.pdf';
    engine.FS.writeFile(file, new Uint8Array(event.data));
    let check;
    try { check = engine.callMain(['--check', file]); }
    finally { engine.FS.unlink(file); }
    self.postMessage({ version, check, cleaned: !engine.FS.readdir('/').includes(file.slice(1)), isolated: self.crossOriginIsolated });
  } catch (error) { self.postMessage({ error: String(error) }); }
};
self.postMessage({ ready: true });
