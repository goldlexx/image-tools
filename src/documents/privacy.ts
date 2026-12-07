// No DOM dependency: shared by the router, analytics guard, static builder, QA.
export function isDocumentPath(pathname: string, base = '/'): boolean {
  if (!pathname.startsWith(base)) return false;
  const path = pathname.slice(base.length).replace(/^en\//, '').replace(/\/+$/, '');
  return path === 'photo-to-pdf' || path === 'photo-to-pdf/index.html' || path === 'documents' || path.startsWith('documents/');
}
export function needsDocumentNavigation(from: string, to: string, base = '/'): boolean {
  return from !== to && (isDocumentPath(from, base) || isDocumentPath(to, base));
}
// Static hosting supports meta CSP. No third-party resource or outbound connection.
// Inline styles are used by the original image editor; WASM compilation is allowed
// without enabling general unsafe-eval. JSON-LD is non-executable metadata.
export const documentCsp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; child-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
export const documentPrivacyHead = `<meta http-equiv="Content-Security-Policy" content="${documentCsp}"><meta name="referrer" content="no-referrer">`;
