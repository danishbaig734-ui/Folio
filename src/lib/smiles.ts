import type SmilesDrawerNS from 'smiles-drawer';

export type SmilesThemeKey =
  | 'light-default'
  | 'dark-default'
  | 'light-container'
  | 'dark-container';

export type SmilesSurface = 'default' | 'primary-container';

export type SmilesKind = 'molecule' | 'reaction';

export type SmilesParseOutcome =
  | { status: 'empty' }
  | { status: 'valid'; kind: SmilesKind; tree: unknown }
  | { status: 'invalid'; kind: SmilesKind; error: string; suggestion?: string };

export interface RenderedSmilesSvg {
  viewBox: string;
  markup: string;
  uid: string;
  kind?: SmilesKind;
}

export type RenderSmilesResult =
  | { status: 'empty' }
  | { status: 'ready'; kind: SmilesKind; rendered: RenderedSmilesSvg }
  | { status: 'error'; kind: SmilesKind; error: string; suggestion?: string };

const MAX_CACHE_ENTRIES = 500;
const BARE_CARBON_WILDCARD_PATTERN = /\[C\]\(\*\)\(\*\)\*/;
const BARE_CARBON_WILDCARD_SUGGESTION = 'Try [CH](*)(*)* or [C+](*)(*)* instead.';

type SmilesDrawerModule = typeof SmilesDrawerNS & {
  parseReaction?: (
    reactionSmiles: string,
    successCallback: (tree: unknown) => void,
    errorCallback?: (error: unknown) => void
  ) => void;
  ReactionDrawer?: new (
    reactionOptions?: Record<string, unknown>,
    moleculeOptions?: Record<string, unknown>
  ) => {
    draw: (
      reaction: unknown,
      target: SVGSVGElement,
      themeName: string,
      weights?: unknown,
      textAboveArrow?: string,
      textBelowArrow?: string,
      infoOnly?: boolean
    ) => SVGSVGElement;
  };
};

let smilesDrawerPromise: Promise<SmilesDrawerModule> | null = null;
const parseCache = new Map<string, Exclude<SmilesParseOutcome, { status: 'empty' }>>();
const svgRenderCache = new Map<string, RenderedSmilesSvg>();

export function normalizeSmiles(value?: string | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function hasNonEmptySmiles(value?: string | null): boolean {
  return normalizeSmiles(value).length > 0;
}

export function isReactionSmiles(rawSmiles?: string | null): boolean {
  return normalizeSmiles(rawSmiles).includes('>');
}

export function getSmilesErrorHint(
  rawSmiles?: string | null,
  _errorMessage?: string
): string | null {
  const smiles = normalizeSmiles(rawSmiles);
  if (BARE_CARBON_WILDCARD_PATTERN.test(smiles)) {
    return BARE_CARBON_WILDCARD_SUGGESTION;
  }
  return null;
}

export function getSmilesAriaLabel(smiles: string, compoundName?: string): string {
  const cleanName = typeof compoundName === 'string' ? compoundName.trim() : '';
  const cleanSmiles = normalizeSmiles(smiles);
  if (!cleanName && isReactionSmiles(cleanSmiles)) {
    return `Chemical reaction: ${cleanSmiles}`;
  }
  return `Chemical structure: ${cleanName || cleanSmiles}`;
}

export function resolveSmilesThemeKey(
  isDarkMode: boolean,
  surface: SmilesSurface = 'default'
): SmilesThemeKey {
  if (surface === 'primary-container') {
    return isDarkMode ? 'dark-container' : 'light-container';
  }
  return isDarkMode ? 'dark-default' : 'light-default';
}

export function getSmilesThemes(): Record<SmilesThemeKey, Record<string, string>> {
  return {
    'light-default': {
      FOREGROUND: '#191c20',
      BACKGROUND: 'transparent',
      C: '#191c20',
      O: '#c62828',
      N: '#1565c0',
      F: '#2e7d32',
      CL: '#00796b',
      BR: '#bf360c',
      I: '#6a1b9a',
      P: '#e65100',
      S: '#b28704',
      B: '#d84315',
      SI: '#d84315',
      H: '#43474e',
    },
    'dark-default': {
      FOREGROUND: '#e1e2e8',
      BACKGROUND: 'transparent',
      C: '#e1e2e8',
      O: '#ff6b6b',
      N: '#64b5f6',
      F: '#66bb6a',
      CL: '#4db6ac',
      BR: '#ff8a65',
      I: '#ba68c8',
      P: '#ffa726',
      S: '#ffd54f',
      B: '#ff8a65',
      SI: '#ff8a65',
      H: '#c3c7cf',
    },
    'light-container': {
      FOREGROUND: '#001d36',
      BACKGROUND: 'transparent',
      C: '#001d36',
      O: '#b71c1c',
      N: '#0d47a1',
      F: '#1b5e20',
      CL: '#00695c',
      BR: '#bf360c',
      I: '#6a1b9a',
      P: '#e65100',
      S: '#8d6e00',
      B: '#d84315',
      SI: '#d84315',
      H: '#275d8a',
    },
    'dark-container': {
      FOREGROUND: '#d1e4ff',
      BACKGROUND: 'transparent',
      C: '#d1e4ff',
      O: '#ff8a80',
      N: '#90caf9',
      F: '#81c784',
      CL: '#80cbc4',
      BR: '#ffab91',
      I: '#ce93d8',
      P: '#ffb74d',
      S: '#ffe082',
      B: '#ffab91',
      SI: '#ffab91',
      H: '#9ccbfb',
    },
  };
}

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V): void {
  if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(key)) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

