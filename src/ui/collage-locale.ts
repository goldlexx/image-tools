import type { Lang } from '../i18n.ts';

const ru = {
  format: 'Формат', layout: 'Макет', borders: 'Границы', background: 'Фон',
  tabs: 'Настройки коллажа', aspect: 'Пропорции коллажа', auto: 'Авто', custom: 'Свои',
  ratioWidth: 'Ширина пропорции', ratioHeight: 'Высота пропорции',
  heroLeft: 'Большое слева', heroRight: 'Большое справа', heroTop: 'Большое сверху', heroBottom: 'Большое снизу',
  diagonal: 'Диагональ ↘', diagonalReverse: 'Диагональ ↗',
  heroShare: 'Размер главного фото', padding: 'Внешняя рамка', autoPadding: 'Как расстояние между фото',
  radius: 'Скругление фото', solid: 'Цвет', gradient: 'Градиент', transparent: 'Прозрачный',
  photo: 'Фото', backgroundPhoto: 'Фото для фона',
  gradientStart: 'Первый цвет', gradientEnd: 'Второй цвет', gradientAngle: 'Угол градиента',
  selected: 'Настройки выбранного фото', zoom: 'Масштаб', panX: 'Сдвиг по горизонтали', panY: 'Сдвиг по вертикали',
  rotate: 'Повернуть на 90°', resetFrame: 'Сбросить фото', edit: 'Продолжить редактирование',
  gesture: 'Выберите фото в очереди или на холсте. Перетаскивайте, меняйте масштаб двумя пальцами или ползунком.',
  pngNotice: 'Для прозрачного фона выберите PNG или WebP.',
  undo: 'Отменить', redo: 'Повторить',
  ratioHint: 'От 1:5 до 5:1, целые числа от 1 до 100.', invalidRatio: 'Укажите допустимые пропорции коллажа.',
  dividerHint: 'Перетащите разделитель на холсте или используйте ползунок.',
};
const en: typeof ru = {
  format: 'Format', layout: 'Layout', borders: 'Borders', background: 'Background',
  tabs: 'Collage settings', aspect: 'Collage aspect ratio', auto: 'Auto', custom: 'Custom',
  ratioWidth: 'Ratio width', ratioHeight: 'Ratio height',
  heroLeft: 'Large left', heroRight: 'Large right', heroTop: 'Large top', heroBottom: 'Large bottom',
  diagonal: 'Diagonal ↘', diagonalReverse: 'Diagonal ↗',
  heroShare: 'Featured photo size', padding: 'Outer margin', autoPadding: 'Match photo spacing',
  radius: 'Photo corner radius', solid: 'Color', gradient: 'Gradient', transparent: 'Transparent',
  photo: 'Photo', backgroundPhoto: 'Background photo',
  gradientStart: 'First color', gradientEnd: 'Second color', gradientAngle: 'Gradient angle',
  selected: 'Selected photo settings', zoom: 'Zoom', panX: 'Horizontal position', panY: 'Vertical position',
  rotate: 'Rotate 90°', resetFrame: 'Reset photo', edit: 'Continue editing',
  gesture: 'Select a photo in the queue or on the canvas. Drag it, pinch to zoom, or use the slider.',
  pngNotice: 'Use PNG or WebP for transparent backgrounds.',
  undo: 'Undo', redo: 'Redo',
  ratioHint: 'From 1:5 to 5:1, integers from 1 to 100.', invalidRatio: 'Enter a supported collage aspect ratio.',
  dividerHint: 'Drag the divider on the canvas or use the slider.',
};
export const collageLocale = (lang: Lang) => lang === 'en' ? en : ru;
