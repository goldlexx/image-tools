"""Independent QA oracle: compare real output with original P1 pages in PyMuPDF.
QA only, not a production dependency. Run after qa/d2-engine.mjs.
"""
import argparse, hashlib, json, zipfile
from pathlib import Path
import fitz
parser=argparse.ArgumentParser();parser.add_argument('results',nargs='?',default='qa-results/d2-engine');args=parser.parse_args();root=Path(args.results)
plan=json.loads((root/'oracle.json').read_text());fixtures=Path(plan['fixtures']);checks=[];source={}
def sha(b):return hashlib.sha256(b).hexdigest()
def sig(page):
    pix=page.get_pixmap(matrix=fitz.Matrix(1,1),alpha=False,annots=True)
    return {'text':page.get_text(), 'media':list(page.mediabox),'crop':list(page.cropbox),'rect':list(page.rect),'pixel':sha(pix.samples),'wh':[pix.width,pix.height],
        'external_links':sorted(x.get('uri','') for x in page.get_links() if x.get('uri')),
        'widgets':sorted((str(x.field_type),str(x.field_value)) for x in (page.widgets() or []))}
for output in plan['outputs']:
    path=root/output['output'];expected=output['expected']
    try:
        assert sha(path.read_bytes())==output['sha256'];doc=fitz.open(path);assert len(doc)==len(expected) and not doc.is_encrypted
        for i,entry in enumerate(expected):
            key=(entry['source'],entry['page']);
            if key not in source:
                with fitz.open(fixtures/key[0]) as src:
                    p=src[key[1]-1];source[key]=(p.rotation,sig(p))
            rotation,original=source[key];p=doc[i];assert p.rotation==(rotation+entry['delta'])%360,(p.rotation,rotation,entry)
            # Undo only the requested orientation in memory; compare all visual/content metrics in original orientation.
            if p.rotation!=rotation:p.set_rotation(rotation)
            actual=sig(p);assert actual==original,{k:(original[k],actual[k]) for k in original if original[k]!=actual[k] and k!='text'}
            checks.append({'name':f"{output['output']} page {i+1}",'status':'PASS','text_sha256':sha(actual['text'].encode()),'pixel_sha256':actual['pixel'],'original_rotation':rotation,'delta':entry['delta']})
        doc.close()
    except Exception as e:checks.append({'name':output['output'],'status':'FAIL','error':str(e)})
try:
    with zipfile.ZipFile(root/'outputs/split.zip') as archive:
        assert archive.testzip() is None;assert len(archive.namelist())==3
        with fitz.open(fixtures/'rich.pdf') as original:
            for i,name in enumerate(archive.namelist()):
                with fitz.open(stream=archive.read(name),filetype='pdf') as part:assert len(part)==1 and sig(part[0])==sig(original[i])
    checks.append({'name':'ZIP CRC and all PDF pages match independent oracle','status':'PASS'})
except Exception as e:checks.append({'name':'ZIP CRC and pages','status':'FAIL','error':str(e)})
(root/'independent-verification.json').write_text(json.dumps({'pymupdf':fitz.VersionBind,'checks':checks},ensure_ascii=False,indent=2))
passed=sum(x['status']=='PASS' for x in checks);failed=len(checks)-passed;print(f'Independent PDF verification: {passed} PASS, {failed} FAIL')
for c in checks:
    if c['status']=='FAIL':print(c)
raise SystemExit(bool(failed))
