// QA-only: compile the exact workspace sources for about:blank component checks.
// No PDF.js/QPDF/Vite bundle, no production CSP or network claims. Inject metadata only.
const ts=require('typescript'),fs=require('node:fs'),path=require('node:path');
const root=process.cwd(),modules={};
function visit(file){
 const key=path.relative(root,file).replaceAll('\\','/');if(modules[key])return;
 const source=fs.readFileSync(file,'utf8').replaceAll('import.meta','__meta');
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;modules[key]=js;
 for(const m of js.matchAll(/require\(["'](\.[^"']+)["']\)/g))visit(path.resolve(path.dirname(file),m[1]));
}
visit(path.resolve('src/documents/extended-workspace.ts'));visit(path.resolve('src/documents/catalog.ts'));
process.stdout.write(JSON.stringify(modules));
