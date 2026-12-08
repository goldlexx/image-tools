import { getLocale, type Lang } from '../i18n.ts';
import { catalogCard, catalogSearchText } from '../ui/catalog-components.ts';
import { required } from '../ui/dom.ts';
import { documentCatalogItems, documentCopy } from './catalog.ts';

export function mountDocumentCatalog(lang: Lang, base: string) {
  const items = documentCatalogItems(lang, base);
  const locale = getLocale(lang);
  const search = required<HTMLInputElement>('document-tool-search');
  const tabs = required('document-categories');
  const featured = required('documents-featured');
  const compact = required('documents-compact');
  const heading = required('documents-other-heading');
  const empty = required('documents-empty');
  let category = 'all';

  function render() {
    const query = catalogSearchText(search.value, lang);
    const showFeatured = category === 'all' && !query;
    const matches = items.filter(item => (category === 'all' || item.category === category)
      && catalogSearchText(item.searchText, lang).includes(query));
    const visible = showFeatured ? matches.filter(item => !item.featured) : matches;
    featured.hidden = !showFeatured;
    compact.innerHTML = visible.map(item => catalogCard(item, false, documentCopy[lang].open)).join('');
    heading.textContent = showFeatured ? locale.otherToolsCount(visible.length) : locale.foundCount(visible.length);
    empty.hidden = visible.length > 0;
    for (const button of tabs.querySelectorAll('button[data-cat]')) {
      button.setAttribute('aria-pressed', String((button as HTMLButtonElement).dataset.cat === category));
    }
  }

  search.addEventListener('input', render);
  tabs.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-cat]');
    if (!button?.dataset.cat) return;
    category = button.dataset.cat;
    render();
  });
  required('documents-reset').addEventListener('click', () => {
    search.value = '';
    category = 'all';
    render();
    search.focus();
  });
}
