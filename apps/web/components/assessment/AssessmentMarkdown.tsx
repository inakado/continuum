"use client";

import { createElement, memo, useEffect, useRef, type HTMLAttributes } from 'react';
import { parseAssessmentMarkdown, type AssessmentMarkdownNode } from '@continuum/shared';
import AssessmentImage from './AssessmentImage';
import styles from './assessment-content.module.css';
import { useLessonFormulaRenderer } from '@/components/interactive-lesson/authoring/LessonEnvironment';

const base = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000';
const imageUrl = (path: string) => path.startsWith('/teacher/assessment-bank/') || path.startsWith('/student/assessment-works/') ? `${base}${path}` : '';

type MathMetrics = { display: boolean; em: number; ex: number; containerWidth: number; scale: number; family: string };
type MathRuntime = { startup?: { promise?: Promise<void>; document?: { reset: () => void; updateDocument: () => void } }; getMetricsFor?: (node: HTMLElement, display: boolean) => MathMetrics; tex2chtmlPromise?: (tex: string, options: MathMetrics) => Promise<HTMLElement> };
let mathReady: Promise<MathRuntime> | undefined;
function loadMath() {
  if (mathReady) return mathReady;
  mathReady = new Promise<MathRuntime>((resolve, reject) => {
    const runtimeWindow = window as Window & { MathJax?: MathRuntime | object };
    runtimeWindow.MathJax = {
      loader: { paths: { mathjax: '/vendor/mathjax', fonts: '/vendor/mathjax/fonts' }, load: ['[tex]/ams'] },
      tex: { packages: ['base', 'ams'], maxBuffer: 8000, maxMacros: 1000 },
      output: { font: 'mathjax-newcm', linebreaks: { inline: false } }, startup: { typeset: false },
    };
    const script = document.createElement('script'); script.src = '/vendor/mathjax/tex-chtml.js'; script.async = true;
    script.onload = () => {
      const runtime = runtimeWindow.MathJax as MathRuntime;
      void (runtime.startup?.promise ?? Promise.resolve()).then(() => {
        if (!runtime.tex2chtmlPromise || !runtime.getMetricsFor || !runtime.startup?.document) throw new Error('MathJax не загрузился.');
        resolve(runtime);
      }).catch(reject);
    };
    script.onerror = () => { mathReady = undefined; script.remove(); reject(new Error('Не удалось загрузить формулы.')); };
    document.head.appendChild(script);
  });
  return mathReady;
}
type FormulaProps = { value: string; display: boolean; punctuation?: string; attributes?: HTMLAttributes<HTMLSpanElement> };
function formulaClass(display: boolean, extra?: string) {
  return [display ? styles.displayMath : styles.inlineMath, extra].filter(Boolean).join(' ');
}
export function AssessmentFormula(props: FormulaProps) {
  const render = useLessonFormulaRenderer();
  return render ? <span {...props.attributes} className={formulaClass(props.display, props.attributes?.className)}>{render(props.value + (props.punctuation ?? ''), props.display)}</span> : <LiveAssessmentFormula {...props} />;
}
function LiveAssessmentFormula({ value, display, punctuation = '', attributes }: FormulaProps) {
  const slot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (slot.current) slot.current.textContent = value + punctuation;
    let active = true;
    let revision = 0;
    const parent = slot.current?.parentElement;
    let width = parent?.getBoundingClientRect().width;
    let fontSize = parent ? getComputedStyle(parent).fontSize : undefined;
    async function typeset() {
      const current = ++revision;
      try {
        const runtime = await loadMath();
        await document.fonts?.ready;
        if (!active || current !== revision || !slot.current) return;
        const metrics = runtime.getMetricsFor!(slot.current, display);
        const node = await runtime.tex2chtmlPromise!(value + punctuation, metrics);
        if (active && current === revision && slot.current) {
          slot.current.replaceChildren(node);
          runtime.startup!.document!.reset();
          runtime.startup!.document!.updateDocument();
          const container = slot.current.parentElement;
          const style = container ? getComputedStyle(container) : undefined;
          const contentWidth = container ? container.getBoundingClientRect().width
            - (parseFloat(style?.paddingLeft ?? '0') || 0) - (parseFloat(style?.paddingRight ?? '0') || 0)
            - (parseFloat(style?.borderLeftWidth ?? '0') || 0) - (parseFloat(style?.borderRightWidth ?? '0') || 0) : 0;
          const availableWidth = contentWidth > 0 ? contentWidth : metrics.containerWidth;
          slot.current.toggleAttribute('data-overflow', !display && node.getBoundingClientRect().width > availableWidth + 1);
          slot.current.removeAttribute('title');
        }
      } catch {
        if (active && current === revision && slot.current) slot.current.title = 'Не удалось обновить отображение формулы. Попробуйте обновить страницу.';
      }
    }
    void typeset();
    const settleWidth = parent?.closest('[data-settle-math]');
    let resizeTimer: number | undefined;
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(([entry]) => {
      const nextFontSize = parent ? getComputedStyle(parent).fontSize : undefined;
      if (entry && (entry.contentRect.width !== width || nextFontSize !== fontSize)) {
        width = entry.contentRect.width;
        fontSize = nextFontSize;
        if (settleWidth) {
          window.clearTimeout(resizeTimer);
          resizeTimer = window.setTimeout(typeset, 120);
        } else {
          void typeset();
        }
      }
    });
    if (parent) observer?.observe(parent);
    return () => { active = false; observer?.disconnect(); window.clearTimeout(resizeTimer); };
  }, [value, display, punctuation]);
  // MathJax owns these children; React must not reconcile replaced text nodes.
  return <span {...attributes} className={formulaClass(display, attributes?.className)} ref={slot} />;
}
type EnlargeImage = (image: HTMLImageElement) => void;