function formatSmilesError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'string' && err.trim()) {
    return err.trim();
  }
  return fallback;
}

export async function loadSmilesDrawer(): Promise<SmilesDrawerModule> {
  if (!smilesDrawerPromise) {
    smilesDrawerPromise = import('smiles-drawer').then((mod) => {
      const candidate = mod as unknown as {
        default?: SmilesDrawerModule & { default?: SmilesDrawerModule };
      };
      if (candidate.default && typeof candidate.default.parse === 'function') {
        return candidate.default;
      }
      if (candidate.default?.default && typeof candidate.default.default.parse === 'function') {
        return candidate.default.default;
      }
      return mod as unknown as SmilesDrawerModule;
    });
  }
  return smilesDrawerPromise;
}

export async function parseSmilesCached(rawSmiles?: string | null): Promise<SmilesParseOutcome> {
  const smiles = normalizeSmiles(rawSmiles);
  if (!smiles) {
    return { status: 'empty' };
  }

  const cached = parseCache.get(smiles);
  if (cached) {
    return cached;
  }

  const kind: SmilesKind = isReactionSmiles(smiles) ? 'reaction' : 'molecule';
  const fallbackLabel = kind === 'reaction' ? 'Invalid reaction SMILES' : 'Invalid SMILES';

  try {
    const SmilesDrawer = await loadSmilesDrawer();
    let outcome: Exclude<SmilesParseOutcome, { status: 'empty' }> = {
      status: 'invalid',
      kind,
      error: fallbackLabel,
      suggestion: getSmilesErrorHint(smiles) ?? undefined,
    };

    try {
      if (kind === 'reaction') {
        if (typeof SmilesDrawer.parseReaction !== 'function') {
          throw new Error('Reaction SMILES parser is unavailable');
        }
        SmilesDrawer.parseReaction(
          smiles,
          (tree) => {
            outcome = { status: 'valid', kind: 'reaction', tree };
          },
          (err) => {
            const error = formatSmilesError(err, fallbackLabel);
            outcome = {
              status: 'invalid',
              kind: 'reaction',
              error,
              suggestion: getSmilesErrorHint(smiles, error) ?? undefined,
            };
          }
        );
      } else {
        SmilesDrawer.parse(
          smiles,
          (tree) => {
            outcome = { status: 'valid', kind: 'molecule', tree };
          },
          (err) => {
            const error = formatSmilesError(err, fallbackLabel);
            outcome = {
              status: 'invalid',
              kind: 'molecule',
              error,
              suggestion: getSmilesErrorHint(smiles, error) ?? undefined,
            };
          }
        );
      }
    } catch (err) {
      const error = formatSmilesError(err, fallbackLabel);
      outcome = {
        status: 'invalid',
        kind,
        error,
        suggestion: getSmilesErrorHint(smiles, error) ?? undefined,
      };
    }

    setBoundedCache(parseCache, smiles, outcome);
    return outcome;
  } catch (err) {
    const error = formatSmilesError(err, 'Could not load structure renderer');
    return {
      status: 'invalid',
      kind,
      error,
      suggestion: getSmilesErrorHint(smiles, error) ?? undefined,
    };
  }
}

