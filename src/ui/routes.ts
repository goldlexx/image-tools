import { toolPath, type ToolId } from '../tools.ts';

export const base = import.meta.env.BASE_URL;
export const route = (id: ToolId | 'home') => base.slice(0, -1) + toolPath(id);
