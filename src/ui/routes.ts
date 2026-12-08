import { directionPath } from '../directions.ts';
import { localizedToolPath, type Lang } from '../i18n.ts';
import type { ToolId } from '../tools.ts';

export const base = import.meta.env?.BASE_URL ?? '/';
export const route = (id: ToolId | 'home', lang: Lang = 'ru') => base.slice(0, -1) + (id==='home'?directionPath('images',lang):localizedToolPath(id,lang));
