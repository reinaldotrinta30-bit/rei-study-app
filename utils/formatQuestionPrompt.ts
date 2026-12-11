const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const CLOSING_COMMAND_REGEX =
  /([.!?;:])\s+((?:<(?:strong|b)>)?(?:Assinale|Marque|Indique|Julgue|Est[áa]o?\s+corret|S[ãa]o\s+corret|[ÉE]\s+corret|Com\s+base|Considerando|A\s+partir|Diante\s+d|Sobre\s+os?\s+ite|Sobre\s+as?\s+assertiv|Sobre\s+as?\s+afirmativ|Acerca\s+d|Quanto\s+[àa]|A\s+sequ[êe]ncia|Pode-se\s+afirmar|Ap[óo]s\s+a\s+an[áa]lise|Dos\s+itens|Das\s+afirmativas|Das\s+assertivas)[\s\S]*)$/i;

interface ParsedItem {
  badge: string;
  text: string;
}

/**
 * Quebra itens romanos que vieram colados na mesma linha (ex: "...licitação. I. A. II. B. III. C.")
 * Só divide quando encontra sequência real começando em I e seguindo para II+ após pontuação.
 */
function splitInlineRomanLine(line: string): string[] {
  const tags: string[] = [];
  const safeLine = line.replace(/<(?!\/?(?:strong|b)\b)[^>]+>/gi, (m) => {
    tags.push(m);
    return `@@TAG_${tags.length - 1}@@`;
  });

  const markerRegex =
    /(^|[.!?:;]\s+)((?:<(?:strong|b)>)?\s*(I|II|III|IV|V|VI|VII|VIII|IX|X)(?:\s*<\/(?:strong|b)>)?\s*(?:[.)]|\s*[-–—]\s+)(?:\s*<\/(?:strong|b)>)?\s+)/g;

  const matches: Array<{ splitAt: number; numeral: string }> = [];
  let match: RegExpExecArray | null;

  while ((match = markerRegex.exec(safeLine)) !== null) {
    matches.push({
      splitAt: match.index + match[1].length,
      numeral: match[3],
    });
  }

  // Encontra sequência estrita I -> II -> III...
  let bestRun: number[] = [];
  for (let i = 0; i < matches.length; i++) {
    if (matches[i].numeral !== 'I') continue;
    const run = [matches[i].splitAt];
    let expectedIdx = 1;
    for (let j = i + 1; j < matches.length && expectedIdx < ROMAN_NUMERALS.length; j++) {
      if (matches[j].numeral === ROMAN_NUMERALS[expectedIdx]) {
        run.push(matches[j].splitAt);
        expectedIdx++;
      }
    }
    if (run.length >= 2 && run.length > bestRun.length) {
      bestRun = run;
    }
  }

  if (bestRun.length < 2) return [line];

  const restore = (s: string) => s.replace(/@@TAG_(\d+)@@/g, (_, idx) => tags[Number(idx)] || '');
  const parts: string[] = [];

  const intro = safeLine.slice(0, bestRun[0]).trim();
  if (intro) parts.push(restore(intro));

  for (let k = 0; k < bestRun.length; k++) {
    const start = bestRun[k];
    const end = k + 1 < bestRun.length ? bestRun[k + 1] : safeLine.length;
    const chunk = safeLine.slice(start, end).trim();
    if (chunk) parts.push(restore(chunk));
  }

  return parts;
}

function matchRomanLine(line: string): { numeral: string; text: string } | null {
  const m = line.match(
    /^(<(?:strong|b)>)?\s*(I|II|III|IV|V|VI|VII|VIII|IX|X)(\s*<\/(?:strong|b)>)?\s*(?:[.)]|[-–—])(\s*<\/(?:strong|b)>)?\s+([\s\S]+)$/i
  );
  if (!m) return null;

  const numeral = m[2].toUpperCase();
  if (!ROMAN_NUMERALS.includes(numeral)) return null;

  const openBold = m[1] || '';
  const closedBold = Boolean(m[3] || m[4]);
  const text = (openBold && !closedBold ? openBold : '') + m[5].trim();
  return { numeral, text };
}

function matchParenLine(line: string): { badge: string; text: string } | null {
  const m = line.match(
    /^(<(?:strong|b)>)?\s*\(\s*_*\s*\)(\s*<\/(?:strong|b)>)?\s+([\s\S]+)$/i
  );
  if (!m) return null;

  const openBold = m[1] || '';
  const closedBold = Boolean(m[2]);
  const text = (openBold && !closedBold ? openBold : '') + m[3].trim();
  return { badge: '( )', text };
}

