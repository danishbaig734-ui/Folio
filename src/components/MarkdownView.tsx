import {
  createContext,
  memo,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import 'katex/dist/katex.min.css';
import 'katex/contrib/mhchem';
import Markdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import {
  extractMermaidViewBoxDimensions,
  renderMermaidSvg,
} from '../lib/mermaidRenderer';
import { remarkFillinInline } from '../lib/remarkFillin';
import { remarkMultiBlock } from '../lib/remarkMulti';
import { protectInlineSmiles, remarkSmilesInline } from '../lib/remarkSmiles';
import {
  applyRenderedSvgToElement,
  getSmilesAriaLabel,
  getSmilesErrorHint,
  isReactionSmiles,
  renderSmilesSvgCached,
  resolveSmilesThemeKey,
  type RenderedSmilesSvg,
  type SmilesKind,
  type SmilesSurface,
} from '../lib/smiles';
import { DiagramExpandModal } from './DiagramExpandModal';
import { Icon } from './Icon';

interface MarkdownViewProps {
  content: string;
  theme?: 'light' | 'dark';
  surface?: SmilesSurface;
  interactiveEmbeds?: boolean;
  inline?: boolean;
  compact?: boolean;
  className?: string;
  renderFillinSlot?: (blankIndex: number) => ReactNode;
  renderMultiBlock?: (multiIndex: number) => ReactNode;
}

const FillinSlotRenderContext = createContext<((blankIndex: number) => ReactNode) | null>(null);
const MultiBlockRenderContext = createContext<((multiIndex: number) => ReactNode) | null>(null);

function FillinSlotOutlet({ blankIndex }: { blankIndex: number }) {
  const renderSlot = useContext(FillinSlotRenderContext);
  if (renderSlot) {
    return <>{renderSlot(blankIndex)}</>;
  }
  return (
    <span
      data-fillin-preview-slot={blankIndex}
      className="mx-0.5 inline-flex min-h-[28px] min-w-[44px] items-center justify-center gap-1 rounded-lg border border-dashed border-[var(--md-primary)]/60 bg-[var(--md-primary-container)]/45 px-2 py-0.5 align-middle text-[13px] font-bold tabular-nums text-[var(--md-primary)]"
    >
      <span>{blankIndex + 1}</span>
      <span className="opacity-65">___</span>
    </span>
  );
}

function MultiBlockOutlet({ multiIndex }: { multiIndex: number }) {
  const renderBlock = useContext(MultiBlockRenderContext);
  if (renderBlock) {
    return <>{renderBlock(multiIndex)}</>;
  }
  return (
    <div
      data-multi-preview-block={multiIndex}
      className="my-2 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--md-primary)]/50 bg-[var(--md-primary-container)]/35 px-2.5 py-1 text-[12px] font-semibold text-[var(--md-primary)]"
    >
      <span>Multiple choice</span>
    </div>
  );
}

function computeSvgPixelSize(
  viewBox: string,
  targetMaxWidth: number,
  targetMaxHeight: number,
  minDimension = 48
): { width: number; height: number } {
  const parts = viewBox
    .trim()
    .split(/[\s,]+/)
    .map((p) => Number.parseFloat(p));
  if (
    parts.length === 4 &&
    parts.every((n) => Number.isFinite(n)) &&
    parts[2] > 0 &&
    parts[3] > 0
  ) {
    const ratio = parts[2] / parts[3];
    let width = targetMaxWidth;
    let height = width / ratio;
    if (height > targetMaxHeight) {
      height = targetMaxHeight;
      width = height * ratio;
    }
    return {
      width: Math.max(minDimension, Math.round(width)),
      height: Math.max(minDimension, Math.round(height)),
    };
  }
  return { width: Math.round(targetMaxWidth), height: Math.round(targetMaxHeight) };
}

function InlineSmiles({
  smiles,
  isDark,
  surface = 'default',
  compact = false,
}: {
  smiles: string;
  isDark: boolean;
  surface?: SmilesSurface;
  compact?: boolean;
}) {
  const instanceId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const cleanSmiles = smiles.trim();
  const isReaction = isReactionSmiles(cleanSmiles);
  const themeKey = resolveSmilesThemeKey(isDark, surface);
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'ready'; kind: SmilesKind; rendered: RenderedSmilesSvg }
    | { status: 'error'; kind: SmilesKind; error: string; suggestion?: string }
  >({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    if (!cleanSmiles) {
      setState({
        status: 'error',
        kind: 'molecule',
        error: 'Invalid SMILES',
      });
      return;
    }
    setState({ status: 'loading' });
    void renderSmilesSvgCached(cleanSmiles, themeKey).then((res) => {
      if (cancelled) return;
      if (res.status === 'ready') {
        setState({ status: 'ready', kind: res.kind, rendered: res.rendered });
      } else if (res.status === 'error') {
        setState({
          status: 'error',
          kind: res.kind,
          error: res.error,
          suggestion: res.suggestion,
        });
      } else {
        setState({
          status: 'error',
          kind: isReaction ? 'reaction' : 'molecule',
          error: isReaction ? 'Invalid reaction SMILES' : 'Invalid SMILES',
          suggestion: getSmilesErrorHint(cleanSmiles) ?? undefined,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cleanSmiles, isReaction, themeKey]);

  useEffect(() => {
    if (state.status !== 'ready' || !svgRef.current) return;
    applyRenderedSvgToElement(svgRef.current, state.rendered, instanceId);
    const maxW = state.kind === 'reaction' ? (compact ? 180 : 320) : compact ? 84 : 148;
    const maxH = state.kind === 'reaction' ? (compact ? 52 : 112) : compact ? 44 : 92;
    const minDim = compact ? 28 : 48;
    const { width, height } = computeSvgPixelSize(state.rendered.viewBox, maxW, maxH, minDim);
    svgRef.current.setAttribute('width', String(width));
    svgRef.current.setAttribute('height', String(height));
    svgRef.current.style.width = `${width}px`;
    svgRef.current.style.height = `${height}px`;
    svgRef.current.style.maxWidth = 'none';
    svgRef.current.style.display = 'block';
  }, [state, instanceId, compact]);

  if (state.status === 'error' || !cleanSmiles) {
    const label =
      state.status === 'error' && state.kind === 'reaction'
        ? 'Invalid reaction SMILES'
        : 'Invalid SMILES';
    const suggestion = state.status === 'error' ? state.suggestion : undefined;
    return (
      <span
        role="status"
        className={`inline-flex max-w-full flex-wrap items-center rounded-md border border-[var(--md-error)]/40 bg-[var(--md-error-container)] align-middle font-mono leading-snug text-[var(--md-on-error-container)] ${
          compact ? 'gap-1 px-1.5 py-0.5 text-[11px]' : 'gap-1.5 px-2 py-0.5 text-[12px]'
        }`}
      >
        <span className="break-all">{`@smiles{${smiles}}`}</span>
        <span className="font-sans text-[11px] font-semibold">{label}</span>
        {suggestion && (
          <span className="font-sans text-[11px] opacity-90">{suggestion}</span>
        )}
      </span>
    );
  }

  if (state.status === 'loading') {
    const loadingSize = compact
      ? `${isReaction ? 'min-w-[110px]' : 'min-w-[48px]'} h-[36px] rounded-lg`
      : `${isReaction ? 'min-w-[200px]' : 'min-w-[120px]'} h-[96px] rounded-xl`;
    return (
      <span
        aria-hidden="true"
        className={`inline-flex ${loadingSize} animate-pulse items-center justify-center bg-[var(--md-surface-container-high)] align-middle`}
      />
    );
  }

  if (state.kind === 'reaction') {
    return (
      <span
        data-smiles-rendered={cleanSmiles}
        data-smiles-kind="reaction"
        className={
          compact
            ? 'inline-flex max-w-full items-center justify-center align-middle transition-opacity duration-150'
            : 'diagram-scroll inline-block max-w-full align-middle transition-opacity duration-150'
        }
      >
        <span
          className={
            compact
              ? 'inline-flex items-center justify-center align-middle'
              : 'inline-block min-w-full py-1 text-center align-middle'
          }
        >
          <svg
            ref={svgRef}
            role="img"
            aria-label={getSmilesAriaLabel(cleanSmiles)}
            preserveAspectRatio="xMidYMid meet"
            width={compact ? 140 : 240}
            height={compact ? 44 : 92}
            className="mx-auto block bg-transparent"
          />
        </span>
      </span>
    );
  }

  return (
    <span
      data-smiles-rendered={cleanSmiles}
      data-smiles-kind={state.kind}
      className={
        compact
          ? 'inline-flex min-w-[36px] min-h-[32px] items-center justify-center align-middle transition-opacity duration-150'
          : 'inline-flex min-w-[120px] h-[96px] items-center justify-center align-middle transition-opacity duration-150'
      }
    >
      <svg
        ref={svgRef}
        role="img"
        aria-label={getSmilesAriaLabel(cleanSmiles)}
        preserveAspectRatio="xMidYMid meet"
        width={compact ? 64 : 120}
        height={compact ? 38 : 92}
        className="block shrink-0 bg-transparent"
      />
    </span>
  );
}

function DiagramFrame({
  title,
  isDark,
  surface = 'default',
  interactive = true,
  scrollRef,
  hasOverflow,
  onExpand,
  dataAttrs,
  children,
}: {
  title: string;
  isDark: boolean;
  surface?: SmilesSurface;
  interactive?: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
  hasOverflow: boolean;
  onExpand: () => void;
  dataAttrs?: Record<string, string>;
  children: ReactNode;
}) {
  const pointerDownXRef = useRef<number | null>(null);
  const fadeColor =
    surface === 'primary-container'
      ? 'var(--md-primary-container)'
      : 'var(--md-surface-container-low)';

  const handleContainerClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    event.stopPropagation();
    if (pointerDownXRef.current !== null) {
      const moved = Math.abs(event.clientX - pointerDownXRef.current);
      pointerDownXRef.current = null;
      if (moved > 8) return;
    }
    onExpand();
  };

  return (
    <div
      {...dataAttrs}
      data-diagram-frame="true"
      className="my-3 w-full max-w-full"
      style={{ '--diagram-fade-color': fadeColor } as CSSProperties}
      onClick={interactive ? (event) => event.stopPropagation() : undefined}
      onKeyDown={
        interactive
          ? (event) => {
              if (event.key === ' ' || event.key === 'Enter') {
                event.stopPropagation();
              }
            }
          : undefined
      }
    >
      <div
        className={`relative rounded-2xl border border-[var(--md-outline-variant)]/45 ${
          surface === 'primary-container'
            ? 'bg-[var(--md-primary-container)]'
            : 'bg-[var(--md-surface-container-low)]'
        }`}
      >
        {interactive && (
          <button
            type="button"
            aria-label={`Expand ${title.toLowerCase()}`}
            title="Expand diagram"
            onClick={(event) => {
              event.stopPropagation();
              onExpand();
            }}
            className={`absolute top-2 right-2 z-10 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--md-outline-variant)]/60 shadow-sm backdrop-blur-sm transition-transform active:scale-95 ${
              isDark
                ? 'bg-[#181c20]/85 text-[#e1e2e8] hover:bg-[#272b30]'
                : 'bg-[#fdfeff]/88 text-[#191c20] hover:bg-[#ebf0f6]'
            }`}
          >
            <Icon name="open_in_full" size={16} />
          </button>
        )}

        <div
          ref={scrollRef}
          className={`diagram-scroll rounded-2xl py-2 pr-1 ${interactive ? 'cursor-zoom-in' : ''}`}
          onPointerDown={
            interactive
              ? (event) => {
                  pointerDownXRef.current = event.clientX;
                }
              : undefined
          }
          onClick={handleContainerClick}
        >
          <div className="diagram-inner">{children}</div>
        </div>

        {hasOverflow && (
          <div
            aria-hidden="true"
            className="diagram-fade-right pointer-events-none absolute inset-y-0 right-0 w-10 rounded-r-2xl"
          />
        )}
      </div>

      {hasOverflow && interactive && (
        <p className="mt-1.5 text-center text-[11px] font-medium tracking-wide text-[var(--md-on-surface-variant)]/85">
          Swipe to pan · Tap to expand
        </p>
      )}
    </div>
  );
}

function useHorizontalOverflow(
  scrollRef: RefObject<HTMLDivElement | null>,
  readyKey: string | null
): boolean {
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !readyKey) {
      setHasOverflow(false);
      return;
    }

    const measure = () => {
      setHasOverflow(el.scrollWidth > el.clientWidth + 2);
    };

    const rafId = window.requestAnimationFrame(measure);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
      if (el.firstElementChild) {
        observer.observe(el.firstElementChild);
      }
    }

    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [scrollRef, readyKey]);

  return hasOverflow;
}

function BlockSmiles({
  code,
  isDark,
  surface = 'default',
  interactive = true,
}: {
  code: string;
  isDark: boolean;
  surface?: SmilesSurface;
  interactive?: boolean;
}) {
  const instanceId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const cleanCode = code.trim();
  const isReaction = isReactionSmiles(cleanCode);
  const themeKey = resolveSmilesThemeKey(isDark, surface);
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'ready'; kind: SmilesKind; rendered: RenderedSmilesSvg }
    | { status: 'error'; kind: SmilesKind; error: string; suggestion?: string }
  >({ status: 'loading' });
  const [modalSvgMarkup, setModalSvgMarkup] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!cleanCode) {
      setState({
        status: 'error',
        kind: 'molecule',
        error: 'Invalid SMILES',
      });
      return;
    }
    setState({ status: 'loading' });
    void renderSmilesSvgCached(cleanCode, themeKey).then((res) => {
      if (cancelled) return;
      if (res.status === 'ready') {
        setState({ status: 'ready', kind: res.kind, rendered: res.rendered });
      } else if (res.status === 'error') {
        setState({
          status: 'error',
          kind: res.kind,
          error: res.error,
          suggestion: res.suggestion,
        });
      } else {
        setState({
          status: 'error',
          kind: isReaction ? 'reaction' : 'molecule',
          error: isReaction ? 'Invalid reaction SMILES' : 'Invalid SMILES',
          suggestion: getSmilesErrorHint(cleanCode) ?? undefined,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cleanCode, isReaction, themeKey]);

  useEffect(() => {
    if (state.status !== 'ready' || !svgRef.current) return;
    applyRenderedSvgToElement(svgRef.current, state.rendered, instanceId);
    let width: number;
    let height: number;
    if (state.kind === 'reaction') {
      const parts = state.rendered.viewBox
        .trim()
        .split(/[\s,]+/)
        .map((p) => Number.parseFloat(p));
      if (
        parts.length === 4 &&
        parts.every((n) => Number.isFinite(n)) &&
        parts[2] > 0 &&
        parts[3] > 0
      ) {
        const naturalScale = parts[2] < 300 ? 1.2 : 1;
        const targetW = Math.min(Math.round(parts[2] * naturalScale), 640);
        ({ width, height } = computeSvgPixelSize(state.rendered.viewBox, targetW, 220));
      } else {
        ({ width, height } = computeSvgPixelSize(state.rendered.viewBox, 480, 200));
      }
    } else {
      ({ width, height } = computeSvgPixelSize(state.rendered.viewBox, 320, 212));
    }
    svgRef.current.setAttribute('width', String(width));
    svgRef.current.setAttribute('height', String(height));
    svgRef.current.style.width = `${width}px`;
    svgRef.current.style.height = `${height}px`;
    svgRef.current.style.maxWidth = 'none';
    svgRef.current.style.display = 'block';
    svgRef.current.style.margin = '0 auto';
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = 0;
    }
  }, [state, instanceId]);

  const hasOverflow = useHorizontalOverflow(
    scrollRef,
    state.status === 'ready' ? `${cleanCode}:${themeKey}` : null
  );

  const handleExpand = () => {
    if (!svgRef.current) return;
    setModalSvgMarkup(svgRef.current.outerHTML);
  };

  const title =
    (state.status === 'ready' ? state.kind : isReaction ? 'reaction' : 'molecule') === 'reaction'
      ? 'Chemical reaction'
      : 'Chemical structure';

  if (state.status === 'error' || !cleanCode) {
    const label =
      state.status === 'error' && state.kind === 'reaction'
        ? 'Invalid reaction SMILES'
        : 'Invalid SMILES';
    const suggestion = state.status === 'error' ? state.suggestion : undefined;
    return (
      <div
        role="status"
        className="my-2.5 flex flex-col items-start gap-1 rounded-xl border border-[var(--md-error)]/40 bg-[var(--md-error-container)] px-3 py-2 text-left text-[var(--md-on-error-container)]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-semibold">{label}</span>
          <code className="break-all font-mono text-[12px]">{code}</code>
        </div>
        {suggestion && (
          <p className="text-[12px] leading-snug opacity-90">{suggestion}</p>
        )}
      </div>
    );
  }

  if (state.status === 'loading') {
    return (
      <div
        aria-hidden="true"
        className="my-3 flex h-[220px] w-full animate-pulse items-center justify-center rounded-2xl bg-[var(--md-surface-container)]"
      />
    );
  }

  return (
    <>
      <DiagramFrame
        title={title}
        isDark={isDark}
        surface={surface}
        interactive={interactive}
        scrollRef={scrollRef}
        hasOverflow={hasOverflow}
        onExpand={handleExpand}
        dataAttrs={{
          'data-smiles-block': cleanCode,
          'data-smiles-kind': state.kind,
        }}
      >
        <div className="flex min-h-[160px] items-center justify-center py-1">
          <svg
            ref={svgRef}
            role="img"
            aria-label={getSmilesAriaLabel(cleanCode)}
            preserveAspectRatio="xMidYMid meet"
            width={state.kind === 'reaction' ? 420 : 300}
            height={state.kind === 'reaction' ? 180 : 212}
            className="mx-auto block bg-transparent"
          />
        </div>
      </DiagramFrame>

      <DiagramExpandModal
        isOpen={Boolean(modalSvgMarkup)}
        title={title}
        svgMarkup={modalSvgMarkup ?? ''}
        isDark={isDark}
        onClose={() => setModalSvgMarkup(null)}
      />
    </>
  );
}

function MermaidDiagram({
  code,
  isDark,
  surface = 'default',
  interactive = true,
}: {
  code: string;
  isDark: boolean;
  surface?: SmilesSurface;
  interactive?: boolean;
}) {
  const [svgHtml, setSvgHtml] = useState<string | null>(null);
  const [hasError, setHasError] = useState(false);
  const [modalSvgMarkup, setModalSvgMarkup] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSvgHtml(null);
    setHasError(false);
    void renderMermaidSvg(code, isDark).then((res) => {
      if (cancelled) return;
      if (res.status === 'ready' && res.svg) {
        setSvgHtml(res.svg);
        setHasError(false);
      } else {
        setHasError(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [code, isDark]);

  // Write SVG cleanly at natural viewBox size and always start scrolled to left edge (0).
  useEffect(() => {
    const container = contentRef.current;
    const scroller = scrollRef.current;
    if (!container) return;
    container.innerHTML = '';
    if (!svgHtml) return;

    container.innerHTML = svgHtml;
    const svgEl = container.querySelector('svg');
    if (svgEl) {
      const dims = extractMermaidViewBoxDimensions(svgHtml);
      svgEl.style.display = 'block';
      svgEl.style.margin = '0 auto';
      svgEl.style.maxWidth = 'none';
      svgEl.style.height = 'auto';

      if (dims) {
        const targetWidth = Math.round(dims.width);
        const targetHeight = Math.round(dims.height);
        svgEl.setAttribute('width', String(targetWidth));
        svgEl.setAttribute('height', String(targetHeight));
        svgEl.style.width = `${targetWidth}px`;
      }
    }

    if (scroller) {
      scroller.scrollLeft = 0;
    }

    return () => {
      container.innerHTML = '';
    };
  }, [svgHtml]);

  const hasOverflow = useHorizontalOverflow(scrollRef, svgHtml);

  const handleExpand = () => {
    if (!svgHtml) return;
    setModalSvgMarkup(svgHtml);
  };

  if (hasError) {
    return (
      <pre className="my-2 overflow-x-auto rounded-xl bg-[var(--md-surface-container)] p-3 text-left font-mono text-[13px] text-[var(--md-on-surface-variant)]">
        <code>{code}</code>
      </pre>
    );
  }

  if (!svgHtml) {
    return (
      <div
        aria-hidden="true"
        className="my-3 flex h-36 w-full animate-pulse items-center justify-center rounded-2xl bg-[var(--md-surface-container)]"
      />
    );
  }

  return (
    <>
      <DiagramFrame
        title="Diagram"
        isDark={isDark}
        surface={surface}
        interactive={interactive}
        scrollRef={scrollRef}
        hasOverflow={hasOverflow}
        onExpand={handleExpand}
        dataAttrs={{ 'data-mermaid-diagram': 'true' }}
      >
        <div ref={contentRef} className="inline-block align-top" />
      </DiagramFrame>

      <DiagramExpandModal
        isOpen={Boolean(modalSvgMarkup)}
        title="Diagram"
        svgMarkup={modalSvgMarkup ?? ''}
        isDark={isDark}
        onClose={() => setModalSvgMarkup(null)}
      />
    </>
  );
}

function LegacyTreeBlock({ code }: { code: string }) {
  return (
    <pre className="my-2.5 overflow-x-auto rounded-xl bg-[var(--md-surface-container)] p-3.5 text-left font-mono text-[13px] leading-relaxed text-[var(--md-on-surface)]">
      <code>{code}</code>
    </pre>
  );
}

function detectActiveDarkMode(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
}

export const MarkdownView = memo(function MarkdownView({
  content,
  theme,
  surface = 'default',
  interactiveEmbeds = true,
  inline = false,
  compact,
  className = '',
  renderFillinSlot,
  renderMultiBlock,
}: MarkdownViewProps) {
  const [observedDark, setObservedDark] = useState<boolean>(() => detectActiveDarkMode());
  const isCompact = compact ?? inline;

  // Observe root theme class changes when `theme` prop is not explicitly controlled.
  useEffect(() => {
    if (theme || typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return;
    }
    setObservedDark(detectActiveDarkMode());
    const observer = new MutationObserver(() => {
      setObservedDark(detectActiveDarkMode());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, [theme]);

  const isDark = theme ? theme === 'dark' : observedDark;
  const textToneClass = inline
    ? 'text-inherit'
    : surface === 'primary-container'
      ? 'text-[var(--md-on-primary-container)]'
      : 'text-[var(--md-on-surface)]';
  const mutedToneClass =
    surface === 'primary-container'
      ? 'text-[var(--md-on-primary-container)]/85'
      : 'text-[var(--md-on-surface-variant)]';

  const protectedInline = useMemo(() => protectInlineSmiles(content), [content]);

  const renderedMarkdown = useMemo(
    () => (
      <Markdown
        remarkPlugins={
          inline
            ? [
                remarkGfm,
                remarkMath,
                [remarkSmilesInline, { tokens: protectedInline.tokens }],
                remarkFillinInline,
              ]
            : [
                remarkGfm,
                remarkMath,
                [remarkSmilesInline, { tokens: protectedInline.tokens }],
                remarkFillinInline,
                remarkMultiBlock,
                remarkBreaks,
              ]
        }
        rehypePlugins={[
          [
            rehypeKatex,
            {
              throwOnError: false,
              strict: 'ignore',
              trust: false,
              output: 'htmlAndMathml',
            },
          ],
        ]}
        components={{
          pre: ({ children }) => <>{children}</>,
          code: ({ className: codeClassName, children }) => {
            const match = /language-(\w+)/.exec(codeClassName || '');
            const lang = match ? match[1].toLowerCase() : '';
            const codeText = String(children || '').replace(/\n$/, '');

            if (lang === 'smiles') {
              if (inline) {
                return (
                  <InlineSmiles
                    smiles={codeText}
                    isDark={isDark}
                    surface={surface}
                    compact={isCompact}
                  />
                );
              }
              return (
                <BlockSmiles
                  code={codeText}
                  isDark={isDark}
                  surface={surface}
                  interactive={interactiveEmbeds}
                />
              );
            }

            if (lang === 'mermaid' && !inline) {
              return (
                <MermaidDiagram
                  code={codeText}
                  isDark={isDark}
                  surface={surface}
                  interactive={interactiveEmbeds}
                />
              );
            }

            if (lang === 'tree' && !inline) {
              return <LegacyTreeBlock code={codeText} />;
            }

            if (match && !inline) {
              return (
                <pre className="my-2.5 overflow-x-auto rounded-xl bg-[var(--md-surface-container-highest)] p-3 text-left font-mono text-[13px] text-[var(--md-on-surface)]">
                  <code className={codeClassName}>{children}</code>
                </pre>
              );
            }

            return (
              <code
                className={`rounded-md bg-[var(--md-surface-container-highest)] px-1.5 py-0.5 font-mono text-[0.88em] ${
                  inline ? 'text-inherit' : 'text-[var(--md-on-surface)]'
                }`}
              >
                {children}
              </code>
            );
          },
          span: ({ node: _node, ...props }) => {
            const dataFillinIndex = (props as Record<string, unknown>)['data-fillin-index'];
            if (typeof dataFillinIndex === 'string') {
              const parsedIndex = Number.parseInt(dataFillinIndex, 10);
              if (Number.isFinite(parsedIndex)) {
                return <FillinSlotOutlet blankIndex={parsedIndex} />;
              }
            }
            const dataSmiles = (props as Record<string, unknown>)['data-smiles'];
            if (typeof dataSmiles === 'string') {
              return (
                <InlineSmiles
                  smiles={dataSmiles}
                  isDark={isDark}
                  surface={surface}
                  compact={isCompact}
                />
              );
            }
            return <span {...props} />;
          },
          div: ({ node: _node, ...props }) => {
            const dataMultiIndex = (props as Record<string, unknown>)['data-multi-index'];
            if (typeof dataMultiIndex === 'string') {
              const parsedIndex = Number.parseInt(dataMultiIndex, 10);
              if (Number.isFinite(parsedIndex)) {
                return <MultiBlockOutlet multiIndex={parsedIndex} />;
              }
            }
            return <div {...props} />;
          },
          ...(inline
            ? {
                br: () => <span> </span>,
                h1: ({ node: _node, ...props }) => (
                  <span className="inline font-semibold text-inherit" {...props} />
                ),
                h2: ({ node: _node, ...props }) => (
                  <span className="inline font-semibold text-inherit" {...props} />
                ),
                h3: ({ node: _node, ...props }) => (
                  <span className="inline font-semibold text-inherit" {...props} />
                ),
                ul: ({ node: _node, ...props }) => <span className="inline" {...props} />,
                ol: ({ node: _node, ...props }) => <span className="inline" {...props} />,
                li: ({ node: _node, ...props }) => <span className="inline mr-1.5" {...props} />,
                blockquote: ({ node: _node, ...props }) => (
                  <span className="inline italic text-inherit" {...props} />
                ),
                table: ({ node: _node, ...props }) => <span className="inline" {...props} />,
                thead: ({ node: _node, ...props }) => <span className="inline" {...props} />,
                tbody: ({ node: _node, ...props }) => <span className="inline" {...props} />,
                tr: ({ node: _node, ...props }) => <span className="inline mr-1" {...props} />,
                th: ({ node: _node, ...props }) => (
                  <span className="inline font-semibold mr-1" {...props} />
                ),
                td: ({ node: _node, ...props }) => <span className="inline mr-1" {...props} />,
                p: ({ node: _node, ...props }) => (
                  <span className="inline align-middle" {...props} />
                ),
                a: ({ node: _node, ...props }) => (
                  <span className="inline underline decoration-current/40 underline-offset-2" {...props} />
                ),
              }
            : {
                table: ({ node: _node, ...props }) => (
                  <div className="my-3 w-full max-w-full overflow-x-auto rounded-xl border border-[var(--md-outline-variant)] text-left">
                    <table
                      className="min-w-full divide-y divide-[var(--md-outline-variant)] text-left text-[14px]"
                      {...props}
                    />
                  </div>
                ),
                th: ({ node: _node, ...props }) => (
                  <th
                    className="bg-[var(--md-surface-container)] px-3 py-2 font-semibold text-[var(--md-on-surface)]"
                    {...props}
                  />
                ),
                td: ({ node: _node, ...props }) => (
                  <td className={`px-3 py-2 ${mutedToneClass}`} {...props} />
                ),
                h1: ({ node: _node, ...props }) => (
                  <h1 className="mt-2 mb-1.5 text-[22px] font-bold leading-snug text-inherit" {...props} />
                ),
                h2: ({ node: _node, ...props }) => (
                  <h2 className="mt-2 mb-1 text-[18px] font-bold leading-snug text-inherit" {...props} />
                ),
                h3: ({ node: _node, ...props }) => (
                  <h3 className="mt-1.5 mb-1 text-[16px] font-semibold leading-snug text-inherit" {...props} />
                ),
                ul: ({ node: _node, ...props }) => (
                  <ul className="my-1.5 list-disc space-y-1 pl-5 text-left text-inherit" {...props} />
                ),
                ol: ({ node: _node, ...props }) => (
                  <ol className="my-1.5 list-decimal space-y-1 pl-5 text-left text-inherit" {...props} />
                ),
                blockquote: ({ node: _node, ...props }) => (
                  <blockquote
                    className={`my-2 rounded-r-lg border-l-4 border-[var(--md-primary)] bg-[var(--md-surface-container-high)]/40 py-1.5 pl-3 pr-2 text-left text-[14px] italic ${mutedToneClass}`}
                    {...props}
                  />
                ),
                p: ({ node: _node, ...props }) => <p className="my-1.5 leading-relaxed" {...props} />,
                a: ({ node: _node, ...props }) => (
                  <a
                    className="font-medium text-[var(--md-primary)] underline decoration-[var(--md-primary)]/40 underline-offset-2 hover:decoration-[var(--md-primary)]"
                    target="_blank"
                    rel="noreferrer"
                    {...props}
                  />
                ),
              }),
        }}
      >
        {protectedInline.markdown}
      </Markdown>
    ),
    [protectedInline, isDark, surface, interactiveEmbeds, inline, isCompact, mutedToneClass]
  );

  const hasCustomTextSize = /\btext-(?:xs|sm|base|lg|xl|\d+xl|\[[\d.]+(?:px|rem|em)\])/.test(
    className
  );

  if (inline) {
    return (
      <span
        className={`markdown-view-inline inline min-w-0 max-w-full break-words align-middle leading-snug ${hasCustomTextSize ? '' : 'text-inherit'} ${textToneClass} ${className}`}
      >
        <FillinSlotRenderContext.Provider value={renderFillinSlot ?? null}>
          <MultiBlockRenderContext.Provider value={renderMultiBlock ?? null}>
            {renderedMarkdown}
          </MultiBlockRenderContext.Provider>
        </FillinSlotRenderContext.Provider>
      </span>
    );
  }

  return (
    <div
      className={`markdown-view min-w-0 max-w-full break-words leading-relaxed ${hasCustomTextSize ? '' : 'text-[15px]'} ${textToneClass} ${className}`}
    >
      <FillinSlotRenderContext.Provider value={renderFillinSlot ?? null}>
        <MultiBlockRenderContext.Provider value={renderMultiBlock ?? null}>
          {renderedMarkdown}
        </MultiBlockRenderContext.Provider>
      </FillinSlotRenderContext.Provider>
    </div>
  );
});
