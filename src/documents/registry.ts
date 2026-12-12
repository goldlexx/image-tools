// One registry. Only implemented tools get public routes.
export const documentTools = [
  { id: 'pdf-compress', ru: 'Сжать PDF', en: 'Compress PDF', engine: 'qpdf' },
  { id: 'pdf-compress-target', ru: 'Сжать PDF до заданного размера', en: 'Compress PDF to a target size', engine: 'qpdf' },
  { id: 'pdf-merge', ru: 'Объединить PDF', en: 'Merge PDF', engine: 'qpdf' },
  { id: 'pdf-split', ru: 'Разделить PDF', en: 'Split PDF', engine: 'qpdf' },
  { id: 'pdf-to-images', ru: 'Конвертировать PDF в JPG/PNG', en: 'Convert PDF to JPG/PNG', engine: 'pdfjs' },
  { id: 'pdf-organize', ru: 'Упорядочить страницы PDF', en: 'Organize PDF pages', engine: 'qpdf' },
  { id: 'pdf-rotate', ru: 'Повернуть страницы PDF', en: 'Rotate PDF pages', engine: 'qpdf' },
  { id: 'pdf-protect', ru: 'Защитить PDF паролем', en: 'Protect PDF', engine: 'qpdf' },
  { id: 'pdf-unlock', ru: 'Снять известный пароль с PDF', en: 'Remove a known password from PDF', engine: 'qpdf' },
  { id: 'pdf-watermark', ru: 'Добавить водяной знак в PDF', en: 'Add a Watermark to PDF', engine: 'pdf-lib' },
  { id: 'pdf-signature', ru: 'Добавить изображение подписи в PDF', en: 'Add a Signature Image to PDF', engine: 'pdf-lib' },
  { id: 'pdf-number', ru: 'Пронумеровать страницы PDF', en: 'Number PDF pages', engine: 'pdf-lib' },
  { id: 'pdf-text', ru: 'Извлечь текст из PDF', en: 'Extract PDF text', engine: 'pdfjs' },
] as const;
export type PlannedDocumentId = typeof documentTools[number]['id'];
export const basicDocumentIds = ['pdf-merge','pdf-split','pdf-rotate'] as const;
export type BasicDocumentId = typeof basicDocumentIds[number];
export function isBasicDocumentId(id: string): id is BasicDocumentId { return (basicDocumentIds as readonly string[]).includes(id); }
export const extendedDocumentIds = ['pdf-organize','pdf-to-images','pdf-text'] as const;
export type ExtendedDocumentId = typeof extendedDocumentIds[number];
export const securityDocumentIds = ['pdf-protect','pdf-unlock','pdf-compress','pdf-compress-target'] as const;
export type SecurityDocumentId = typeof securityDocumentIds[number];
export function isSecurityDocumentId(id: string): id is SecurityDocumentId { return (securityDocumentIds as readonly string[]).includes(id); }
export const overlayDocumentIds = ['pdf-watermark','pdf-signature','pdf-number'] as const;
export type OverlayDocumentId = typeof overlayDocumentIds[number];
export function isOverlayDocumentId(id:string):id is OverlayDocumentId {return (overlayDocumentIds as readonly string[]).includes(id);}
export const activeDocumentIds = [...basicDocumentIds,...extendedDocumentIds,...securityDocumentIds,...overlayDocumentIds] as const;
export type ActiveDocumentId = typeof activeDocumentIds[number];
export function isExtendedDocumentId(id: string): id is ExtendedDocumentId { return (extendedDocumentIds as readonly string[]).includes(id); }
export function isActiveDocumentId(id: string): id is ActiveDocumentId { return isBasicDocumentId(id)||isExtendedDocumentId(id)||isSecurityDocumentId(id)||isOverlayDocumentId(id); }
export const activeDocumentTools = activeDocumentIds.map(id=>documentTools.find(tool=>tool.id===id)!);
export const plannedDocumentTools = documentTools.filter(tool => !isActiveDocumentId(tool.id));
export const documentsPath = (lang: 'ru' | 'en') => lang === 'en' ? '/en/documents/' : '/documents/';
export const documentToolPath = (id: PlannedDocumentId, lang: 'ru' | 'en') => documentsPath(lang) + id + '/';
