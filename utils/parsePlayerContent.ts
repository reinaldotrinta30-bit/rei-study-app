import katex from 'katex';
import { formatQuestionPrompt } from './formatQuestionPrompt';

export function parsePlayerContent(c: any, formatPrompt = true) {
  const applyMarkdown = (text: string) => {
    if (!text || typeof text !== 'string') return text;
    let p = text;

    p = p.replace(/(?<!\\)\b(R|US|U)\$(?=(?:\s|&nbsp;)*\d)/g, '%%CURR_$1%%');

    p = p.replace(/\$\$\s*([\s\S]*?)\s*\$\$/g, (match, formula) => {
      try {
        return `<div class="math-display">${katex.renderToString(formula, {
          displayMode: true,
          throwOnError: false,
        })}</div>`;
      } catch {
        return match;
      }
    });

    p = p.replace(/(?<!\\)(?<!\$)\$(?!\s|&nbsp;)([^$\n]+?)(?<!\s)\$(?!\$)(?!\d)/g, (match, formula) => {
      try {
        return katex.renderToString(formula, {
          displayMode: false,
          throwOnError: false,
        });
      } catch {
        return match;
      }
    });

    p = p.replace(/%%CURR_(R|US|U)%%/g, '$1$');

    p = p
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/==(.*?)==/g, '<mark class="bg-yellow-200/50 text-inherit px-1 rounded">$1</mark>')
      .replace(/__(.*?)__/g, '<u>$1</u>');

    if (!p.includes('<p>')) p = p.replace(/\n/g, '<br/>');
    return p;
  };

  let parsed = c;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch {}
    try { if (typeof parsed === 'string') parsed = JSON.parse(parsed); } catch {}
  }

  if (parsed && typeof parsed === 'object') {
    const clone = { ...parsed };
    if (clone.front) clone.front = applyMarkdown(clone.front);
    if (clone.back) clone.back = applyMarkdown(clone.back);
    if (clone.prompt) {
      clone.prompt = formatPrompt
        ? formatQuestionPrompt(applyMarkdown(clone.prompt))
        : applyMarkdown(clone.prompt);
    }
    if (clone.explanation) clone.explanation = applyMarkdown(clone.explanation);
    if (clone.options && Array.isArray(clone.options)) {
      clone.options = clone.options.map((opt: any) => ({
        ...opt,
        text: applyMarkdown(opt.text),
      }));
    }
    return clone;
  }

  return {};
}