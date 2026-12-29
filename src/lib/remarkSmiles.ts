import type { Root, Parent } from 'mdast';

const SMILES_TOKEN_START = '\uE000SMILES_';
const SMILES_TOKEN_END = '\uE001';
const SMILES_PLACEHOLDER_SPLIT = /(\uE000SMILES_\d+\uE001)/g;
const SMILES_PLACEHOLDER_EXACT = /^\uE000SMILES_(\d+)\uE001$/;
const INLINE_SMILES_SPLIT = /(@smiles\{[^}\n\r]+\})/g;
const INLINE_SMILES_EXACT = /^@smiles\{([^}\n\r]+)\}$/;

/**
 * Replaces `@smiles{...}` outside fenced code blocks and inline code spans with
 * Markdown-inert placeholders so characters like `*` or `[C](*)` in SMILES/reaction
 * strings are never parsed as emphasis or links before `remarkSmilesInline` runs.
 */
export function protectInlineSmiles(markdown: string): {
  markdown: string;
  tokens: string[];
} {
  if (!markdown || !markdown.includes('@smiles{')) {
    return { markdown, tokens: [] };
  }

  const tokens: string[] = [];
  let result = '';
  let i = 0;
  const len = markdown.length;
  let atLineStart = true;

  while (i < len) {
    // Skip fenced code blocks (``` or ~~~) at line start (up to 3 leading spaces).
    if (atLineStart) {
      let wsEnd = i;
      while (wsEnd < len && wsEnd - i < 3 && markdown[wsEnd] === ' ') {
        wsEnd += 1;
      }
      const fenceChar = markdown[wsEnd];
      if (fenceChar === '`' || fenceChar === '~') {
        let fenceLen = 0;
        while (wsEnd + fenceLen < len && markdown[wsEnd + fenceLen] === fenceChar) {
          fenceLen += 1;
        }
        if (fenceLen >= 3) {
          const lineEnd = markdown.indexOf('\n', wsEnd + fenceLen);
          if (lineEnd === -1) {
            result += markdown.slice(i);
            break;
          }
          result += markdown.slice(i, lineEnd + 1);
          i = lineEnd + 1;

          // Consume until matching closing fence or EOF.
          const closePattern = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
          while (i < len) {
            const nextNl = markdown.indexOf('\n', i);
            const rawLine = nextNl === -1 ? markdown.slice(i) : markdown.slice(i, nextNl);
            const trimmedLine = rawLine.replace(/\r$/, '');
            if (nextNl === -1) {
              result += rawLine;
              i = len;
              break;
            }
            result += rawLine + '\n';
            i = nextNl + 1;
            if (closePattern.test(trimmedLine)) {
              break;
            }
          }
          atLineStart = true;
          continue;
        }
      }
    }

    const ch = markdown[i];

    // Skip inline code spans (`...`, matching backtick run length).
    if (ch === '`') {
      let tickLen = 0;
      while (i + tickLen < len && markdown[i + tickLen] === '`') {
        tickLen += 1;
      }
      const ticks = markdown.slice(i, i + tickLen);
      const closeIdx = markdown.indexOf(ticks, i + tickLen);
      if (closeIdx !== -1) {
        // Make sure closing run has exact same length.
        let searchFrom = i + tickLen;
        let foundClose = -1;
        while (searchFrom < len) {
          const candidate = markdown.indexOf(ticks, searchFrom);
          if (candidate === -1) break;
          const after = candidate + tickLen;
          if (markdown[after] !== '`') {
            foundClose = after;
            break;
          }
          let extra = after;
          while (extra < len && markdown[extra] === '`') extra += 1;
          searchFrom = extra;
        }
        if (foundClose !== -1) {
          const slice = markdown.slice(i, foundClose);
          result += slice;
          atLineStart = slice.endsWith('\n');
          i = foundClose;
          continue;
        }
      }
      result += ticks;
      i += tickLen;
      atLineStart = false;
      continue;
    }

    // Match @smiles{...}
    if (ch === '@' && markdown.startsWith('@smiles{', i)) {
      const contentStart = i + '@smiles{'.length;
      let j = contentStart;
      let foundEnd = -1;
      while (j < len) {
        const c = markdown[j];
        if (c === '\n' || c === '\r') break;
        if (c === '}') {
          foundEnd = j;
          break;
        }
        j += 1;
      }
      if (foundEnd > contentStart) {
        const smiles = markdown.slice(contentStart, foundEnd).trim();
        if (smiles) {
          const tokenIndex = tokens.length;
          tokens.push(smiles);
          result += `${SMILES_TOKEN_START}${tokenIndex}${SMILES_TOKEN_END}`;
          i = foundEnd + 1;
          atLineStart = false;
          continue;
        }
      }
    }

    result += ch;
    atLineStart = ch === '\n';
    i += 1;
  }

  return { markdown: result, tokens };
}

function makeInlineSmilesNode(smiles: string) {
  return {
    type: 'inlineSmiles' as unknown as 'text',
    data: {
      hName: 'span',
      hProperties: {
        'data-smiles': smiles,
        className: 'inline-smiles-token',
      },
    },
  };
}

export function remarkSmilesInline(options?: { tokens?: string[] }) {
  const tokens = options?.tokens ?? [];

  return (tree: Root) => {
    function visit(node: Parent) {
      if (!node || !Array.isArray(node.children)) return;
      const newChildren: typeof node.children = [];

      for (const child of node.children) {
        // Escape rule: code spans and code blocks are preserved as literal text
        if (child.type === 'inlineCode' || child.type === 'code') {
          newChildren.push(child);
          continue;
        }

        if (child.type === 'text' && typeof child.value === 'string') {
          if (tokens.length > 0 && child.value.includes(SMILES_TOKEN_START)) {
            const parts = child.value.split(SMILES_PLACEHOLDER_SPLIT);
            for (const part of parts) {
              const match = SMILES_PLACEHOLDER_EXACT.exec(part);
              if (match) {
                const smiles = tokens[Number.parseInt(match[1], 10)];
                if (typeof smiles === 'string' && smiles) {
                  newChildren.push(makeInlineSmilesNode(smiles) as unknown as typeof child);
                }
              } else if (part) {
                newChildren.push({ type: 'text', value: part });
              }
            }
            continue;
          }

          if (child.value.includes('@smiles{')) {
            const parts = child.value.split(INLINE_SMILES_SPLIT);
            for (const part of parts) {
              const match = INLINE_SMILES_EXACT.exec(part);
              if (match) {
                const smiles = match[1].trim();
                newChildren.push(makeInlineSmilesNode(smiles) as unknown as typeof child);
              } else if (part) {
                newChildren.push({ type: 'text', value: part });
              }
            }
            continue;
          }
        }

        if ('children' in child && Array.isArray((child as Parent).children)) {
          visit(child as Parent);
        }
        newChildren.push(child);
      }
      node.children = newChildren;
    }

    visit(tree);
  };
}
