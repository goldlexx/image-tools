"""Synthetic fixtures only. No user photographs. Run from repository root."""
from pathlib import Path
from PIL import Image, ImageCms
import random

root = Path("qa-results/a2-1-fixtures")
root.mkdir(parents=True, exist_ok=True)
im = Image.new("RGB", (96, 64))
for box, color in [((0,0,48,32),(225,30,30)),((48,0,96,32),(30,200,30)),
                   ((0,32,48,64),(30,30,220)),((48,32,96,64),(230,220,30)),
                   ((7,8,15,19),(20,30,40))]:
    im.paste(color, box)
for n in range(1,9):
    ex = Image.Exif()
    ex[274] = n
    ex[315] = "PRIVATE_SENTINEL"
    ex[270] = "PRIVATE_DESCRIPTION"
    ex[34853] = {1:"N",2:(55.0,12.0,1.0),3:"E",4:(37.0,12.0,1.0)}
    im.save(root/f"exif-{n}.jpg", quality=96, subsampling=0, progressive=n%2==0, exif=ex)
b = (root/"exif-1.jpg").read_bytes()
def seg(marker, data):
    return bytes([255,marker])+(len(data)+2).to_bytes(2,"big")+data
(root/"metadata.jpg").write_bytes(b[:2]+seg(225,b"http://ns.adobe.com/xap/1.0/\0PRIVATE_XMP")+seg(237,b"PRIVATE_IPTC")+seg(254,b"PRIVATE_COMMENT")+b[2:]+b"PRIVATE_TRAILING")
sos=b.index(b"\xff\xda")
pos=sos+2+int.from_bytes(b[sos+2:sos+4],"big")
(root/"short.jpg").write_bytes(b[:pos+1])
(root/"early-eoi.jpg").write_bytes(b[:pos+1]+b"\xff\xd9")
(root/"no-eoi.jpg").write_bytes(b[:-2])
(root/"bad-table.jpg").write_bytes(b[:sos]+b"\xff\xc4\x00\x03\x00"+b[sos:])
bp=(root/"exif-2.jpg").read_bytes()
(root/"progressive-short.jpg").write_bytes(bp[:len(bp)//2]+b"\xff\xd9")
icc=ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
im.save(root/"icc.jpg",quality=95,icc_profile=icc)
# Synthetic RGB profile with gamma 1.8: actual color transform, not just sRGB tagging.
profile=bytearray(icc)
for i in range(int.from_bytes(profile[128:132],"big")):
    p=132+12*i
    if profile[p:p+4] in (b"rTRC",b"gTRC",b"bTRC"):
        offset=int.from_bytes(profile[p+4:p+8],"big")
        profile[offset:offset+14]=b"curv\0\0\0\0"+(1).to_bytes(4,"big")+round(1.8*256).to_bytes(2,"big")
        profile[p+8:p+12]=(14).to_bytes(4,"big")
profile[84:100]=bytes(16)
im.save(root/"gamma.jpg",quality=95,icc_profile=bytes(profile))
im.convert("CMYK").save(root/"cmyk.jpg",quality=95)
im.convert("L").save(root/"gray.jpg",quality=95)
alpha=im.convert("RGBA")
alpha.putalpha(Image.new("L",im.size,128))
alpha.paste((200,20,20,0),(0,0,16,16))
alpha.save(root/"alpha.png")
alpha.save(root/"alpha.webp",lossless=True)
im.save(root/"opaque.webp",lossless=True)
alpha.save(root/"icc.png",icc_profile=icc)
png=bytearray((root/"alpha.png").read_bytes())
png[png.index(b"IDAT")+4]^=1
(root/"bad.png").write_bytes(png)
(root/"bad.webp").write_bytes((root/"alpha.webp").read_bytes()[:-2])
Image.new("RGB",(4000,3000),(125,125,125)).save(root/"budget.png")
rng=random.Random(2101)
for i in range(72):
    w,h=17+i%37,19+(i*7)%41
    mode=["RGB","L","CMYK"][i%3]
    image=Image.frombytes("RGB",(w,h),rng.randbytes(w*h*3)).convert(mode)
    options={"quality":30+i%65,"progressive":bool(i%2)}
    if mode=="RGB": options["subsampling"]=i%3
    if i%4==0: options["restart_marker_blocks"]=3
    image.save(root/f"corpus-{i:02}.jpg",**options)
print("A2-1 synthetic fixtures generated")
