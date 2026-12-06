import assert from 'node:assert/strict';
import { COLLAGE_LAYOUTS, decoratedLayout, normalizedCells, framePlacement, isValidFrame, cellContains, shapeCell, COLLAGE_SHAPES, gestureFramePlacement } from '../src/core/collage-geometry.ts';
import { isValidCollageOptions, computeCollageLayout, collagePixelBudget } from '../src/core/collage.ts';

for (let count = 2; count <= 9; count++) {
  const sources = Array.from({ length: count }, (_, i) => ({ width: i % 2 ? 3000 : 2000, height: i % 2 ? 2000 : 3000 }));
  for (const layout of COLLAGE_LAYOUTS) {
    for (const heroShare of [0.35, 0.62, 0.75]) {
      const normalized = normalizedCells(layout, count, heroShare);
      assert.equal(normalized.length, count);
      for (const [a,b] of [[1,1],[4,5],[9,16],[16,9],[5,1],[1,5],[37,29]]) {
        for (const limit of [4_000_000,12_000_000]) {
          const plan = decoratedLayout(sources, { layout, gap:40, padding:80, radius:80, aspectRatio:a/b, heroShare }, limit);
          assert.equal(plan.canvasWidth * b, plan.canvasHeight * a, 'Exact aspect ratio');
          assert.ok(plan.canvasWidth * plan.canvasHeight <= limit);
          assert.ok(plan.canvasWidth <= 8192 && plan.canvasHeight <= 8192);
          assert.equal(plan.cells.length, count);
          for (const [i,c] of plan.cells.entries()) {
            assert.ok(c.x >= 0 && c.y >= 0 && c.width > 0 && c.height > 0);
            assert.ok(c.x + c.width <= plan.canvasWidth + 1e-6 && c.y + c.height <= plan.canvasHeight + 1e-6);
            for (const d of plan.cells.slice(i + 1)) {
              if (c.polygon && d.polygon) {
                // Adjacent slanted polygons may have overlapping bounding boxes,
                // but their left/right edges must remain separated at both ends.
                assert.ok(c.polygon[1].x <= d.polygon[0].x + 1e-6);
                assert.ok(c.polygon[2].x <= d.polygon[3].x + 1e-6);
                assert.ok(c.polygon.every(p => p.x >= 0 && p.x <= plan.canvasWidth && p.y >= 0 && p.y <= plan.canvasHeight));
                const center = { x: c.polygon.reduce((s,p)=>s+p.x,0)/4, y:c.y+c.height/2 };
                assert.ok(cellContains(c, center));
                assert.ok(!cellContains(d, center));
              } else assert.ok(c.x + c.width <= d.x + 1e-6 || d.x + d.width <= c.x + 1e-6 || c.y + c.height <= d.y + 1e-6 || d.y + d.height <= c.y + 1e-6, 'No overlapping cells');
            }
          }
        }
      }
    }
  }
}
const gestureCell = {x:0,y:0,width:100,height:100};
const baseFrame = {zoom:1,x:0,y:0,rotation:0};
const anchored = gestureFramePlacement(gestureCell,100,100,'cover',baseFrame,{x:25,y:40},{x:30,y:45},2);
assert.equal(anchored.zoom,2);
const anchoredPlacement = framePlacement(gestureCell,100,100,'cover',anchored);
assert.equal(anchoredPlacement.x,80);
assert.equal(anchoredPlacement.y,65);
assert.equal(gestureFramePlacement(gestureCell,100,100,'cover',baseFrame,{x:0,y:0},{x:999,y:999},10).x,1);
assert.equal(collagePixelBudget([{width:6000,height:5000}]),3554432);
assert.equal(collagePixelBudget([{width:1000,height:1000}],true),4000000);
assert.throws(()=>collagePixelBudget([{width:8192,height:8192}]),error=>error.code==='memory-limit');
const rect = { x:20, y:20, width:100, height:200 };
const placement = framePlacement(rect, 800, 400, 'cover', { zoom:2, x:1, y:-1, rotation:90 });
assert.equal(placement.scale, 0.5);
assert.equal(placement.x, 120);
assert.equal(placement.y, 20);
assert.equal(isValidFrame({zoom:Infinity,x:0,y:0,rotation:0}), false);
assert.equal(isValidFrame({zoom:1,x:0,y:0,rotation:45}), false);
const options = {layout:'hero-left',gap:12,background:'#ffffff',fit:'cover',targetFormat:'image/png',quality:90,aspectRatio:1};
assert.ok(isValidCollageOptions(options));
for (const shape of COLLAGE_SHAPES) {
  const cell = shapeCell(rect, shape);
  assert.ok(cellContains(cell, {x:70,y:120}));
  assert.equal(cellContains(cell, {x:21,y:21}), shape === 'rectangle');
  assert.ok(isValidCollageOptions({...options,shape}));
  const plan = computeCollageLayout([{width:160,height:120},{width:120,height:160}], {...options,shape});
  assert.equal(plan.cells[0].shape ?? 'rectangle', shape);
}
assert.equal(isValidCollageOptions({...options,shape:'unknown'}), false);
const diagonalPlan = computeCollageLayout([{width:160,height:120},{width:120,height:160}], {...options,layout:'diagonal',shape:'ellipse'});
assert.ok(diagonalPlan.cells.every(c => c.polygon && !c.shape));
assert.ok(isValidCollageOptions({...options,backgroundMode:'photo',backgroundPhotoIndex:0}));
assert.ok(isValidCollageOptions({...options,backgroundMode:'texture',texture:'dots',textureColor:'#cbd5e1'}));
assert.equal(isValidCollageOptions({...options,backgroundMode:'texture',texture:'unknown',textureColor:'#cbd5e1'}),false);
for (const index of [undefined, -1, 0.5, 9, NaN]) assert.equal(isValidCollageOptions({...options,backgroundMode:'photo',backgroundPhotoIndex:index}), false);
assert.equal(isValidCollageOptions({...options,aspectRatio:6}), false);
assert.equal(isValidCollageOptions({...options,backgroundMode:'transparent',targetFormat:'image/jpeg'}), false);
assert.equal(isValidCollageOptions({...options,backgroundMode:'gradient',gradientEnd:'#invalid',gradientAngle:45}), false);
