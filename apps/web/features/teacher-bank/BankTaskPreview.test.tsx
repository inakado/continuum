import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { AssessmentPackageTask } from '@continuum/shared';
import BankTaskPreview from './BankTaskPreview';
import BankTaskDetails from './BankTaskDetails';

it('shows the original upload date at the bottom of task metadata and omits it in import previews', () => {
  const data = { id: 'task', version: 2, task: { ...base, type: 'extended' as const }, statement: 'Условие.', images: {}, solution: null };
  const view = render(<BankTaskPreview data={{ ...data, createdAt: '2026-11-13T12:00:00.000Z' }} />);
  fireEvent.click(screen.getByText('Источник и сведения'));
  const row = screen.getByText('Дата загрузки').parentElement!;
  expect(row).toHaveTextContent('13.11.2026');
  expect(row).toBe(row.parentElement!.lastElementChild);
  expect(row.querySelector('time')).toHaveAttribute('dateTime', '2026-11-13T12:00:00.000Z');
  view.rerender(<BankTaskPreview data={data} />);
  expect(screen.queryByText('Дата загрузки')).not.toBeInTheDocument();
});
import { taskSourceDetails } from './task-source';

const base = { id: 'ege-test', title: 'Пример', gradeBand: 'grade_10_11' as const, topicPath: ['Магнитное поле'], source: { provider: 'Авторское' }, maxPoints: 2 };
const options = [{ id: 'one', content: 'Первый' }, { id: 'two', content: 'Второй' }];
const tasks: [AssessmentPackageTask, string, string][] = [
  [{ ...base, type: 'matching', rows: options, options, grading: { policy: 'ege_physics_matching_v1', matches: { one: 'one', two: 'two' } } }, 'Соответствие', 'ЕГЭ: соответствие · 0–2 балла'],
  [{ ...base, type: 'multiple_choice', options, grading: { policy: 'ege_physics_multiple_choice_v1', correctOptionIds: ['one', 'two'] } }, 'Несколько вариантов', 'ЕГЭ: выбор утверждений · 0–2 балла'],
];
afterEach(cleanup);
it.each<[AssessmentPackageTask, string]>([
  [{ ...base, type: 'single_choice', options: [{ id: 'third', content: 'Первое утверждение' }, { id: 'first', content: 'Второе утверждение' }, { id: 'second', content: 'Третье утверждение' }], grading: { correctOptionId: 'first' } }, '2'],
  [{ ...base, type: 'multiple_choice', options: [{ id: 'third', content: 'Первое утверждение' }, { id: 'first', content: 'Второе утверждение' }, { id: 'second', content: 'Третье утверждение' }], grading: { correctOptionIds: ['second', 'third'] } }, '1, 3'],
])('shows choice numbers in display order without repeating statements in the answer: %s', (task, expected) => {
  render(<BankTaskPreview data={{ id: 'task', version: 1, task, statement: 'Выберите верные утверждения.', images: {}, solution: 'Текст разбора.' }} />);
  const answer = screen.getByText('Ответ и проверка').parentElement!;
  expect(within(answer).getByText(expected, { exact: true })).toBeVisible();
  expect(within(answer).getByText('Текст разбора.')).toBeVisible();
  for (const content of ['Первое утверждение', 'Второе утверждение', 'Третье утверждение']) {
    expect(within(answer).queryByText(content)).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Варианты ответа' })).getByText(content)).toBeVisible();
  }
});
it.each(tasks)('keeps the actual choices and matching rows in condition-only comparison: %s', (task) => {
  render(<BankTaskPreview compact conditionOnly data={{ id: 'task', version: 1, task, statement: 'Условие для сравнения.', images: {}, solution: null }} />);
  expect(screen.getByText('Условие для сравнения.')).toBeVisible();
  expect(screen.getByRole('region', { name: 'Варианты ответа' })).toHaveTextContent('Первый');
  if (task.type === 'matching') expect(screen.getByRole('region', { name: 'Позиции соответствия' })).toHaveTextContent('Второй');
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByText('Ответ и проверка')).not.toBeInTheDocument();
  expect(screen.queryByText('Источник и сведения')).not.toBeInTheDocument();
});
it('distinguishes explicit non-exam sources from unclassified legacy records', () => {
  expect(taskSourceDetails({ provider: 'Авторское', kind: 'original', exam: 'none' })).toEqual(expect.arrayContaining([['Классификация', 'Не ЕГЭ'], ['Вид источника', 'Авторское']]));
  expect(taskSourceDetails({ provider: 'Автор' })).toContainEqual(['Классификация', 'Не указана']);
  expect(taskSourceDetails({ provider: 'Школково', examYear: 2026, examTaskNumber: 7 })).toContainEqual(['Классификация', 'ЕГЭ']);
  expect(taskSourceDetails({ provider: 'Школково', examYear: 2026 })).toContainEqual(['Классификация', 'Не указана']);
});
it('shows book classification, title and number in existing source details', () => {
  const task: AssessmentPackageTask = { ...base, type: 'matching', rows: options, options, source: { provider: 'Автор сборника', kind: 'taskbook', exam: 'none', collection: 'Сборник задач по физике', externalId: '123' }, grading: { matches: { one: 'one', two: 'two' } } };
  render(<BankTaskPreview data={{ id: 'task', version: 1, task, statement: 'Условие.', images: {}, solution: null }} />);
  fireEvent.click(screen.getByText('Источник и сведения'));
  const details = screen.getByText('Источник и сведения').parentElement!;
  for (const text of ['Не ЕГЭ', 'Задачник', 'Автор / составитель', 'Название задачника', 'Номер задачи в задачнике', 'Автор сборника', 'Сборник задач по физике', '123']) expect(within(details).getByText(text)).toBeVisible();
});
it('renders the subsection name, local number and source ID with distinct labels', () => {
  const task: AssessmentPackageTask = { ...base, type: 'extended', source: { provider: 'Школково', kind: 'platform', exam: 'ege', collection: '22.05 Кинематика. Равноускоренное. Прямолинейное', sectionCode: '22.05', taskNumber: 25, externalId: '86767', examYear: 2026, examTaskNumber: 22 } };
  render(<BankTaskPreview data={{ id: 'task', version: 1, task, statement: 'Условие.', images: {}, solution: null }} />);
  fireEvent.click(screen.getByText('Источник и сведения'));
  const details = screen.getByText('Источник и сведения').parentElement!;
  for (const text of ['Подраздел источника', task.source.collection!, 'Номер задачи в подразделе', '25', 'ID / номер в источнике', '86767', 'Код подраздела', '22.05', 'Год формата ЕГЭ']) expect(within(details).getByText(text)).toBeVisible();
  expect(within(details).queryByText('Подборка')).not.toBeInTheDocument();
});
it.each(['platform', 'taskbook', 'original'] as const)('shows the subject hierarchy independently of exam and source kind: %s', (kind) => {
  const task: AssessmentPackageTask = { ...base, type: 'extended', topicPath: ['Механика', 'Кинематика', 'Баллистика'], source: { provider: 'Пример источника', kind, exam: 'none', ...(kind === 'taskbook' ? { collection: 'Сборник задач по физике' } : {}) } };
  const view = render(<BankTaskPreview data={{ id: 'task', version: 1, task, statement: 'Условие.', images: {}, solution: null }} />);
  fireEvent.click(screen.getByText('Источник и сведения'));
  const details = screen.getByText('Источник и сведения').parentElement!;
  for (const [label, value] of [['Раздел', 'Механика'], ['Подраздел', 'Кинематика'], ['Тема', 'Баллистика']]) expect(within(details).getByText(label).nextElementSibling).toHaveTextContent(value);
  expect(within(details).getByText('Не ЕГЭ')).toBeVisible();
  view.rerender(<BankTaskPreview data={{ id: 'task', version: 1, task: { ...task, topicPath: ['Механика'] }, statement: 'Условие.', images: {}, solution: null }} />);
  expect(within(details).queryByText('Подраздел', { exact: true })).not.toBeInTheDocument();
  expect(within(details).queryByText('Тема', { exact: true })).not.toBeInTheDocument();
});
it.each(tasks)('shows the task type and grading policy in existing metadata', (task, type, policy) => {
  const data = { id: 'task', version: 2, task, statement: 'Условие.', images: {}, solution: null };
  const view = render(<BankTaskPreview data={data} />);
  fireEvent.click(screen.getByText('Источник и сведения'));
  const details = screen.getByText('Источник и сведения').parentElement!;
  expect(within(details).getByText(type)).toBeVisible();
  expect(within(details).getByText(policy)).toBeVisible();
  view.rerender(<BankTaskPreview data={data} hideAnswers />);
  expect(screen.queryByText('Источник и сведения')).not.toBeInTheDocument();
  expect(screen.queryByText(policy)).not.toBeInTheDocument();
});