type MarkdownDecorations = {
  renderText: (value: string, key: string) => React.ReactNode;
  formulaAttributes: (key: string) => HTMLAttributes<HTMLSpanElement>;
};

function renderNodes(nodes: AssessmentMarkdownNode[], images: Record<string, string>, prefix = 'n', onEnlarge?: EnlargeImage, decorations?: MarkdownDecorations): React.ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${prefix}-${index}`;
    if (node.kind === 'text') {
      const previous = nodes[index - 1];
      const value = previous?.kind === 'math' && !previous.display ? node.value.replace(/^[.,;:!?…]+/, '') : node.value;
      return decorations ? decorations.renderText(value, key) : value;
    }
    if (node.kind === 'math') {
      const next = nodes[index + 1];
      const punctuation = !node.display && next?.kind === 'text' ? next.value.match(/^[.,;:!?…]+/)?.[0] ?? '' : '';
      return <AssessmentFormula key={`${key}-${node.value}`} value={node.value} display={node.display} punctuation={punctuation} attributes={decorations?.formulaAttributes(key)} />;
    }
    if (node.kind === 'image') {
      const src = imageUrl(images[node.src] ?? '');
      return src ? <AssessmentImage key={`${key}-${src}`} src={src} alt={node.alt} onEnlarge={onEnlarge} /> : <span key={key} role="alert">Рисунок недоступен: {node.alt}</span>;
    }
    if (node.kind === 'link') return <a key={key} href={node.href} target="_blank" rel="noopener noreferrer">{renderNodes(node.children, images, key)}</a>;
    const content = createElement(node.tag, { key, style: node.align ? { textAlign: node.align } : undefined }, ...(node.tag === 'br' ? [] : renderNodes(node.children, images, key, onEnlarge, decorations)));
    return node.tag === 'table' ? <div key={key} className={styles.tableScroll} tabIndex={0} role="region" aria-label="Таблица данных">{content}</div> : content;
  });
}
function referenceHeading(node: AssessmentMarkdownNode) {
  if (node.kind !== 'element' || node.tag !== 'h3' || node.children.length !== 1) return;
  const title = node.children[0];
  return title.kind === 'text' ? title.value.trim() : undefined;
}

const AssessmentMarkdown = memo(function AssessmentMarkdown({ text, images, onEnlarge, decorations, reference = false }: {
  text: string; images: Record<string, string>; onEnlarge?: EnlargeImage; decorations?: MarkdownDecorations; reference?: boolean;
}) {
  try {
    const nodes = parseAssessmentMarkdown(text);
    const render = (part: AssessmentMarkdownNode[]) => renderNodes(part, images, 'n', onEnlarge, decorations);
    if (reference && nodes.length && referenceHeading(nodes[0]) === 'Дано') {
      const solution = nodes.findIndex(node => referenceHeading(node) === 'Решение');
      const answer = nodes.findIndex(node => referenceHeading(node) === 'Ответ');
      if (solution > 1 && answer > solution + 1 && answer < nodes.length - 1) {
        return <div className={`${styles.markdown} ${styles.referenceSheet}`}>
          <div className={styles.referenceGrid}>
            <section aria-label="Дано" className={styles.given}>{render(nodes.slice(0, solution))}</section>
            <div className={styles.working}>
              <section aria-label="Решение">{render(nodes.slice(solution, answer))}</section>
              <section aria-label="Ответ" className={styles.conclusion}>{render(nodes.slice(answer))}</section>
            </div>
          </div>
        </div>;
      }
    }
    return <div className={styles.markdown}>{render(nodes)}</div>;
  } catch { return <p role="alert">Не удалось отобразить текст задания.</p>; }
});
export default AssessmentMarkdown;
