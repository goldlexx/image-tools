"""Independent pypdf + PyMuPDF oracle. No production dependencies, no browser claims."""
import argparse, hashlib, json
from pathlib import Path
from pypdf import PdfReader
from pypdf.generic import IndirectObject
import pymupdf as fitz
from PIL import Image, ImageChops, ImageStat
parser=argparse.ArgumentParser();parser.add_argument('results',nargs='?',default='qa-results/d4-engine');args=parser.parse_args();root=Path(args.results)
plan=json.loads((root/'results.json').read_text(encoding='utf-8'));checks=[]
def sha(b):return hashlib.sha256(b).hexdigest()
def read_pdf(path,password):
    p=PdfReader(path)
    if p.is_encrypted:assert p.decrypt(password),str(path)
    return p
def contents(reader):
    pages=[]
    for p in reader.pages:
        geom=tuple(map(float,p.mediabox))+tuple(map(float,p.cropbox))+(p.rotation,)
        annots=[]
        for ref in p.get('/Annots',[]):
            obj=ref.get_object();action=obj.get('/A',{});action=action.get_object() if hasattr(action,'get_object') else action;annots.append((str(obj.get('/Subtype')),tuple(map(float,obj.get('/Rect',[]))),str(action.get('/URI',''))))
        streams=p.get_contents()
        sequence=[op.decode('ascii') for operands,op in streams.operations] if streams else []
        pages.append(dict(geometry=geom,annots=annots,ops=sequence,text=p.extract_text()))
    return pages
# Based on the accepted P2 independent oracle, including masks, ICC and nested Form XObjects.
def images(reader):
    imgs=[];visited=set()
    def visit(ref):
        key=(ref.idnum,ref.generation) if isinstance(ref,IndirectObject) else id(ref)
        if key in visited:return
        visited.add(key);obj=ref.get_object();subtype=obj.get('/Subtype')
        if subtype=='/Image':
            profile=obj.get('/ColorSpace');fingerprint=sha(profile[1].get_object().get_data()) if isinstance(profile,list) and profile[0]=='/ICCBased' else str(profile)
            mask=obj.get('/Mask')
            if isinstance(mask,list):mask=list(mask)
            else:
                if mask is not None:visit(mask)
                mask=None
            attrs={k:str(obj.get(k)) for k in ('/Width','/Height','/BitsPerComponent','/ImageMask','/Decode','/Intent')}
            imgs.append(dict(attrs,profile=fingerprint,mask=mask,samples=sha(obj.get_data())))
            if '/SMask' in obj:visit(obj.raw_get('/SMask'))
        if subtype=='/Form':walk(obj.get('/Resources',{}))
    def walk(resources):
        resources=resources.get_object() if hasattr(resources,'get_object') else resources;refs=resources.get('/XObject',{}).get_object() if '/XObject' in resources else {}
        for ref in refs.values():visit(ref)
    for p in reader.pages:walk(p.get('/Resources',{}))
    return sorted(imgs,key=lambda x:json.dumps(x,sort_keys=True))
def open_fitz(path,password):
    d=fitz.open(path)
    if d.needs_pass:assert d.authenticate(password),str(path)
    return d
for item in plan['outputs']:
    name=item['file'];source=Path(item['source']);target=root/name;lossy=item['profile'].startswith('jpeg')
    try:
        assert sha(target.read_bytes())==item['sha256'];a=read_pdf(source,item['sourcePassword']);b=read_pdf(target,item['outputPassword']);assert contents(a)==contents(b),'page geometry, text, operators or annotations changed'
        ia,ib=images(a),images(b)
        assert len(ia)==len(ib),'image count changed'
        if not lossy:assert ia==ib,'image samples or interpretation changed'
        else:
            without_samples=lambda items:sorted([json.dumps({k:v for k,v in x.items() if k!='samples'},sort_keys=True) for x in items]);assert without_samples(ia)==without_samples(ib),'image dimensions or attributes changed'
        if item['outputPassword']:
            assert b.is_encrypted;enc=b.trailer['/Encrypt'].get_object();assert enc['/R']==6 and enc['/V']==5 and enc['/Length']==256
            assert not PdfReader(target).decrypt('wrong');assert not PdfReader(target).decrypt('')
        else:assert not b.is_encrypted
        if item['profile']=='original':assert target.read_bytes()==source.read_bytes()
        with open_fitz(source,item['sourcePassword']) as x,open_fitz(target,item['outputPassword']) as y:
            assert len(x)==len(y);assert x.get_toc()==y.get_toc(),'bookmarks changed'
            for i,(p,q) in enumerate(zip(x,y)):
                assert p.rotation==q.rotation and p.rect==q.rect and p.get_text()==q.get_text()
                assert sorted((str(v.field_name),str(v.field_value)) for v in p.widgets() or [])==sorted((str(v.field_name),str(v.field_value)) for v in q.widgets() or [])
                pm=p.get_pixmap(matrix=fitz.Matrix(.5,.5),alpha=True);qm=q.get_pixmap(matrix=fitz.Matrix(.5,.5),alpha=True);assert (pm.width,pm.height)==(qm.width,qm.height)
                if not lossy:assert pm.samples==qm.samples,'rendered pixels changed'
                else:
                    im1=Image.frombytes('RGBA',(pm.width,pm.height),pm.samples);im2=Image.frombytes('RGBA',(qm.width,qm.height),qm.samples);mae=sum(ImageStat.Stat(ImageChops.difference(im1,im2)).mean[:3])/3;assert mae<=8,(name,i,mae)
                checks.append({'name':f'{name} page {i+1}','status':'PASS','lossy':lossy})
    except Exception as e:checks.append({'name':name,'status':'FAIL','error':str(e)})
(root/'independent-verification.json').write_text(json.dumps({'pymupdf':fitz.VersionBind,'checks':checks},ensure_ascii=False,indent=2))
passed=sum(x['status']=='PASS' for x in checks);failed=len(checks)-passed;print(f'D4 independent verification: {passed} PASS, {failed} FAIL')
for x in checks:
    if x['status']=='FAIL':print(x)
raise SystemExit(bool(failed))
