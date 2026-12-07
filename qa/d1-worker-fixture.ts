// Test-only entry, never referenced by either production entry or sitemap.
import { mountDocumentWorkspace } from '../src/documents/workspace.ts';
import { DocumentDispatcher } from '../src/documents/dispatcher.ts';
const root = document.getElementById('test-workspace')!;
mountDocumentWorkspace(root, 'en', (files, id) => ({ id, operation: 'inspect', files, options: {} }));
Object.assign(window, { d1Inspect: async (bytes: number[], abort: boolean) => {
  const dispatcher = new DocumentDispatcher();
  try {
    const task = dispatcher.run({ id: 'real-worker', operation: 'inspect', files: [new File([new Uint8Array(bytes)], 'test.pdf')], options: {} });
    if (abort) dispatcher.cancel();
    return await task;
  } catch (error) { return { code: (error as {code?:string}).code }; }
  finally { dispatcher.dispose(); }
} });
