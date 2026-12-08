import type { Lang } from '../i18n.ts';
import { bindCatalogFilters, documentCatalogIds } from '../ui/catalog-components.ts';
import { required } from '../ui/dom.ts';
import { documentCatalogItems, documentCatalogGroups, documentCatalogLabels } from './catalog.ts';

export function mountDocumentCatalog(lang:Lang,base:string) {
  const items=documentCatalogItems(lang,base);
  bindCatalogFilters({ids:documentCatalogIds,tabs:required('document-categories'),searchBoxes:[required<HTMLInputElement>('document-tool-search')],items:()=>items,groups:()=>documentCatalogGroups(lang),lang:()=>lang,labels:()=>documentCatalogLabels(lang),focusReset:'search'});
}
