"""Independent QA-only legacy encryption fixtures. No production code."""
from pathlib import Path
from pypdf import PdfReader, PdfWriter
root=Path('qa/fixtures/d4');root.mkdir(exist_ok=True)
for name,alg,user in [('rc4-40','RC4-40','known-legacy'),('rc4-128','RC4-128','known-legacy'),('aes-128','AES-128','known-legacy'),('aes-256-r5','AES-256-R5','known-legacy'),('aes-256-r6','AES-256','known-legacy'),('empty-user','AES-256','')]:
    writer=PdfWriter(clone_from='qa/fixtures/d2-p1/small.pdf');writer.encrypt(user,'known-owner',algorithm=alg)
    with (root/f'legacy-{name}.pdf').open('wb') as f:writer.write(f)
writer=PdfWriter(clone_from='qa/fixtures/d2-p1/signed.pdf');writer.encrypt('known-legacy','known-owner',algorithm='AES-256')
with (root/'legacy-signed.pdf').open('wb') as f:writer.write(f)