function matchNumberedLine(line: string): { num: number; text: string } | null {
  const m = line.match(
    /^(<(?:strong|b)>)?\s*(\d{1,2})(\s*<\/(?:strong|b)>)?\s*[.)](\s*<\/(?:strong|b)>)?\s+([\s\S]+)$/i
  );
  if (!m) return null;

  const num = Number(m[2]);
  const openBold = m[1] || '';
  const closedBold = Boolean(m[3] || m[4]);
  const text = (openBold && !closedBold ? openBold : '') + m[5].trim();
  return { num, text };
}

/**
 * Formata automaticamente enunciados que contêm blocos de itens (I a V, V/F ou 1 a N),
 * preservando o HTML original intacto caso não haja sequência de itens.
 */
export function formatQuestionPrompt(html: string): string {
  if (!html || typeof html !== 'string') return html;
  if (html.includes('q-items-box')) return html;

  // 1. Converte quebras HTML (<p>, <br>) em linhas lógicas
  const normalized = html
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/^<p[^>]*>/i, '')
    .replace(/<\/p>$/i, '');

  const rawLines = normalized
    .split('\n')
    .map((l) => l.replace(/^<p[^>]*>/i, '').replace(/<\/p>$/i, '').trim())
    .filter(Boolean);

  // 2. Separa itens romanos que eventualmente estejam colados na mesma linha
  const lines = rawLines.flatMap((line) => splitInlineRomanLine(line));

  let startIdx = -1;
  let endIdx = -1;
  let items: ParsedItem[] = [];

  // Tentativa A: Algarismos Romanos (I, II, III, IV, V...)
  for (let i = 0; i < lines.length; i++) {
    const first = matchRomanLine(lines[i]);
    if (!first || first.numeral !== 'I') continue;

    const collected: ParsedItem[] = [{ badge: 'I', text: first.text }];
    let expected = 1;
    let j = i + 1;

    while (j < lines.length && expected < ROMAN_NUMERALS.length) {
      const next = matchRomanLine(lines[j]);
      if (next && next.numeral === ROMAN_NUMERALS[expected]) {
        collected.push({ badge: next.numeral, text: next.text });
        expected++;
        j++;
      } else {
        break;
      }
    }

    if (collected.length >= 2) {
      startIdx = i;
      endIdx = j;
      items = collected;
      break;
    }
  }

  // Tentativa B: Itens de parênteses ( ) para questões de V ou F / associação
  if (items.length < 2) {
    for (let i = 0; i < lines.length; i++) {
      const first = matchParenLine(lines[i]);
      if (!first) continue;

      const collected: ParsedItem[] = [first];
      let j = i + 1;
      while (j < lines.length) {
        const next = matchParenLine(lines[j]);
        if (next) {
          collected.push(next);
          j++;
        } else {
          break;
        }
      }

      if (collected.length >= 2) {
        startIdx = i;
        endIdx = j;
        items = collected;
        break;
      }
    }
  }

  // Tentativa C: Assertivas numeradas (1., 2., 3...) em linhas separadas
  if (items.length < 2) {
    for (let i = 0; i < lines.length; i++) {
      const first = matchNumberedLine(lines[i]);
      if (!first || first.num !== 1) continue;

      const collected: ParsedItem[] = [{ badge: '1', text: first.text }];
      let expected = 2;
      let j = i + 1;

      while (j < lines.length) {
        const next = matchNumberedLine(lines[j]);
        if (next && next.num === expected) {
          collected.push({ badge: String(next.num), text: next.text });
          expected++;
          j++;
        } else {
          break;
        }
      }

      if (collected.length >= 2) {
        startIdx = i;
        endIdx = j;
        items = collected;
        break;
      }
    }
  }

  // Se não encontrou sequência real de itens, devolve o texto original sem tocar
  if (items.length < 2) return html;

  const introLines = lines.slice(0, startIdx);
  const outroLines = lines.slice(endIdx);

  // Se o comando final ("Assinale a alternativa correta.") veio colado no fim do último item, separa
  const lastItem = items[items.length - 1];
  const closingMatch = lastItem.text.match(CLOSING_COMMAND_REGEX);
  if (closingMatch && closingMatch.index !== undefined) {
    lastItem.text = lastItem.text.slice(0, closingMatch.index + closingMatch[1].length).trim();
    outroLines.unshift(closingMatch[2].trim());
  }

  const introHtml = introLines.map((l) => `<p>${l}</p>`).join('');

  const itemsHtml = `<div class="q-items-box">${items
    .map(
      (item) =>
        `<div class="q-item-row"><span class="q-item-badge">${item.badge}</span><div class="q-item-text">${item.text}</div></div>`
    )
    .join('')}</div>`;

  const outroHtml = outroLines
    .map((l, idx) => `<p class="${idx === 0 ? 'q-closing-command' : ''}">${l}</p>`)
    .join('');

  return `${introHtml}${itemsHtml}${outroHtml}`;
}