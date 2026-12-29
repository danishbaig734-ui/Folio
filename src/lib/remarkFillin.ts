import type { Parent, Root } from 'mdast';
import {
  FILLIN_PLACEHOLDER_EXACT,
  FILLIN_PLACEHOLDER_SPLIT,
  FILLIN_TOKEN_START,
} from './fillinCard.ts';

function makeInlineFillinNode(blankIndex: number) {
  return {
    type: 'inlineFillin' as unknown as 'text',
    data: {
      hName: 'span',
      hProperties: {
        'data-fillin-index': String(blankIndex),
        className: 'inline-fillin-slot',
      },
    },
  };
}

export function remarkFillinInline() {
  return (tree: Root) => {
    function visit(node: Parent) {
      if (!node || !Array.isArray(node.children)) return;
      const newChildren: typeof node.children = [];

      for (const child of node.children) {
        if (child.type === 'inlineCode' || child.type === 'code') {
          newChildren.push(child);
          continue;
        }

        if (
          child.type === 'text' &&
          typeof child.value === 'string' &&
          child.value.includes(FILLIN_TOKEN_START)
        ) {
          const parts = child.value.split(FILLIN_PLACEHOLDER_SPLIT);
          for (const part of parts) {
            const match = FILLIN_PLACEHOLDER_EXACT.exec(part);
            if (match) {
              const idx = Number.parseInt(match[1], 10);
              if (Number.isFinite(idx)) {
                newChildren.push(makeInlineFillinNode(idx) as unknown as typeof child);
              }
            } else if (part) {
              newChildren.push({ type: 'text', value: part });
            }
          }
          continue;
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
