import { bindDrop } from '../ui/dom.ts';
import { DocumentArtifacts } from './artifacts.ts';
import { DocumentDispatcher } from './dispatcher.ts';
import { documentError, validatePdfInputs, type DocumentErrorCode, type DocumentProgress, type DocumentRequest, type DocumentResult } from './contracts.ts';
import type { Lang } from '../i18n.ts';

export const documentErrors: Record<Lang, Record<DocumentErrorCode, string>> = {
  ru: { 'overlay-invalid':'Проверьте текст, настройки и выбранные страницы.','overlay-image':'Выберите корректное изображение PNG или JPG.','overlay-fit':'Наложение не помещается на одной из страниц. Уменьшите размер или измените угол.', 'password-invalid':'Пароль должен содержать не более 127 байт UTF-8, без переносов строк, нулевых символов и повреждённых Unicode-символов. Пароли открытия и владельца должны отличаться.', 'password-mismatch':'Пароли не совпадают.', 'not-encrypted':'PDF не зашифрован. Снимать пароль не нужно.', 'invalid-target':'Укажите целевой размер от 1 байта до 64 МиБ.', 'invalid-pdf':'Не удалось прочитать PDF.', 'input-limit':'До 8 файлов и 32 МиБ суммарно.', 'page-limit':'Превышен лимит страниц.', 'result-limit':'Результат слишком большой.', 'password-required':'PDF защищён паролем.', 'signed-pdf':'PDF содержит электронную подпись.', unsupported:'Операция пока не поддерживается.', 'engine-unavailable':'Компонент PDF недоступен.', 'worker-error':'Обработка в браузере недоступна.', timeout:'Превышено время обработки.', cancelled:'Обработка отменена.', busy:'Обработка уже выполняется.', failed:'Не удалось обработать файл.', 'invalid-range':'Проверьте диапазоны: номера от 1 до числа страниц, без повторов и обратных диапазонов.', 'acknowledgement-required':'Подтвердите ограничения обработки.', 'unsafe-structure':'Документ содержит сложную структуру, которую нельзя безопасно сохранить.', 'verification-failed':'Результат не прошёл проверку сохранности. Файл не создан.', 'recovery-required':'PDF повреждён или требует восстановления. Обработка остановлена.', 'render-limit':'Страница превышает лимит памяти при выбранном DPI. Выберите меньшее разрешение или другие страницы.', 'no-text':'Текстовый слой не найден. Возможно, документу требуется OCR.', 'copy-failed':'Не удалось скопировать. Выделите текст вручную.' },
  en: { 'overlay-invalid':'Check the text, settings and selected pages.','overlay-image':'Choose a valid PNG or JPG image.','overlay-fit':'The mark does not fit on a selected page. Reduce its size or change the angle.', 'password-invalid':'Passwords must be at most 127 UTF-8 bytes, without line breaks, null characters or malformed Unicode. Opening and owner passwords must differ.', 'password-mismatch':'Passwords do not match.', 'not-encrypted':'The PDF is not encrypted. No password removal is needed.', 'invalid-target':'Enter a target between 1 byte and 64 MiB.', 'invalid-pdf':'Unable to read PDF.', 'input-limit':'Up to 8 files and 32 MiB total.', 'page-limit':'Page limit exceeded.', 'result-limit':'Result is too large.', 'password-required':'PDF is password protected.', 'signed-pdf':'PDF contains a digital signature.', unsupported:'Operation is not supported yet.', 'engine-unavailable':'PDF component unavailable.', 'worker-error':'Browser processing unavailable.', timeout:'Processing timed out.', cancelled:'Processing cancelled.', busy:'A task is already running.', failed:'Unable to process file.', 'invalid-range':'Check ranges: pages from 1 to the page count, no duplicates or descending ranges.', 'acknowledgement-required':'Confirm the processing limitations.', 'unsafe-structure':'This document has a complex structure that cannot be safely preserved.', 'verification-failed':'The result failed preservation checks. No file was produced.', 'recovery-required':'The PDF is damaged or needs recovery. Processing stopped.', 'render-limit':'A page exceeds the memory limit at this DPI. Choose a lower resolution or other pages.', 'no-text':'No text layer found. The document may require OCR.', 'copy-failed':'Unable to copy. Select the text manually.' },
};
// Generic diagnostic workspace retained for D1 checks.
// The caller supplies options as a validated request builder, never a free-form command.
export function mountDocumentWorkspace(root: HTMLElement, lang: Lang, makeRequest: (files: readonly File[], id: string) => DocumentRequest, dispatcher = new DocumentDispatcher()) {
  const ru = lang === 'ru';
  const text = (r: string, e: string) => ru ? r : e;
  const artifacts = new DocumentArtifacts();
  let files: File[] = [], result: DocumentResult | undefined, disposed = false, busy = false, sequence = 0;
  let inputVersion = 0;
  let checking = false;
  const controller = new AbortController();
  root.innerHTML = `<div class="container ws-body"><div class="u-drop-panel"><div class="u-dropzone" data-doc-drop><label>${text('Выбрать PDF','Choose PDF')} <input type="file" accept="application/pdf,.pdf" multiple data-doc-input></label><p>${text('Можно перетащить файлы сюда.','You can drop files here.')}</p></div></div><ul data-doc-files></ul><div class="documents-actions"><button class="btn btn--primary" data-doc-run disabled>${text('Обработать','Process')}</button><button class="btn btn--secondary" data-doc-cancel disabled>${text('Отменить','Cancel')}</button><button class="btn btn--secondary" data-doc-clear>${text('Очистить','Clear')}</button></div><progress data-doc-progress aria-label="${text('Ход обработки','Processing progress')}" hidden></progress><p role="status" aria-live="polite" data-doc-status></p><p role="alert" data-doc-error></p><div data-doc-results></div></div>`;
  const select = <T extends HTMLElement>(attr: string) => root.querySelector<T>(`[data-doc-${attr}]`)!;
  const input = select<HTMLInputElement>('input'), start = select<HTMLButtonElement>('run'), cancel = select<HTMLButtonElement>('cancel');
  const clear = select<HTMLButtonElement>('clear'), status = select('status'), issue = select('error'), progress = select<HTMLProgressElement>('progress');
  const results = select('results'), list = select('files');
  function sync() { start.disabled = busy || checking || !files.length; input.disabled = busy || checking; cancel.disabled = !busy; clear.disabled = busy; }
  function resetResults() { artifacts.clear(); result = undefined; results.replaceChildren(); }
  async function add(picked: File[]) {
    if (disposed || busy || !picked.length) return;
    const version = ++inputVersion;
    checking = true;
    issue.textContent = '';
    beginDocumentCheck(lang, status, progress);
    sync();
    try {
      await validatePdfInputs(picked);
      if (disposed || busy || version !== inputVersion) return;
      files = [...picked]; resetResults(); issue.textContent = ''; status.textContent = text('Готово к обработке','Ready to process');
      list.replaceChildren(...files.map(file => { const li = document.createElement('li'); li.textContent = file.name; return li; }));
      sync();
    } catch (error) {
      if (!disposed && !busy && version === inputVersion) {
        issue.textContent = documentErrors[lang][documentError(error)];
        status.textContent = '';
      }
    } finally {
      if (!disposed && version === inputVersion) {
        checking = false;
        progress.hidden = true;
        sync();
      }
    }
  }
  const update = (p: DocumentProgress) => updateDocumentProgress(p, lang, status, progress);
  const renderResults = (value: DocumentResult) => renderDocumentResults(value,lang,results,artifacts,()=>{ if (!disposed && result===value) issue.textContent=documentErrors[lang].failed; });
  input.addEventListener('change', () => { const picked = Array.from(input.files ?? []); input.value = ''; void add(picked); }, { signal: controller.signal });
  bindDrop(select('drop'), picked => { void add(picked); });
  start.addEventListener('click', async () => {
    if (busy || checking || disposed || !files.length) return;
    busy = true; inputVersion++; resetResults(); issue.textContent = ''; sync();
    try {
      const job = makeRequest([...files], String(++sequence));
      const value = await dispatcher.run(job, undefined, update);
      if (disposed) return;
      result = value;
      renderResults(value); status.textContent = value.pageCount === undefined ? text('Готово','Done') : `${text('Страниц','Pages')}: ${value.pageCount}`;
    } catch (error) { if (!disposed) { issue.textContent = documentErrors[lang][documentError(error)]; status.textContent = ''; } }
    finally { busy = false; progress.hidden = true; if (!disposed) sync(); }
  }, { signal: controller.signal });
  cancel.addEventListener('click', () => dispatcher.cancel(), { signal: controller.signal });
  clear.addEventListener('click', () => { inputVersion++; checking = false; progress.hidden = true; files = []; input.value = ''; resetResults(); list.replaceChildren(); issue.textContent = ''; status.textContent = ''; sync(); }, { signal: controller.signal });
  const dispose = () => { if (disposed) return; disposed = true; controller.abort(); dispatcher.dispose(); artifacts.dispose(); files = []; result = undefined; root.replaceChildren(); };
  addEventListener('pagehide', dispose, { signal: controller.signal });
  return { add, isBusy: () => busy, dispose };
}

