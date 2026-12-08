"""Independent PDF oracle: MuPDF for pages and Pillow/libjpeg for original DCT."""
from pathlib import Path
import io,json,math
from PIL import Image,ImageOps,ImageCms,ImageFile
import fitz
ImageFile.LOAD_TRUNCATED_IMAGES=False
root=Path("qa-results/a2-1-photo")
manifest=json.loads((root/"manifest.json").read_text())
count=0
for item in manifest:
    path=root/item["pdf"]
    assert b"PRIVATE_" not in path.read_bytes(),path
    with fitz.open(path) as doc:
        assert len(doc)==len(item["sources"]),path
        for page,src in zip(doc,item["sources"]):
            with Image.open(src) as orig:
                orig.load()
                expected=ImageOps.exif_transpose(orig)
                w,h=expected.size
                if item["mode"]=="fit":
                    assert abs(page.rect.width-w*.75)<.02 and abs(page.rect.height-h*.75)<.02,(src,page.rect)
                else:
                    assert abs(page.rect.width-841.89)<.02 and abs(page.rect.height-595.28)<.02,(src,page.rect)
                images=page.get_images(full=True)
                assert len(images)==1,(path,src,images)
                xref=images[0][0]
                bounds=page.get_image_rects(xref)
                assert len(bounds)==1
                rect=bounds[0]
                margin=0 if item["mode"]=="fit" else 20*72/25.4
                assert rect.x0>=margin-.03 and rect.y0>=margin-.03 and rect.x1<=page.rect.width-margin+.03 and rect.y1<=page.rect.height-margin+.03
                assert abs(rect.width/rect.height-w/h)<.01,(src,rect)
                filt=doc.xref_get_key(xref,"Filter")[1]
                plain=orig.format=="JPEG" and not orig.info.get("icc_profile") and orig.mode in ("RGB","L")
                if plain:
                    assert filt=="/DCTDecode",(src,filt)
                    raw=doc.xref_stream_raw(xref)
                    with Image.open(io.BytesIO(raw)) as actual:
                        actual.load()
                        assert actual.size==orig.size and actual.mode==orig.mode and actual.tobytes()==orig.tobytes(),src
                        assert not actual.getexif() and not actual.info.get("icc_profile"),src
                else:
                    assert filt=="/FlateDecode",(src,filt)
                    assert (images[0][2],images[0][3])==(w,h),src
                if w*h<1_000_000:
                    rgba=expected.convert("RGBA")
                    if orig.info.get("icc_profile") and orig.mode=="RGB":
                        converted=ImageCms.profileToProfile(expected.convert("RGB"),ImageCms.ImageCmsProfile(io.BytesIO(orig.info["icc_profile"])),ImageCms.createProfile("sRGB"),outputMode="RGB")
                        rgba=converted.convert("RGBA")
                    white=Image.new("RGBA",(w,h),"white");white.alpha_composite(rgba);ref=white.convert("RGB")
                    pix=page.get_pixmap(matrix=fitz.Matrix(4/3,4/3),alpha=False)
                    rendered=Image.frombytes("RGB",(pix.width,pix.height),pix.samples)
                    for fx,fy in [(.25,.25),(.75,.25),(.25,.75),(.75,.75),(.08,.08)]:
                        x=min(pix.width-1,math.floor((rect.x0+rect.width*fx)*4/3))
                        y=min(pix.height-1,math.floor((rect.y0+rect.height*fy)*4/3))
                        a,b=rendered.getpixel((x,y)),ref.getpixel((min(w-1,int(w*fx)),min(h-1,int(h*fy))))
                        assert max(abs(u-v) for u,v in zip(a,b))<=35,(path,src,fx,fy,a,b)
                count+=1
print(f"PASS A2-1 independent MuPDF/Pillow: {len(manifest)} PDFs, {count} pages")
