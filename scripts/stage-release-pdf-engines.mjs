// Build-time only. Use exact accepted P1 bytes and the locked PDF.js npm artifact.
// A missing/mismatched pack is a build error, not a deployed broken tool.
import { mkdir, readFile, writeFile, mkdtemp, rm, rename, lstat } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { approvedPdfAssets, sha256, verifiedPdfAssets } from './pdf-assets.mjs';
import { includeDocuments } from './base.mjs';
if (!includeDocuments) process.exit(0);
const publicDir=resolve('public'), output=join(publicDir,'pdf-engines');
const required=Object.keys(approvedPdfAssets);
let exists=true; try { await lstat(output); } catch(e) { if(e.code!=='ENOENT')throw e;exists=false; }
if(exists){
  const actual=await verifiedPdfAssets(pathToFileURL(output+'/'));
  if(actual.length!==required.length)throw Error('Incomplete staged PDF engines: remove public/pdf-engines and rebuild from the locked inputs');
  console.log(`PDF engines: ${actual.length} existing verified assets`);
}else{
  const pdfjs=resolve('node_modules/pdfjs-dist');
  const pkg=JSON.parse(await readFile(join(pdfjs,'package.json'),'utf8'));
  if(pkg.version!=='6.5.438')throw Error('Locked PDF.js version is missing or incorrect');
  await mkdir(publicDir,{recursive:true});const temp=await mkdtemp(join(publicDir,'.pdf-stage-'));
  try {
    for(const rel of required){
      const source=rel.startsWith('engine/')?resolve('vendor/qpdf',rel):join(pdfjs,rel.slice('pdfjs/'.length));
      const bytes=await readFile(source);if(sha256(bytes)!==approvedPdfAssets[rel])throw Error('PDF engine SHA-256 mismatch: '+rel);
      const target=join(temp,rel);await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes);
    }
    const actual=await verifiedPdfAssets(pathToFileURL(temp+'/'));
    if(actual.length!==required.length)throw Error('Incomplete PDF pack');
    await rename(temp,output);console.log(`PDF engines: ${actual.length} verified assets staged`);
  }finally{await rm(temp,{recursive:true,force:true});}
}
