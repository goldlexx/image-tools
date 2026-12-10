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
export const buildDirections = { portal: 'portal', photo: 'images', documents: 'documents' } as const;
type BuildName = keyof typeof buildDirections;
type BuiltDirection = typeof buildDirections[BuildName];

export function directionForBuild(build?: string): BuiltDirection | undefined {
  return build && Object.hasOwn(buildDirections, build) ? buildDirections[build as BuildName] : undefined;
}

export function directionOrigin(direction: Direction) {
  return 'https://' + directions.find(site => site.id === direction)!.host;
}

declare const __GOLDLEXX_BUILD__: string | undefined;
declare const __GOLDLEXX_READY_DIRECTIONS__: string | undefined;
declare const process: {env: Record<string,string|undefined>} | undefined;
const siteBuild = typeof __GOLDLEXX_BUILD__ !== 'undefined' ? __GOLDLEXX_BUILD__
  : typeof process !== 'undefined' ? process.env.IMAGE_TOOLS_DIRECTION : undefined;
const readyBuilds = typeof __GOLDLEXX_READY_DIRECTIONS__ !== 'undefined' ? __GOLDLEXX_READY_DIRECTIONS__
  : typeof process !== 'undefined' ? process.env.IMAGE_TOOLS_READY_DIRECTIONS : undefined;
const currentDirection = directionForBuild(siteBuild);
const readyDirections = (readyBuilds ?? '').split(',').map(build => directionForBuild(build.trim()));

export function directionPath(direction: BuiltDirection, lang: Lang) {
  const prefix = lang === 'en' ? '/en/' : '/';
  if (direction === 'portal' || direction === currentDirection) return prefix;
  return direction === 'documents' ? documentsPath(lang) : prefix + 'photo/';
}

export function directionHomeHref(direction: BuiltDirection, base: string, lang: Lang) {
  const path = readyDirections.includes(direction) ? (lang === 'en' ? '/en/' : '/') : directionPath(direction, lang);
  return directionHref(direction, base, path);
}

export function directionHref(direction: BuiltDirection, base: string, pathname: string) {
  if (currentDirection === direction || (!currentDirection && (direction === 'portal' || !readyDirections.includes(direction)))) {
    return base.slice(0, -1) + pathname;
  }
  const destination = readyDirections.includes(direction) ? direction : 'portal';
  return directionOrigin(destination) + pathname;
}
