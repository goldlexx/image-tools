import { icon } from './icons.ts';

export const escapeCatalogText = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

type CatalogCard = {
  href: string;
  nav?: string;
  iconName: string;
  category: string;
  title: string;
  description: string;
  meta: string;
  badge?: string;
};

export function catalogCard(item: CatalogCard, featured: boolean, action: string) {
  const { title, description, meta, badge } = item;
  const link = `href="${escapeCatalogText(item.href)}"${item.nav ? ` data-nav="${item.nav}"` : ''}`;
  const symbol = `<span class="cat-icon cat-icon--${item.category}">${icon(item.iconName, 18)}</span>`;
  if (featured) return `
    <a class="feat-card" ${link}>
      <div>
        <div class="feat-card__top">${symbol}${badge ? `<span class="u-badge">${escapeCatalogText(badge)}</span>` : ''}</div>
        <h3>${escapeCatalogText(title)}</h3>
        <p>${escapeCatalogText(description)}</p>
      </div>
      <span class="feat-card__foot">${escapeCatalogText(action)}</span>
    </a>`;
  return `
    <a class="compact-tile" ${link}>
      ${symbol}
      <div class="compact-tile__body">
        <div class="compact-tile__title">${escapeCatalogText(title)}</div>
        <div class="compact-tile__meta">${escapeCatalogText(meta)}</div>
      </div>
    </a>`;
}

export function catalogTab(id: string, label: string, count: number, active: boolean) {
  return `<button type="button" class="cat-tab" data-cat="${id}" aria-pressed="${active}">${escapeCatalogText(label)} (${count})</button>`;
}

export const catalogSearchText = (value: string, lang: string) => value.trim().toLocaleLowerCase(lang).replaceAll('ё', 'е');
