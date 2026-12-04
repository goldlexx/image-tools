import { route } from './routes.ts';
import { categories, tools, type Category } from '../tools.ts';
import { required } from './dom.ts';
import { icon } from './icons.ts';

type CatalogTool = typeof tools[number];

function card(tool: CatalogTool, featured: boolean) {
  const badge = `<span class="cat-icon cat-icon--${tool.category}">${icon(tool.icon, featured ? 18 : 17)}</span>`;
  const link = `href="${route(tool.id)}" data-nav="${tool.id}"`;
  if (featured) return `
    <a class="feat-card" ${link}>
      <div>
        <div class="feat-card__top">${badge}<span class="u-badge">${tool.formats.split(' · ')[0]}</span></div>
        <h3>${tool.title}</h3>
        <p>${tool.description}</p>
      </div>
      <span class="feat-card__foot">Открыть рабочий стол →</span>
    </a>`;
  return `
    <a class="compact-tile" ${link}>
      ${badge}
      <div class="compact-tile__body">
        <div class="compact-tile__title">${tool.title}</div>
        <div class="compact-tile__meta">${tool.formats}</div>
      </div>
    </a>`;
}

export function createCatalog(onSearch: () => void) {
  const tabs = required('u-cat-tabs');
  const searchBoxes = [
    required<HTMLInputElement>('global-tool-search'),
    required<HTMLInputElement>('mobile-tool-search'),
  ];
  let category: Category = 'all';
  let search = '';
  tabs.innerHTML = categories.map(([id, label]) => {
    const count = id === 'all' ? tools.length : tools.filter(tool => tool.category === id).length;
    return `<button type="button" class="cat-tab" data-cat="${id}">${label} (${count})</button>`;
  }).join('');

  required('u-featured-grid').innerHTML = tools.filter(tool => tool.featured).map(tool => card(tool, true)).join('');

  function render() {
    const query = search.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е');
    const showFeatured = category === 'all' && !query;
    const matches = tools.filter(tool => {
      const searchText = `${tool.title} ${tool.description} ${tool.formats}`.toLocaleLowerCase('ru').replaceAll('ё', 'е');
      return (category === 'all' || tool.category === category) && searchText.includes(query);
    });
    const rest = showFeatured ? matches.filter(tool => !tool.featured) : matches;
    required('u-featured-section').hidden = !showFeatured;
    required('u-compact-grid').innerHTML = rest.map(tool => card(tool, false)).join('');
    required('u-all-heading').textContent = showFeatured ? `Остальные инструменты (${rest.length})` : `Найдено: ${matches.length}`;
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
  render();
  return searchBoxes;
}
