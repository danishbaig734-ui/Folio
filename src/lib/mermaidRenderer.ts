const mermaidSvgCache = new Map<string, string>();

let mermaidLoader: Promise<typeof import('mermaid').default> | null = null;
let renderCounter = 0;

export function loadMermaid(): Promise<typeof import('mermaid').default> {
  if (!mermaidLoader) {
    mermaidLoader = import('mermaid').then((m) => m.default);
  }
  return mermaidLoader;
}

export const MERMAID_BODY_FONT = '"DM Sans", ui-sans-serif, system-ui, sans-serif';

export function getMermaidThemeVariables(isDark: boolean) {
  if (isDark) {
    return {
      darkMode: true,
      background: 'transparent',
      fontFamily: MERMAID_BODY_FONT,
      fontSize: '13px',
      primaryColor: '#394857', // --md-secondary-container
      primaryTextColor: '#e1e2e8', // --md-on-surface
      primaryBorderColor: '#43474e', // --md-outline-variant
      secondaryColor: '#272b30', // --md-surface-container-high
      secondaryTextColor: '#e1e2e8',
      secondaryBorderColor: '#43474e',
      tertiaryColor: '#1d2126', // --md-surface-container
      tertiaryTextColor: '#e1e2e8',
      tertiaryBorderColor: '#43474e',
      mainBkg: '#394857',
      nodeBkg: '#394857',
      nodeBorder: '#43474e',
      clusterBkg: '#1d2126',
      clusterBorder: '#43474e',
      lineColor: '#c3c7cf', // --md-on-surface-variant
      defaultLinkColor: '#c3c7cf',
      edgeLabelBackground: '#181c20', // --md-surface-container-low (card surface)
      titleColor: '#e1e2e8',
      textColor: '#e1e2e8',
      nodeTextColor: '#e1e2e8',
      labelTextColor: '#e1e2e8',
      noteBkgColor: '#00497d', // --md-primary-container
      noteTextColor: '#d1e4ff', // --md-on-primary-container
      noteBorderColor: '#2a6899',
    };
  }

  return {
    darkMode: false,
    background: 'transparent',
    fontFamily: MERMAID_BODY_FONT,
    fontSize: '13px',
    primaryColor: '#d8e3f2', // --md-secondary-container
    primaryTextColor: '#191c20', // --md-on-surface
    primaryBorderColor: '#c3c7cf', // --md-outline-variant
    secondaryColor: '#e4ebf3', // --md-surface-container-high
    secondaryTextColor: '#191c20',
    secondaryBorderColor: '#c3c7cf',
    tertiaryColor: '#ebf0f6', // --md-surface-container
    tertiaryTextColor: '#191c20',
    tertiaryBorderColor: '#c3c7cf',
    mainBkg: '#d8e3f2',
    nodeBkg: '#d8e3f2',
    nodeBorder: '#c3c7cf',
    clusterBkg: '#ebf0f6',
    clusterBorder: '#c3c7cf',
    lineColor: '#43474e', // --md-on-surface-variant
    defaultLinkColor: '#43474e',
    edgeLabelBackground: '#f1f4f9', // --md-surface-container-low (card surface)
    titleColor: '#191c20',
    textColor: '#191c20',
    nodeTextColor: '#191c20',
    labelTextColor: '#191c20',
    noteBkgColor: '#d1e4ff', // --md-primary-container
    noteTextColor: '#001d36', // --md-on-primary-container
    noteBorderColor: '#9cb8dc',
  };
}

export function getMermaidThemeCss(isDark: boolean): string {
  const lineColor = isDark ? '#c3c7cf' : '#43474e';
  return `
    .node rect,
    .node polygon,
    .node path {
      rx: 10px;
      ry: 10px;
      stroke-width: 1.3px;
      filter: none;
    }
    .cluster rect {
      rx: 12px;
      ry: 12px;
      stroke-width: 1.2px;
      filter: none;
    }
    .flowchart-link,
    .edgePath .path {
      stroke: ${lineColor};
      stroke-width: 1.4px;
      filter: none;
    }
    .marker {
      stroke-width: 1.2px;
    }
    .edgeLabel rect {
      rx: 6px;
      ry: 6px;
    }
    .node .label,
    .nodeLabel,
    .edgeLabel {
      line-height: 1.3;
      text-align: center;
    }
    .nodeLabel p,
    .edgeLabel p {
      margin: 0;
      text-align: center;
    }
  `.trim();
}

export function getMermaidConfig(isDark: boolean) {
  return {
    startOnLoad: false,
    securityLevel: 'strict' as const,
    theme: 'base' as const,
    darkMode: isDark,
    fontFamily: MERMAID_BODY_FONT,
    themeVariables: getMermaidThemeVariables(isDark),
    themeCSS: getMermaidThemeCss(isDark),
    flowchart: {
      useMaxWidth: false,
      htmlLabels: true,
      curve: 'basis' as const,
      nodeSpacing: 20,
      rankSpacing: 32,
      padding: 9,
      wrappingWidth: 160,
    },
  };
}

function cleanupTempMermaidNodes(uniqueId: string): void {
  if (typeof document === 'undefined') return;
  for (const id of [uniqueId, `d${uniqueId}`]) {
    const node = document.getElementById(id);
    if (node && node.parentNode) {
      node.parentNode.removeChild(node);
    }
  }
}

export function extractMermaidViewBoxDimensions(svgMarkup: string): {
  width: number;
  height: number;
} | null {
  const vbMatch = /viewBox\s*=\s*["']\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(
    svgMarkup
  );
  if (!vbMatch) return null;
  const width = Number.parseFloat(vbMatch[3]);
  const height = Number.parseFloat(vbMatch[4]);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

export async function validateMermaidSyntax(source: string): Promise<boolean> {
  const trimmed = source.trim();
  if (!trimmed) return false;
  if (typeof window === 'undefined') return true;

  try {
    const mermaid = await loadMermaid();
    const result = await mermaid.parse(trimmed, { suppressErrors: true });
    return result !== false;
  } catch {
    return false;
  }
}

export async function renderMermaidSvg(
  source: string,
  isDark: boolean
): Promise<{ status: 'ready' | 'error'; svg?: string; error?: string }> {
  const trimmed = source.trim();
  if (!trimmed) {
    return { status: 'error', error: 'Empty diagram' };
  }

  const themeKey = isDark ? 'dark' : 'light';
  const cacheKey = `v3:${themeKey}:${trimmed}`;

  if (mermaidSvgCache.has(cacheKey)) {
    return { status: 'ready', svg: mermaidSvgCache.get(cacheKey)! };
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { status: 'error', error: 'Server rendering not supported for Mermaid' };
  }

  renderCounter += 1;
  const uniqueId = `mermaid-${Date.now().toString(36)}-${renderCounter}-${Math.random().toString(36).slice(2, 6)}`;

  try {
    const mermaid = await loadMermaid();
    mermaid.initialize(getMermaidConfig(isDark));

    const { svg } = await mermaid.render(uniqueId, trimmed);
    cleanupTempMermaidNodes(uniqueId);
    mermaidSvgCache.set(cacheKey, svg);
    return { status: 'ready', svg };
  } catch (err) {
    cleanupTempMermaidNodes(uniqueId);
    const errorMsg = err instanceof Error ? err.message : String(err);
    return { status: 'error', error: errorMsg };
  }
}
