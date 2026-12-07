"""Stage accepted P2 fixtures from the supplied P2 or D4 archive, verify every SHA.
Run from repository root. No network, no extraction of arbitrary ZIP paths.
"""
import argparse, hashlib, io, json, zipfile
from pathlib import Path
parser=argparse.ArgumentParser();parser.add_argument('archive');args=parser.parse_args()
root=Path('qa/fixtures/d4');hashes=json.loads((root/'SHA256.json').read_text());corpus=json.loads((root/'corpus.json').read_text())
with zipfile.ZipFile(args.archive) as outer:
    data=outer.read('P2_COMPRESSION_RESEARCH.zip') if 'P2_COMPRESSION_RESEARCH.zip' in outer.namelist() else None
    z=zipfile.ZipFile(io.BytesIO(data)) if data else outer
    for name,path in corpus.items():
        blob=z.read('prototype/fixtures/'+name);digest=hashlib.sha256(blob).hexdigest();target=Path(path)
        if name in hashes:
            assert digest==hashes[name] and target==root/name,name
            target.write_bytes(blob)
        else:assert target.is_file() and hashlib.sha256(target.read_bytes()).hexdigest()==digest,name
    if data:z.close()
print(f'P2 corpus: {len(corpus)} hash-verified files; {len(hashes)} staged, {len(corpus)-len(hashes)} reused')
