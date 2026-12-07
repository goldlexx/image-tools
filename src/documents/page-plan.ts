import { DocumentError, documentLimits } from './contracts.ts';
export type PageRotation = 0|90|180|270;
export interface PagePlanItem { source:number; rotation:PageRotation }
export interface EditablePage extends PagePlanItem { key:number }
export function validatePagePlan(plan:readonly PagePlanItem[],count:number):PagePlanItem[] {
  if(!Array.isArray(plan)||!plan.length||plan.length>documentLimits.pages||!Number.isInteger(count)||count<1||count>documentLimits.pages||plan.some(p=>!p||!Number.isInteger(p.source)||p.source<1||p.source>count||![0,90,180,270].includes(p.rotation)))throw new DocumentError('invalid-range');
  return plan.map(({source,rotation})=>({source,rotation}));
}
export function movePage<T>(items:readonly T[],from:number,to:number):T[] {
  const next=[...items]; if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=next.length||to>=next.length||from===to)return next;
  next.splice(to,0,next.splice(from,1)[0]);return next;
}
export function initialPagePlan(count:number):EditablePage[] {return Array.from({length:count},(_,i)=>({source:i+1,key:i+1,rotation:0}));}
export function rotatePlan(items:readonly EditablePage[],selected:ReadonlySet<number>,degrees:PageRotation):EditablePage[]{return items.map(p=>selected.has(p.key)?{...p,rotation:((p.rotation+degrees)%360) as PageRotation}:p);}
export function removePlan(items:readonly EditablePage[],selected:ReadonlySet<number>):EditablePage[]{const next=items.filter(p=>!selected.has(p.key));if(!next.length)throw new DocumentError('invalid-range');return next;}
export function duplicatePlan(items:readonly EditablePage[],selected:ReadonlySet<number>,nextKey:()=>number):EditablePage[]{if(items.length+items.filter(p=>selected.has(p.key)).length>documentLimits.pages)throw new DocumentError('page-limit');return items.flatMap(p=>selected.has(p.key)?[p,{...p,key:nextKey()}]:[p]);}
