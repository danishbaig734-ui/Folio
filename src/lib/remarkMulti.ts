import type { Parent, Root } from 'mdast';
import { MULTI_PLACEHOLDER_EXACT, MULTI_TOKEN_START } from './multiCard.ts';

function makeMultiBlockNode(multiIndex: number) {
  return {
    type: 'multiBlock' as unknown as 'paragraph',
    data: {
      hName: 'div',
      hProperties: {
        'data-multi-index': String(multiIndex),
        className: 'multi-choice-block-slot',
      },
    },
  };
}

export function remarkMultiBlock() {
  return (tree: Root) => {
    function visit(node: Parent) {
      if (!node || !Array.isArray(node.children)) return;
      const newChildren: typeof node.children = [];

      for (const child of node.children) {
        if (child.type === 'code' || child.type === 'inlineCode') {
          newChildren.push(child);
          continue;
        }

        if (
          child.type === 'paragraph' &&
          Array.isArray(child.children) &&
          child.children.length === 1 &&
          child.children[0].type === 'text' &&
          typeof child.children[0].value === 'string'
        ) {
          const match = MULTI_PLACEHOLDER_EXACT.exec(child.children[0].value.trim());
          if (match) {
            const idx = Number.parseInt(match[1], 10);
            if (Number.isFinite(idx)) {
              newChildren.push(makeMultiBlockNode(idx) as unknown as typeof child);
              continue;
            }
          }
        }

        if (
          child.type === 'text' &&
          typeof child.value === 'string' &&
          child.value.includes(MULTI_TOKEN_START)
        ) {
          const match = MULTI_PLACEHOLDER_EXACT.exec(child.value.trim());
          if (match) {
            const idx = Number.parseInt(match[1], 10);
            if (Number.isFinite(idx)) {
              newChildren.push(makeMultiBlockNode(idx) as unknown as typeof child);
              continue;
            }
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
