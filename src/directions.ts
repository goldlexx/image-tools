import { documentsPath } from './documents/registry.ts';
import type { Lang } from './i18n.ts';

export const directions = [
  {id:'portal', ru:'GOLDLEXX TOOLS', en:'GOLDLEXX TOOLS', host:'tools.goldlexx.ru', state:'available', palette:'neutral'},
  {id:'images', ru:'Фото', en:'Images', host:'photo.goldlexx.ru', state:'available', palette:'blue'},
  {id:'documents', ru:'Документы', en:'Documents', host:'docs.goldlexx.ru', state:'available', palette:'violet'},
  {id:'video', ru:'Видео', en:'Video', host:'video.goldlexx.ru', state:'planned', palette:'orange'},
  {id:'audio', ru:'Аудио', en:'Audio', host:'audio.goldlexx.ru', state:'planned', palette:'teal'},
] as const;

export type Direction = typeof directions[number]['id'];
export const catalogDirections = directions.filter(d => d.id === 'images' || d.id === 'documents');
declare const __GOLDLEXX_BUILD__: string | undefined;
declare const process: {env: Record<string,string|undefined>} | undefined;
const siteBuild = typeof __GOLDLEXX_BUILD__ !== 'undefined' ? __GOLDLEXX_BUILD__
  : typeof process !== 'undefined' ? process.env.IMAGE_TOOLS_DIRECTION : undefined;
export function directionPath(direction: 'images' | 'documents' | 'portal', lang: Lang) {
  if (direction === 'documents') return documentsPath(lang);
  const prefix = lang === 'en' ? '/en/' : '/';
  return direction === 'images' && siteBuild !== 'photo' ? prefix + 'photo/' : prefix;
}
export function directionHref(direction: 'images' | 'documents' | 'portal', base: string, pathname: string) {
  const external = siteBuild === 'photo' && direction !== 'images'
    || siteBuild === 'documents' && direction !== 'documents'
    || siteBuild === 'portal' && direction !== 'portal';
  return (external ? 'https://' + directions[0].host : base.slice(0,-1)) + pathname;
}