it('enlarges only standalone figures in visible teacher preview content', () => {
  const image = (label: string) => `![${label}](images/graph.png)`;
  const task: AssessmentPackageTask = { ...base, type: 'matching',
    rows: [{ id: 'a', content: image('График А') }, { id: 'b', content: image('График Б') }],
    options: [{ id: 'one', content: image('Вариант') }, { id: 'two', content: 'Второй' }],
    grading: { matches: { a: 'one', b: 'two' } },
  };
  const data = { id: 'task', version: 1, task, images: { 'images/graph.png': '/teacher/assessment-bank/tasks/task/images/graph.png?version=1' },
    statement: `[${image('Ссылка')}](https://example.org/source)`, solution: image('Разбор') };
  const view = render(<BankTaskPreview compact zoomFigures data={data} />);
  for (const label of ['График А', 'График Б', 'Вариант']) {
    expect(screen.getByRole('button', { name: `Увеличить рисунок: ${label}` })).toBeVisible();
  }
  expect(screen.getByRole('link', { name: 'Ссылка' }).querySelector('button')).toBeNull();
  const answer = screen.getByText('Ответ и проверка').parentElement!;
  expect(within(answer).getByText('Ответ и проверка')).toBeVisible();
  expect(within(answer).getByRole('img', { hidden: true })).not.toBeVisible();
  fireEvent.click(screen.getByText('Ответ и проверка'));
  expect(within(answer).getByRole('button', { name: 'Увеличить рисунок: Разбор' })).toBeVisible();
  view.rerender(<BankTaskPreview compact data={data} />);
  expect(screen.queryByRole('button', { name: /Увеличить рисунок/ })).not.toBeInTheDocument();
});

