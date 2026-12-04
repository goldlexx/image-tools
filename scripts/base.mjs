const value = process.env.IMAGE_TOOLS_BASE || '/';
if (!/^\/(?:[A-Za-z0-9._-]+\/)*$/.test(value) || value.split('/').some(part => part === '.' || part === '..')) {
  throw new Error('IMAGE_TOOLS_BASE must be an absolute path ending in /');
}
export const base = value;
