export const dimensions = [
  ['compact-height', 'Высота компактной кнопки', 26, 40],
  ['control-radius', 'Скругление', 0, 12],
  ['action-padding', 'Поля обычной кнопки', 8, 24],
  ['type-title', 'Заголовок занятия', 18, 24],
  ['type-control', 'Текст кнопок и полей', 13, 16],
  ['type-caption', 'Подпись и версия', 12, 16],
] as const;

export const colours = [
  ['accent', 'Акцент'],
  ['accent-hover', 'Наведение'],
  ['muted', 'Подписи'],
  ['action-border', 'Рамка действия'],
] as const;

export const palette = [
  ...colours, ['heading', 'Заголовок'], ['ink', 'Основной текст'], ['paper', 'Рабочая область'],
  ['hover', 'Активная строка'], ['selected', 'Выбор'], ['border', 'Разделитель'],
  ['control-border', 'Поле ввода'], ['disabled-text', 'Недоступно'], ['success', 'Готово'],
  ['warning', 'Предупреждение'], ['danger', 'Удаление и ошибка'],
] as const;

export const parameters = [...dimensions, ...palette] as const;
export type Parameter = typeof parameters[number][0];
export type Values = Partial<Record<Parameter, string>>;

export function readValues(root: HTMLElement): Values {
  const style = getComputedStyle(root);
  return Object.fromEntries(parameters.map(([name]) => [name, style.getPropertyValue('--catalog-' + name).trim()]));
}

export function declarations(values: Values) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => ['--catalog-' + key, value]));
}

export function cssFor(values: Values) {
  const lines = Object.entries(declarations(values)).map(([key, value]) => '  ' + key + ': ' + value + ';');
  return [':root {', ...lines, '}'].join('\n');
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(offset => {
    const v = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(foreground: string, background: string) {
  if (![foreground, background].every(value => /^#[0-9a-f]{6}$/i.test(value))) return null;
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}