export async function isValidSmilesString(rawSmiles?: string | null): Promise<boolean> {
  const outcome = await parseSmilesCached(rawSmiles);
  return outcome.status !== 'invalid';
}

function isValidSvgViewBox(viewBox: string): boolean {
  if (!viewBox || viewBox.includes('Infinity') || viewBox.includes('NaN')) {
    return false;
  }
  const parts = viewBox
    .trim()
    .split(/[\s,]+/)
    .map((p) => Number.parseFloat(p));
  return parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2] > 0 && parts[3] > 0;
}

export async function renderSmilesSvgCached(
  rawSmiles: string,
  themeKey: SmilesThemeKey
): Promise<RenderSmilesResult> {
  const smiles = normalizeSmiles(rawSmiles);
  if (!smiles) {
    return { status: 'empty' };
  }

  const kind: SmilesKind = isReactionSmiles(smiles) ? 'reaction' : 'molecule';
  const renderKey = `${smiles}::${themeKey}`;
  const cachedRender = svgRenderCache.get(renderKey);
  if (cachedRender) {
    return { status: 'ready', kind: cachedRender.kind ?? kind, rendered: cachedRender };
  }

  const parsed = await parseSmilesCached(smiles);
  if (parsed.status === 'empty') {
    return { status: 'empty' };
  }
  if (parsed.status === 'invalid') {
    return {
      status: 'error',
      kind: parsed.kind,
      error: parsed.error,
      suggestion: parsed.suggestion,
    };
  }

  if (typeof document === 'undefined') {
    return {
      status: 'error',
      kind: parsed.kind,
      error: 'SVG renderer requires a browser environment',
      suggestion: getSmilesErrorHint(smiles) ?? undefined,
    };
  }

  try {
    const SmilesDrawer = await loadSmilesDrawer();
    const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const themes = getSmilesThemes();

    let uid = '';
    if (parsed.kind === 'reaction') {
      if (typeof SmilesDrawer.ReactionDrawer !== 'function') {
        throw new Error('Reaction SMILES drawer is unavailable');
      }
      const reactionDrawer = new SmilesDrawer.ReactionDrawer(
        {
          spacing: 12,
          arrow: {
            length: 72,
            headSize: 7,
            thickness: 1.25,
            margin: 4,
          },
          plus: {
            size: 10,
            thickness: 1.25,
          },
        },
        {
          width: 300,
          height: 220,
          bondThickness: 1.15,
          padding: 12,
          themes,
        }
      );

      reactionDrawer.draw(parsed.tree, tempSvg, themeKey, null, '{reagents}', '', false);
    } else {
      const drawer = new SmilesDrawer.SvgDrawer({
        width: 360,
        height: 240,
        bondThickness: 1.15,
        padding: 12,
        themes,
      });

      drawer.draw(parsed.tree, tempSvg, themeKey);
      uid = drawer.svgWrapper?.uid ?? '';
    }

    const viewBox = tempSvg.getAttribute('viewBox') ?? '';
    if (!isValidSvgViewBox(viewBox)) {
      const error =
        parsed.kind === 'reaction' ? 'Invalid reaction SMILES' : 'Invalid SMILES';
      return {
        status: 'error',
        kind: parsed.kind,
        error,
        suggestion: getSmilesErrorHint(smiles, error) ?? undefined,
      };
    }

    const rendered: RenderedSmilesSvg = {
      viewBox,
      markup: tempSvg.innerHTML,
      uid,
      kind: parsed.kind,
    };
    setBoundedCache(svgRenderCache, renderKey, rendered);
    return { status: 'ready', kind: parsed.kind, rendered };
  } catch (err) {
    const error = formatSmilesError(
      err,
      parsed.kind === 'reaction' ? 'Invalid reaction SMILES' : 'Invalid SMILES'
    );
    return {
      status: 'error',
      kind: parsed.kind,
      error,
      suggestion: getSmilesErrorHint(smiles, error) ?? undefined,
    };
  }
}

