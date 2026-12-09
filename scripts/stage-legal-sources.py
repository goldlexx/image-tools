"""Release-only source mirror. No network use by the browser or npm build.
Run after npm run build, before publishing. Do not execute downloaded code.
"""
from pathlib import Path
import hashlib, json, re, subprocess, sys, tarfile, tempfile

root=Path(__file__).resolve().parents[1]
dist=Path(sys.argv[1] if len(sys.argv)>1 else 'dist').resolve()
if not (dist/'THIRD-PARTY-NOTICES.txt').is_file():
    raise SystemExit('Build the production site first')
config=json.loads((root/'vendor/legal/sources.json').read_text())
output=dist/'legal-sources'
output.mkdir(exist_ok=True)
manifest=[]
def digest(p,alg='sha256'):
    with p.open('rb') as f:
        return hashlib.file_digest(f,alg).hexdigest()
def download(url,p):
    subprocess.run(['curl','--fail','--silent','--show-error','--location','--retry','2',
        '--proto','=https','--proto-redir','=https','--max-time','180','--output',str(p),url],check=True)
def archive_names(p):
    with tarfile.open(p,'r:gz') as tar:
        return [n.removeprefix('./') for n in tar.getnames()]
def has(names,suffix):
    return any(n==suffix or n.endswith('/'+suffix) for n in names)
def record(p,source,revision):
    manifest.append(dict(name=p.name,url=source,revision=revision,sha256=digest(p),bytes=p.stat().st_size))
    print('SOURCE',p.name,manifest[-1]['sha256'],p.stat().st_size,flush=True)

with tempfile.TemporaryDirectory() as tmp:
    temp=Path(tmp)
    for item in config:
        p=temp/item['name']
        download(item['url'],p)
        if 'sha256' in item and digest(p)!=item['sha256']:
            raise RuntimeError('Source SHA-256 mismatch: '+p.name)
        if 'md5' in item and digest(p,'md5')!=item['md5']:
            raise RuntimeError('Source identity mismatch: '+p.name)
        if 'debianDsc' in item:
            dsc=temp/'source.dsc'
            download(item['debianDsc'],dsc)
            # Match the checksum and size from Debian's source package metadata.
            # The pinned MD5 is an additional historical identity check, not a
            # cryptographic substitute for Debian archive authentication.
            match=re.search(r'(?m)^ ([0-9a-f]{64})\s+(\d+)\s+'+re.escape(p.name)+r'$',dsc.read_text())
            if not match or digest(p)!=match[1] or p.stat().st_size!=int(match[2]):
                raise RuntimeError('Debian source package SHA-256/size mismatch: '+p.name)
        names=archive_names(p)
        if not all(has(names,x) for x in item['required']):
            raise RuntimeError('Incomplete source archive: '+p.name)
        if item.get('requiresSfd') and not any(n.lower().endswith('.sfd') for n in names):
            raise RuntimeError('Expected editable SFD font source, not a TTF-only archive')
        # GitHub commit-addressed archives have the commit in the top-level name.
        if 'codeload.github.com' in item['url'] and not any(n.split('/')[0].endswith(item['revision']) for n in names):
            raise RuntimeError('Source archive revision mismatch: '+p.name)
        dest=output/p.name
        dest.write_bytes(p.read_bytes())
        record(dest,item['url'],item['revision'])

    # Verify exact official HEIF release archive against npm WASM and the
    # published digest. This verifies byte provenance, not native reproducibility.
    binary=temp/'libheif.tar.gz'
    upstream='https://github.com/catdad-experiments/libheif-emscripten/releases/download/v1.23.7/libheif.tar.gz'
    download(upstream,binary)
    if digest(binary)!='17b64845b6a1e93630881b56a5ab8518a5a185e6d15b91c4f262ca42ecf56089':
        raise RuntimeError('Unexpected upstream HEIF binary archive')
    with tarfile.open(binary,'r:gz') as tar:
        member=next(m for m in tar.getmembers() if m.name.removeprefix('./')=='libheif-wasm/libheif.wasm')
        wasm=tar.extractfile(member).read()
    installed=root/'node_modules/libheif-js/libheif-wasm/libheif.wasm'
    if wasm!=installed.read_bytes() or hashlib.sha256(wasm).hexdigest()!='9bf5bc3831018db9c8a44772afe4bdd4580d958564284178de141985606e3ede':
        raise RuntimeError('HEIF release/npm WASM mismatch')
    print('HEIF upstream release/npm WASM: identical',flush=True)

sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
if not re.fullmatch('[a-f0-9]{40}',sha):
    raise RuntimeError('Expected an exact checked-out application commit')
app=output/('goldlexx-'+sha+'.tar.gz')
subprocess.run(['git','archive','--format=tar.gz','--prefix=goldlexx/','--output='+str(app),'HEAD'],cwd=root,check=True)
if not all(has(archive_names(app),p) for p in ['src/core/heif.ts','package-lock.json','vite.config.ts','vendor/legal/RELINKING.md','scripts/static.mjs']):
    raise RuntimeError('Application source archive incomplete')
record(app,'https://github.com/goldlexx/image-tools/tree/'+sha,sha)
(output/'manifest.json').write_text(json.dumps({'applicationCommit':sha,'sources':manifest},indent=2)+'\n')
# Every archive in the manifest is accessible from the single existing notice.
notice=(dist/'THIRD-PARTY-NOTICES.txt').read_text()
for entry in manifest:
    if 'legal-sources/'+entry['name'] not in notice:
        raise RuntimeError('Source archive missing from notices: '+entry['name'])
print('Source mirror verified:',len(manifest),'archives',flush=True)
