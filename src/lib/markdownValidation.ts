import { isValidSmilesString, normalizeSmiles } from './smiles';
import { validateMermaidSyntax } from './mermaidRenderer';

export interface MarkdownValidationResult {
  hasInvalid: boolean;
  invalidSmiles: string[];
  invalidMermaid: string[];
}

export async function validateMarkdownEmbeds(text: string): Promise<MarkdownValidationResult> {
  const invalidSmiles: string[] = [];
  const invalidMermaid: string[] = [];

  if (!text || !text.trim()) {
    return { hasInvalid: false, invalidSmiles: [], invalidMermaid: [] };
  }

  // 1. Find fenced smiles blocks
  const fencedSmilesRegex = /```smiles\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fencedSmilesRegex.exec(text)) !== null) {
    const rawSmiles = normalizeSmiles(match[1]);
    if (rawSmiles) {
      const valid = await isValidSmilesString(rawSmiles);
      if (!valid) {
        invalidSmiles.push(rawSmiles);
      }
    }
  }

  // 2. Find inline @smiles{...} that are NOT inside inline code spans
  // Strip out any inline code `...` before checking for @smiles{...}
  const textWithoutCodeSpans = text.replace(/`[^`]+`/g, '');
  const inlineSmilesRegex = /@smiles\{([^}\n\r]+)\}/gi;
  while ((match = inlineSmilesRegex.exec(textWithoutCodeSpans)) !== null) {
    const rawSmiles = normalizeSmiles(match[1]);
    if (rawSmiles) {
      const valid = await isValidSmilesString(rawSmiles);
      if (!valid) {
        invalidSmiles.push(rawSmiles);
      }
    }
  }

  // 3. Find fenced mermaid blocks
  const fencedMermaidRegex = /```mermaid\s*([\s\S]*?)```/gi;
  while ((match = fencedMermaidRegex.exec(text)) !== null) {
    const mermaidCode = match[1].trim();
    if (mermaidCode) {
      const valid = await validateMermaidSyntax(mermaidCode);
      if (!valid) {
        invalidMermaid.push(mermaidCode);
      }
    }
  }

  return {
    hasInvalid: invalidSmiles.length > 0 || invalidMermaid.length > 0,
    invalidSmiles,
    invalidMermaid,
  };
}
