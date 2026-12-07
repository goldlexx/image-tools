"""QA fixtures only; generate on a system with PyMuPDF, ReportLab, Pillow, DejaVu Sans."""
from pathlib import Path
from io import BytesIO
import os, json, hashlib
import fitz
from PIL import Image, ImageDraw
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
root=Path(__file__).parent/'fixtures'/'d3';root.mkdir(exist_ok=True)
font=os.environ.get('D3_FIXTURE_FONT','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
pdfmetrics.registerFont(TTFont('TestSans',font))
# Deterministic generated photograph-like test pixels, not a real user's photo.
im=Image.new('RGB',(90,60));im.putdata([(x*255//89,y*255//59,(x+y)*255//148) for y in range(60) for x in range(90)]);b=BytesIO();im.save(b,'JPEG',quality=92);photo=b.getvalue()
source=BytesIO();c=canvas.Canvas(source,pagesize=(360,240),invariant=True)
c.setFont('TestSans',14);c.drawString(35,190,'Привет мир / Hello world');c.drawString(35,165,'Вторая строка / Second line');c.showPage()
c.setPageSize((300,420));c.setFont('TestSans',13);c.drawString(30,380,'Левая колонка');c.drawString(30,355,'Left column');c.drawString(165,380,'Правая колонка');c.drawString(165,355,'Right column');c.showPage();c.save()
with fitz.open(stream=source.getvalue(),filetype='pdf') as d:
 p=d[0];p.draw_rect(fitz.Rect(35,105,130,160),color=(0.2,0.2,0.9),fill=(0.8,0.1,0.2),fill_opacity=.5);p.insert_image(fitz.Rect(160,105,250,165),stream=photo)
 p=d[1];p.set_cropbox(fitz.Rect(10,20,290,400));p.set_rotation(90)
 p=d.new_page(width=200,height=300);scan=Image.new('RGB',(100,150),'white');draw=ImageDraw.Draw(scan);draw.rectangle((8,8,90,20),fill='black');draw.rectangle((8,36,70,43),fill='black');b=BytesIO();scan.save(b,'PNG');p.insert_image(p.rect,stream=b.getvalue());d.save(root/'mixed.pdf',garbage=4,deflate=True)
with fitz.open(root/'mixed.pdf') as d:
 with fitz.open() as out:out.insert_pdf(d,from_page=2,to_page=2);out.save(root/'scan-only.pdf',garbage=4,deflate=True)
with fitz.open() as d:
 p=d.new_page(width=1440,height=1440);p.insert_text((40,80),'Large page');d.save(root/'large.pdf')
with fitz.open() as d:
 p=d.new_page(width=612,height=792);p.insert_text((72,72),'A4-like page / 300 DPI');d.save(root/'standard.pdf')
with fitz.open() as d:
 d.new_page();d.embfile_add('data.txt',b'Test attachment');d.save(root/'attachment.pdf')
print(json.dumps({f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(root.glob('*.pdf'))},indent=2))