it('opens the extended reference with its figures in the bank and respects condition-only previews', () => {
  const data = { id: 'task', version: 1, task: { ...base, type: 'extended' as const }, statement: 'Условие.',
    solution: 'Ход решения.\n\n![Схема](images/graph.png)', images: { 'images/graph.png': '/teacher/assessment-bank/tasks/task/images/graph.png?version=1' } };
  const view = render(<BankTaskPreview compact zoomFigures data={data} renderDetails={sections => <BankTaskDetails {...sections} />} />);
  expect(screen.queryByText('Ход решения.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Эталонное решение' }));
  const reference = screen.getByRole('region', { name: 'Эталонное решение' });
  expect(within(reference).getByText('Ход решения.')).toBeVisible();
  expect(within(reference).getByRole('button', { name: 'Увеличить рисунок: Схема' })).toBeVisible();
  view.rerender(<BankTaskPreview compact data={data} />);
  expect(screen.getByText('Эталонное решение')).toBeVisible();
  fireEvent.click(screen.getByText('Эталонное решение'));
  expect(screen.getByText('Ход решения.')).toBeVisible();
  view.rerender(<BankTaskPreview compact conditionOnly data={data} />);
  expect(screen.queryByText('Ход решения.')).not.toBeInTheDocument();
  view.rerender(<BankTaskPreview compact data={{ ...data, solution: null }} />);
  expect(screen.queryByText('Эталонное решение')).not.toBeInTheDocument();
});
