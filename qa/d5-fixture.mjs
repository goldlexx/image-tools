import {PDFDocument,PDFName,PDFNumber,PDFDict,degrees,rgb,StandardFonts} from 'pdf-lib';
// Synthetic fixture: different rotations, nonzero origins, inherited resources,
// CropBox != MediaBox and UserUnit. No personal data.
export async function makeOverlayFixture(){
 const doc=await PDFDocument.create();const font=await doc.embedFont(StandardFonts.Helvetica);
 for(const [i,r] of [0,90,180,270].entries()){
  const page=doc.addPage([340,420]);page.setMediaBox(-30,-20,340,420);page.setCropBox(10,20,260,340);page.setRotation(degrees(r));page.node.set(PDFName.of('UserUnit'),PDFNumber.of(i%2?2:1));
  page.drawText('Original '+(i+1),{x:100,y:170,size:12,font,color:rgb(0,0,0)});
  page.drawRectangle({x:100,y:185,width:30,height:20,color:rgb(.1,.6,.1)});
 }
 const fonts=doc.context.obj({});
 for(const page of doc.getPages()){
  const dict=page.node.Resources()?.lookupMaybe(PDFName.of('Font'),PDFDict);
  for(const [k,v] of dict?.entries()??[])fonts.set(k,v);
 }
 const shared=doc.context.obj({Font:fonts});
 doc.catalog.Pages().set(PDFName.of('Resources'),doc.context.register(shared));
 for(const page of doc.getPages())page.node.delete(PDFName.of('Resources'));
 return new Uint8Array(await doc.save({useObjectStreams:false,updateFieldAppearances:false}));
}