const checkingPdf: Record<Lang, string> = { ru: 'Проверяем PDF…', en: 'Checking PDF…' };

export function beginDocumentCheck(lang: Lang, status: HTMLElement, progress: HTMLProgressElement) {
  status.textContent = checkingPdf[lang];
  progress.removeAttribute('value');
  progress.hidden = false;
}

export function updateDocumentProgress(p: DocumentProgress, lang: Lang, status: HTMLElement, progress: HTMLProgressElement, checking = false) {
  const labels: Record<DocumentProgress['stage'], readonly [string,string]> = { read:['Чтение','Reading'],engine:['Загрузка компонента','Loading engine'],process:['Обработка','Processing'],verify:['Проверка','Verifying'],export:['Подготовка результата','Preparing result'] };
  status.textContent = checking ? checkingPdf[lang] : labels[p.stage][lang==='ru'?0:1]; progress.hidden=false;
  if(p.total===null) progress.removeAttribute('value'); else { progress.max=p.total; progress.value=p.completed; status.textContent+=` ${p.completed}/${p.total}`; }
}
export function renderDocumentResults(value: DocumentResult, lang: Lang, results: HTMLElement, artifacts: DocumentArtifacts, onError:()=>void, prioritizeDownload = false) {
  const ru=lang==='ru'; results.replaceChildren();
  const downloadStyle = prioritizeDownload && value.artifacts.length === 1 ? 'btn--primary' : 'btn--secondary';
  for(const artifact of value.artifacts) {
    const button=document.createElement('button'); button.className=`btn ${downloadStyle} doc-result`; button.type='button'; button.textContent=`${ru?'Скачать':'Download'} ${artifact.name}${artifact.width&&artifact.height?` · ${artifact.width} × ${artifact.height} px`:``}`;
    button.addEventListener('click',()=>{try{artifacts.download(artifact);}catch{onError();}}); results.append(button);
  }
  if(value.artifacts.length>1){
    const zip=document.createElement('button');zip.className='btn btn--primary';zip.type='button';zip.textContent=ru?'Скачать ZIP':'Download ZIP';zip.dataset.docZip='';
    zip.addEventListener('click',async()=>{zip.disabled=true;try{await artifacts.downloadZip(value.artifacts);}catch{onError();}finally{zip.disabled=false;}});
    if(prioritizeDownload)results.prepend(zip);
    else results.append(zip);
  }
}
