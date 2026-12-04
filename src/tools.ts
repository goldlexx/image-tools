export const categories = [
  ["all", "Все инструменты"],
  ["optimize", "Оптимизация"],
  ["geometry", "Размеры и кадр"],
  ["convert", "Конвертация"],
  ["protect", "Документы и защита"],
  ["color", "Коррекция и коллаж"],
] as const;

export type Category = typeof categories[number][0];
type Setting = readonly [label: string, control: 'number' | 'checkbox' | 'select' | 'range' | 'text', value: string];

export interface Tool {
  id: string;
  title: string;
  heading?: string;
  category: Exclude<Category, 'all'>;
  icon: string;
  formats: string;
  description: string;
  featured: boolean;
  input: 'single' | 'batch' | 'aggregate';
  panel?: 'web' | 'target' | 'crop';
  fields?: readonly Setting[];
}

export const tools = [
  {
    id: "compress",
    title: "Сжатие фотографий",
    category: "optimize",
    formats: "JPG · PNG · WebP",
    description: "Уменьшите вес снимков для сайта, мессенджеров и маркетплейсов без заметной потери деталей.",
    icon: "compress",
    heading: "Сжать фото",
    featured: true,
    input: "batch",
    panel: "web",
  },
  {
    id: "crop",
    title: "Обрезка фотографий",
    category: "geometry",
    formats: "1:1 · 3:4 · 16:9 · Свободно",
    description: "Кадрируйте изображение вручную или выберите готовые пропорции для карточек товаров и соцсетей.",
    icon: "crop",
    heading: "Обрезать фото",
    featured: true,
    input: "single",
    panel: "crop",
  },
  {
    id: "resize",
    title: "Изменение размера",
    category: "geometry",
    formats: "px · % · Авто",
    description: "Задайте точную ширину, высоту или масштаб в процентах с сохранением пропорций.",
    icon: "resize",
    featured: true,
    input: "batch",
    fields: [["Ширина, px", "number", ""], ["Высота, px", "number", ""], ["Сохранять пропорции", "checkbox", ""]],
  },
  {
    id: "convert",
    title: "Конвертация JPG, PNG, WebP, AVIF",
    category: "convert",
    formats: "JPG ↔ PNG ↔ WebP ↔ AVIF",
    description: "Переводите изображения между современными форматами с контролем фона и прозрачности.",
    icon: "convert",
    featured: true,
    input: "batch",
    fields: [["Формат результата", "select", "JPG|PNG|WebP|AVIF"]],
  },
  {
    id: "compress-target",
    title: "Сжатие до заданного веса",
    category: "optimize",
    formats: "До 100 КБ · 500 КБ · 2 МБ",
    description: "Автоматический подбор качества под строгий лимит размера файла для анкет, порталов и объявлений.",
    icon: "target",
    featured: false,
    input: "batch",
    panel: "target",
  },
  {
    id: "heic-to-jpg",
    title: "HEIC в JPG",
    category: "convert",
    formats: "Фото с iPhone → JPG",
    description: "Преобразуйте снимки HEIC с iPhone и iPad в JPG.",
    icon: "iphone",
    featured: false,
    input: "batch",
    fields: [["Формат результата", "select", "JPG"], ["Качество JPG", "range", "90"]],
  },
  {
    id: "rotate",
    title: "Поворот и зеркальное отражение",
    category: "geometry",
    formats: "90° · 180° · Отражение",
    description: "Разверните перевёрнутый кадр, выровняйте ориентир или отразите фото по горизонтали и вертикали.",
    icon: "rotate",
    featured: false,
    input: "batch",
    fields: [["Угол поворота", "select", "90°|180°|270°"], ["Отражение", "select", "Без отражения|Горизонтально|Вертикально"]],
  },
  {
    id: "photo-to-pdf",
    title: "Фото в PDF",
    category: "protect",
    formats: "A4 · Поля · Порядок страниц",
    description: "Объедините несколько фотографий документов или чеков в один аккуратный PDF-файл.",
    icon: "pdf",
    featured: false,
    input: "aggregate",
    fields: [["Формат страницы", "select", "A4|По размеру фото"], ["Поля, мм", "number", "10"]],
  },
  {
    id: "watermark",
    title: "Добавление водяных знаков",
    category: "protect",
    formats: "Текст · Логотип · Прозрачность",
    description: "Нанесите текст, логотип или повторяющуюся сетку защиты на карточки товаров и портфолио.",
    icon: "watermark",
    featured: false,
    input: "batch",
    fields: [["Тип знака", "select", "Текст|Логотип"], ["Текст водяного знака", "text", ""], ["Непрозрачность", "range", "50"]],
  },
  {
    id: "remove-exif",
    title: "Удаление EXIF и GPS-метаданных",
    category: "protect",
    formats: "GPS · Камера · Дата",
    description: "Удалите геолокацию, модель телефона и технические метаданные перед отправкой или публикацией.",
    icon: "shield",
    featured: false,
    input: "batch",
    fields: [["Метаданные для удаления", "select", "EXIF и GPS"]],
  },
  {
    id: "adjust",
    title: "Коррекция яркости, контраста и насыщенности",
    category: "color",
    formats: "Свет · Контраст · Цвет",
    description: "Быстро осветлите тёмный снимок, поднимите контраст и освежите цвета без сложного редактора.",
    icon: "adjust",
    featured: false,
    input: "batch",
    fields: [["Яркость", "range", "50"], ["Контраст", "range", "50"], ["Насыщенность", "range", "50"]],
  },
  {
    id: "collage",
    title: "Объединение фотографий и коллажи",
    category: "color",
    formats: "Рядом · Сетка · До/После",
    description: "Соедините 2–9 фотографий в горизонтальную ленту, вертикальный столбец или сетку с отступами.",
    icon: "collage",
    featured: false,
    input: "aggregate",
    fields: [["Макет", "select", "Горизонтальный|Вертикальный|Сетка"], ["Отступы, px", "number", "8"]],
  },
] as const satisfies readonly Tool[];

export type ToolId = typeof tools[number]['id'];
export const toolRegistry = new Map<string, Tool>(tools.map(tool => [tool.id, tool]));
export const toolPath = (id: ToolId | 'home') => id === 'home' ? '/' : '/' + id + '/';