function namespaceAllSvgIds(markup: string, prefix: string): string {
  const ids = new Set<string>();
  markup.replace(/\bid="([^"]+)"/g, (_match, id: string) => {
    ids.add(id);
    return _match;
  });
  if (ids.size === 0) return markup;

  // Replace longest IDs first to avoid partial prefix collisions.
  const sortedIds = Array.from(ids).sort((a, b) => b.length - a.length);
  let result = markup;
  for (const id of sortedIds) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const namespaced = `${prefix}-${id}`;
    result = result
      .replace(new RegExp(`\\bid="${escaped}"`, 'g'), `id="${namespaced}"`)
      .replace(new RegExp(`url\\(#${escaped}\\)`, 'g'), `url(#${namespaced})`)
      .replace(new RegExp(`href="#${escaped}"`, 'g'), `href="#${namespaced}"`);
  }
  return result;
}

export function applyRenderedSvgToElement(
  svgElement: SVGSVGElement,
  rendered: RenderedSmilesSvg,
  instanceId: string
): void {
  svgElement.setAttribute('viewBox', rendered.viewBox);
  svgElement.removeAttribute('width');
  svgElement.removeAttribute('height');
  svgElement.style.width = '';
  svgElement.style.height = '';
  svgElement.style.background = 'transparent';

  const safePrefix = instanceId.replace(/[^a-zA-Z0-9_-]/g, '');
  let markup = rendered.markup;
  if (rendered.uid) {
    markup = markup.split(`${rendered.uid}-`).join(`${safePrefix}-`);
  } else if (rendered.kind === 'reaction') {
    markup = namespaceAllSvgIds(markup, safePrefix);
  }
  svgElement.innerHTML = markup;
}

export async function sanitizeDraftSmilesWithValidator<
  T extends { questionSmiles?: string; answerSmiles?: string },
>(
  draft: T,
  validator: (smiles: string) => Promise<boolean> = isValidSmilesString
): Promise<{
  cleaned: T & { questionSmiles: string; answerSmiles: string };
  strippedFields: Array<'questionSmiles' | 'answerSmiles'>;
}> {
  const rawQuestionSmiles = normalizeSmiles(draft.questionSmiles);
  const rawAnswerSmiles = normalizeSmiles(draft.answerSmiles);
  const strippedFields: Array<'questionSmiles' | 'answerSmiles'> = [];

  let questionSmiles = rawQuestionSmiles;
  if (questionSmiles) {
    const valid = await validator(questionSmiles);
    if (!valid) {
      questionSmiles = '';
      strippedFields.push('questionSmiles');
    }
  }

  let answerSmiles = rawAnswerSmiles;
  if (answerSmiles) {
    const valid = await validator(answerSmiles);
    if (!valid) {
      answerSmiles = '';
      strippedFields.push('answerSmiles');
    }
  }

  return {
    cleaned: {
      ...draft,
      questionSmiles,
      answerSmiles,
    },
    strippedFields,
  };
}

export function clearSmilesCaches(): void {
  parseCache.clear();
  svgRenderCache.clear();
}
