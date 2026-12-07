// The caller owns the Blob URL and its lifetime; no document persistence.
export function triggerDownload(url: string, name: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  try { anchor.click(); } finally { anchor.remove(); }
}
