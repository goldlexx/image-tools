import { getLocale, localizedToolPath, type Lang } from '../i18n.ts';
import { categories, tools, type Category } from '../tools.ts';
import { required } from './dom.ts';
import { catalogCard, catalogSearchText, catalogTab } from './catalog-components.ts';
import { base } from './routes.ts';

type CatalogTool = typeof tools[number];

export function renderCatalogCard(tool: CatalogTool, featured: boolean, lang: Lang, basePath: string) {
  const t = getLocale(lang);
  const loc = t.tools[tool.id];
  return catalogCard({
    href: basePath.slice(0, -1) + localizedToolPath(tool.id, lang), nav: tool.id,
    iconName: tool.icon, category: tool.category, title: loc.title, description: loc.description,
    meta: loc.formats, badge: loc.badge,
  }, featured, t.openWorkspace);
}

export function renderCategoryTabsHtml(lang: Lang, activeCategory: Category = 'all') {
  const t = getLocale(lang);
  return categories.map(([id]) => {
    const count = id === 'all' ? tools.length : tools.filter(tool => tool.category === id).length;
    return catalogTab(id, t.categories[id], count, id === activeCategory);
  }).join('');
}

export function createCatalog(onSearch: () => void, initialLang: Lang = 'ru') {
  const tabs = required('u-cat-tabs');
  const searchBoxes = [
    required<HTMLInputElement>('global-tool-search'),
    required<HTMLInputElement>('mobile-tool-search'),
  ];
  let lang: Lang = initialLang;
  let category: Category = 'all';
  let search = '';

  function renderTabs() {
    tabs.innerHTML = renderCategoryTabsHtml(lang, category);
  }

  function renderFeatured() {
    required('u-featured-grid').innerHTML = tools
      .filter(tool => tool.featured)
      .map(tool => renderCatalogCard(tool, true, lang, base))
      .join('');
  }

  function render() {
    const t = getLocale(lang);
    const query = catalogSearchText(search, lang);
    const showFeatured = category === 'all' && !query;
    const matches = tools.filter(tool => {
      const loc = t.tools[tool.id];
      const ru = getLocale('ru').tools[tool.id];
      const en = getLocale('en').tools[tool.id];
      const searchText = catalogSearchText(`${loc.title} ${loc.description} ${loc.formats} ${ru.title} ${en.title}`, lang);
      return (category === 'all' || tool.category === category) && searchText.includes(query);
    });
    const rest = showFeatured ? matches.filter(tool => !tool.featured) : matches;
    required('u-featured-section').hidden = !showFeatured;
    required('u-compact-grid').innerHTML = rest.map(tool => renderCatalogCard(tool, false, lang, base)).join('');
    required('u-all-heading').textContent = showFeatured ? t.otherToolsCount(rest.length) : t.foundCount(matches.length);
    required('u-empty-state').hidden = matches.length > 0;
    for (const button of tabs.querySelectorAll<HTMLButtonElement>('[data-cat]')) {
      button.setAttribute('aria-pressed', String(button.dataset.cat === category));
    }
  }

  searchBoxes.forEach(input => input.addEventListener('input', () => {
    search = input.value;
    category = 'all';
    searchBoxes.forEach(box => { if (box !== input) box.value = search; });
    onSearch();
    render();
  }));

  tabs.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-cat]');
    if (!button) return;
    category = button.dataset.cat as Category;
    render();
  });

  required('u-reset-filter').addEventListener('click', () => {
    category = 'all';
    search = '';
    searchBoxes.forEach(box => { box.value = ''; });
    render();
    tabs.querySelector<HTMLButtonElement>('button')?.focus();
  });

  renderTabs();
  renderFeatured();
  render();

  return {
    searchBoxes,
    setLang(nextLang: Lang) {
      if (lang === nextLang) return;
      lang = nextLang;
      renderTabs();
      renderFeatured();
      render();
    },
  };
}
