import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BOOK_MATTE_COLORS,
  DECK_TITLE_FONT_OPTIONS,
  DECK_TITLE_POSITIONS,
  DEFAULT_DECK_TITLE_FONT,
  DEFAULT_DECK_TITLE_STYLE,
  TITLE_BG_SWATCHES,
  TITLE_FONT_SIZE_MAX,
  TITLE_FONT_SIZE_MIN,
  TITLE_TEXT_SWATCHES,
  TITLE_TRANSPARENCY_MAX,
  TITLE_TRANSPARENCY_MIN,
  computeBookThickness,
  evaluateTitleContrast,
  generateRandomBookHeight,
  isValidBookColor,
  isValidDeckCoverDataUrl,
  isValidDeckTitleFont,
  normalizeDeckTitleStyle,
  pickDefaultBookColor,
} from '../lib/bookshelf';
import {
  validateRequiredText,
  type DeckTitleFont,
  type DeckTitlePosition,
  type DeckTitleStyle,
} from '../lib/flashcards';
import { SCHEMA_LIMITS } from '../lib/validation';
import { BookSpine } from './BookSpine';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

export interface DeckFormValues {
  name: string;
  description: string;
  color: string;
  bookHeight: number;
  titleFont: DeckTitleFont;
  titleStyle: DeckTitleStyle;
}

interface DeckFormSheetProps {
  isOpen: boolean;
  title: string;
  descriptionText?: string;
  submitLabel: string;
  initialName?: string;
  initialDescription?: string;
  initialColor?: string;
  initialHeight?: number;
  initialTitleFont?: DeckTitleFont;
  initialTitleStyle?: DeckTitleStyle;
  currentCoverImage?: string | null;
  avoidColorHex?: string;
  previewCardCount?: number;
  folderDeckCount?: number;
  onOpenCoverSheet?: () => void;
  onRemoveCover?: () => Promise<void> | void;
  onApplyTitleStyleToAll?: (
    titleFont: DeckTitleFont,
    titleStyle: DeckTitleStyle
  ) => Promise<void> | void;
  onClose: () => void;
  onSubmit: (values: DeckFormValues) => Promise<void> | void;
}

const POSITION_LABELS: Record<DeckTitlePosition, string> = {
  top: 'Top',
  center: 'Center',
  bottom: 'Bottom',
};

export function DeckFormSheet({
  isOpen,
  title,
  descriptionText,
  submitLabel,
  initialName = '',
  initialDescription = '',
  initialColor,
  initialHeight,
  initialTitleFont = DEFAULT_DECK_TITLE_FONT,
  initialTitleStyle,
  currentCoverImage = null,
  avoidColorHex,
  previewCardCount = 12,
  folderDeckCount = 1,
  onOpenCoverSheet,
  onRemoveCover,
  onApplyTitleStyleToAll,
  onClose,
  onSubmit,
}: DeckFormSheetProps) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [color, setColor] = useState<string>(BOOK_MATTE_COLORS[0].hex);
  const [bookHeight, setBookHeight] = useState<number>(228);
  const [titleFont, setTitleFont] = useState<DeckTitleFont>(DEFAULT_DECK_TITLE_FONT);
  const [titleStyle, setTitleStyle] = useState<DeckTitleStyle>({
    ...DEFAULT_DECK_TITLE_STYLE,
  });
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isApplyingAll, setIsApplyingAll] = useState(false);

  const validCover = isValidDeckCoverDataUrl(currentCoverImage) ? currentCoverImage : null;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!justOpened) return;
    setName(initialName);
    setDescription(initialDescription);
    setColor(
      initialColor && isValidBookColor(initialColor)
        ? initialColor.toUpperCase()
        : pickDefaultBookColor(avoidColorHex)
    );
    setBookHeight(
      typeof initialHeight === 'number' && Number.isInteger(initialHeight)
        ? initialHeight
        : generateRandomBookHeight()
    );
    setTitleFont(
      isValidDeckTitleFont(initialTitleFont) ? initialTitleFont : DEFAULT_DECK_TITLE_FONT
    );
    setTitleStyle(normalizeDeckTitleStyle(initialTitleStyle));
    setError(null);
    setIsSubmitting(false);
    setIsApplyingAll(false);
  }, [
    isOpen,
    initialName,
    initialDescription,
    initialColor,
    initialHeight,
    initialTitleFont,
    initialTitleStyle,
    avoidColorHex,
  ]);

  const contrast = useMemo(
    () => evaluateTitleContrast(titleStyle, color),
    [titleStyle, color]
  );

  const isDefaultStyle =
    titleFont === DEFAULT_DECK_TITLE_FONT &&
    titleStyle.bgColor === DEFAULT_DECK_TITLE_STYLE.bgColor &&
    titleStyle.transparency === DEFAULT_DECK_TITLE_STYLE.transparency &&
    titleStyle.textColor === DEFAULT_DECK_TITLE_STYLE.textColor &&
    titleStyle.fontSize === DEFAULT_DECK_TITLE_STYLE.fontSize &&
    titleStyle.position === DEFAULT_DECK_TITLE_STYLE.position;

  const updateStyle = (patch: Partial<DeckTitleStyle>) => {
    setTitleStyle((prev) => normalizeDeckTitleStyle({ ...prev, ...patch }));
  };

  const handleResetTitleStyle = () => {
    setTitleFont(DEFAULT_DECK_TITLE_FONT);
    setTitleStyle({ ...DEFAULT_DECK_TITLE_STYLE });
  };

  const handleApplyToAll = async () => {
    if (!onApplyTitleStyleToAll || isApplyingAll || isSubmitting) return;
    setError(null);
    setIsApplyingAll(true);
    try {
      await onApplyTitleStyleToAll(titleFont, titleStyle);
    } catch (applyError) {
      setError(
        applyError instanceof Error
          ? applyError.message
          : 'Could not apply title style to all books.'
      );
    } finally {
      setIsApplyingAll(false);
    }
  };

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    const validationError = validateRequiredText(name, 'Deck name');
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        color,
        bookHeight,
        titleFont,
        titleStyle,
      });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Something went wrong.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const previewText = name.trim() || 'Deck title';
  const busy = isSubmitting || isApplyingAll;

  const previewScale = Math.min(1, 148 / Math.max(bookHeight, 148));
  const previewBookWidth = computeBookThickness(previewCardCount);
  const previewBoxHeight = Math.round((bookHeight + 10) * previewScale);
  const previewBoxWidth = Math.max(64, Math.round(previewBookWidth * previewScale));

  const livePreviewHeader = (
    <div className="flex items-center gap-4 rounded-2xl bg-[#1F151D] px-4 py-3 text-[#F5EFE7] ring-1 ring-black/15">
      <div className="flex shrink-0 flex-col items-center justify-end">
        <div
          className="relative flex items-end justify-center"
          style={{ width: previewBoxWidth, height: previewBoxHeight }}
        >
          <div
            style={{
              transform: `scale(${previewScale})`,
              transformOrigin: 'bottom center',
            }}
          >
            <BookSpine
              name={previewText}
              cardCount={previewCardCount}
              color={color}
              height={bookHeight}
              titleFont={titleFont}
              titleStyle={titleStyle}
              coverImage={validCover}
            />
          </div>
        </div>
        <div
          aria-hidden="true"
          className="bookshelf-plank h-2 w-[82px] rounded-[2px]"
        />
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <p className="truncate text-[14px] font-semibold text-[#F5EFE7]">{previewText}</p>
        <p className="text-[12px] text-[#DDD0D8]">
          {titleFont} · {titleStyle.fontSize}px · {POSITION_LABELS[titleStyle.position]}
          {titleStyle.transparency >= 100 ? ' · Text only' : ` · ${titleStyle.transparency}% clear`}
        </p>
        {contrast.isLow && (
          <p
            role="status"
            data-testid="title-contrast-warning"
            className="mt-1 inline-flex items-start gap-1.5 rounded-lg bg-[#5A2D28]/90 px-2.5 py-1.5 text-[11.5px] font-medium leading-snug text-[#FFE2DC] ring-1 ring-[#FFB4AB]/40"
          >
            <Icon name="warning" size={14} className="mt-0.5 shrink-0" />
            <span>
              Hard to read ({contrast.ratio.toFixed(1)}:1). Try a lighter or darker color.
            </span>
          </p>
        )}
      </div>
    </div>
  );

  const sheetFooter = (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button
        type="button"
        onClick={onClose}
        onPointerDown={triggerRipple}
        disabled={busy}
        className="md-ripple-container inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[14px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:opacity-60"
      >
        <Icon name="close" size={18} />
        <span>Cancel</span>
      </button>

      <button
        type="submit"
        form="deck-form-sheet"
        onPointerDown={triggerRipple}
        disabled={busy}
        className="md-ripple-container inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.97] disabled:opacity-60"
      >
        <Icon name="check" size={18} />
        <span>{isSubmitting ? 'Saving…' : submitLabel}</span>
      </button>
    </div>
  );

  return (
    <BottomSheet
      isOpen={isOpen}
      title={title}
      description={descriptionText}
      onClose={onClose}
      dismissible={!busy}
      stickyHeader={livePreviewHeader}
      footer={sheetFooter}
    >
      <form
        id="deck-form-sheet"
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-5 pb-2"
        noValidate
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="deck-name-input"
              className="mb-1.5 block text-[12px] font-medium text-[var(--md-on-surface-variant)]"
            >
              Deck name
            </label>
            <input
              id="deck-name-input"
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Functional Groups"
              disabled={busy}
              maxLength={SCHEMA_LIMITS.deckNameMax}
              className="min-h-[46px] w-full rounded-xl bg-[var(--md-surface-container-highest)] px-4 text-[16px] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] transition-shadow focus:ring-2 focus:ring-[var(--md-primary)] disabled:opacity-60"
              autoFocus
            />
          </div>

          <div>
            <label
              htmlFor="deck-desc-input"
              className="mb-1.5 block text-[12px] font-medium text-[var(--md-on-surface-variant)]"
            >
              Description (optional)
            </label>
            <textarea
              id="deck-desc-input"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional short note"
              disabled={busy}
              maxLength={SCHEMA_LIMITS.descriptionMax}
              rows={2}
              className="w-full resize-none rounded-xl bg-[var(--md-surface-container-highest)] px-4 py-2.5 text-[15px] leading-relaxed text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] transition-shadow focus:ring-2 focus:ring-[var(--md-primary)] disabled:opacity-60"
            />
          </div>
        </div>

        {/* Title style customization section */}
        <section
          aria-labelledby="title-style-heading"
          className="space-y-4 rounded-2xl bg-[var(--md-surface-container)] p-4 ring-1 ring-[var(--md-outline-variant)]/60"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              id="title-style-heading"
              className="text-[14px] font-semibold text-[var(--md-on-surface)]"
            >
              Title style
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={busy || isDefaultStyle}
                onClick={handleResetTitleStyle}
                onPointerDown={triggerRipple}
                className="md-ripple-container inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-full bg-[var(--md-surface-container-highest)] px-3 text-[12px] font-medium text-[var(--md-on-surface)] ring-1 ring-[var(--md-outline-variant)]/70 transition-opacity hover:opacity-90 disabled:opacity-45"
              >
                <Icon name="restart_alt" size={15} />
                <span>Reset to default</span>
              </button>
              {onApplyTitleStyleToAll && (
                <button
                  type="button"
                  disabled={busy || folderDeckCount <= 1}
                  onClick={() => void handleApplyToAll()}
                  onPointerDown={triggerRipple}
                  className="md-ripple-container inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-full bg-[var(--md-secondary-container)] px-3 text-[12px] font-semibold text-[var(--md-on-secondary-container)] transition-opacity hover:opacity-90 disabled:opacity-45"
                >
                  <Icon name="done_all" size={15} />
                  <span>{isApplyingAll ? 'Applying…' : 'Apply to all books'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Font picker with live preview */}
          <fieldset className="space-y-2">
            <legend className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
              Font
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {DECK_TITLE_FONT_OPTIONS.map((font) => {
                const active = titleFont === font.name;
                return (
                  <button
                    key={font.name}
                    type="button"
                    aria-pressed={active}
                    disabled={busy}
                    onClick={() => setTitleFont(font.name)}
                    onPointerDown={triggerRipple}
                    className={`md-ripple-container flex min-h-[54px] cursor-pointer flex-col items-start justify-center gap-0.5 rounded-xl border px-3 py-1.5 text-left transition-colors disabled:opacity-60 ${
                      active
                        ? 'border-[#5D3549] bg-[#4A2C40] text-[#F5EFE7] dark:border-[#C7A9B9] dark:bg-[#5D3549] dark:text-[#F8F2EC]'
                        : 'border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]'
                    }`}
                  >
                    <span
                      className="w-full truncate text-[15px] leading-tight"
                      style={{
                        fontFamily: font.fontFamily,
                        fontWeight: font.fontWeight,
                        letterSpacing: font.letterSpacing,
                      }}
                    >
                      {previewText}
                    </span>
                    <span
                      className={`w-full truncate text-[11px] font-medium ${
                        active ? 'text-[#E4D7DF]' : 'text-[var(--md-on-surface-variant)]'
                      }`}
                    >
                      {font.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Background color swatches + custom color */}
          <fieldset className="space-y-2">
            <legend className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
              Background
            </legend>
            <div className="grid grid-cols-7 gap-2">
              {TITLE_BG_SWATCHES.map((swatch) => {
                const active = titleStyle.bgColor.toUpperCase() === swatch.hex.toUpperCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-pressed={active}
                    aria-label={`Background ${swatch.label}`}
                    title={swatch.label}
                    disabled={busy}
                    onClick={() => updateStyle({ bgColor: swatch.hex })}
                    className={`flex h-9 w-full cursor-pointer items-center justify-center rounded-lg border transition-transform active:scale-95 disabled:opacity-60 ${
                      active
                        ? 'border-[var(--md-on-surface)] ring-2 ring-[var(--md-primary)]/60'
                        : 'border-black/20'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {active && (
                      <Icon
                        name="check"
                        size={16}
                        className={
                          swatch.hex === '#F4EDE0' || swatch.hex === '#E8DEC9'
                            ? 'text-[#231A20]'
                            : 'text-[#F5EFE7]'
                        }
                      />
                    )}
                  </button>
                );
              })}

              <label
                title="Custom background color"
                className="relative flex h-9 w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-[var(--md-outline)] bg-[var(--md-surface-container-low)] text-[var(--md-on-surface-variant)] transition-colors hover:border-[var(--md-on-surface)]"
              >
                <input
                  type="color"
                  aria-label="Custom background color"
                  value={titleStyle.bgColor}
                  disabled={busy}
                  onChange={(event) => updateStyle({ bgColor: event.target.value })}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <Icon name="colorize" size={16} />
              </label>
            </div>
          </fieldset>

          {/* Transparency slider 0–100% */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <label
                htmlFor="title-transparency-slider"
                className="font-medium text-[var(--md-on-surface-variant)]"
              >
                Transparency
              </label>
              <span className="font-semibold text-[var(--md-on-surface)] tabular-nums">
                {titleStyle.transparency}%
                {titleStyle.transparency >= 100 ? ' (text only)' : ''}
              </span>
            </div>
            <input
              id="title-transparency-slider"
              type="range"
              min={TITLE_TRANSPARENCY_MIN}
              max={TITLE_TRANSPARENCY_MAX}
              step={1}
              value={titleStyle.transparency}
              disabled={busy}
              onChange={(event) =>
                updateStyle({ transparency: Number.parseInt(event.target.value, 10) })
              }
              className="md-slider w-full"
            />
          </div>

          {/* Text color swatches + custom color */}
          <fieldset className="space-y-2">
            <legend className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
              Text color
            </legend>
            <div className="grid grid-cols-7 gap-2">
              {TITLE_TEXT_SWATCHES.map((swatch) => {
                const active = titleStyle.textColor.toUpperCase() === swatch.hex.toUpperCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-pressed={active}
                    aria-label={`Text color ${swatch.label}`}
                    title={swatch.label}
                    disabled={busy}
                    onClick={() => updateStyle({ textColor: swatch.hex })}
                    className={`flex h-9 w-full cursor-pointer items-center justify-center rounded-lg border transition-transform active:scale-95 disabled:opacity-60 ${
                      active
                        ? 'border-[var(--md-on-surface)] ring-2 ring-[var(--md-primary)]/60'
                        : 'border-black/20'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {active && (
                      <Icon
                        name="check"
                        size={16}
                        className={
                          swatch.hex === '#231A20' || swatch.hex === '#141014'
                            ? 'text-[#F5EFE7]'
                            : 'text-[#231A20]'
                        }
                      />
                    )}
                  </button>
                );
              })}

              <label
                title="Custom text color"
                className="relative flex h-9 w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-[var(--md-outline)] bg-[var(--md-surface-container-low)] text-[var(--md-on-surface-variant)] transition-colors hover:border-[var(--md-on-surface)]"
              >
                <input
                  type="color"
                  aria-label="Custom text color"
                  value={titleStyle.textColor}
                  disabled={busy}
                  onChange={(event) => updateStyle({ textColor: event.target.value })}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <Icon name="colorize" size={16} />
              </label>
            </div>
          </fieldset>

          {/* Text size slider 10–20 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <label
                htmlFor="title-size-slider"
                className="font-medium text-[var(--md-on-surface-variant)]"
              >
                Text size
              </label>
              <span className="font-semibold text-[var(--md-on-surface)] tabular-nums">
                {titleStyle.fontSize}px
              </span>
            </div>
            <input
              id="title-size-slider"
              type="range"
              min={TITLE_FONT_SIZE_MIN}
              max={TITLE_FONT_SIZE_MAX}
              step={1}
              value={titleStyle.fontSize}
              disabled={busy}
              onChange={(event) =>
                updateStyle({ fontSize: Number.parseInt(event.target.value, 10) })
              }
              className="md-slider w-full"
            />
          </div>

          {/* Position toggle: Top / Center / Bottom */}
          <fieldset className="space-y-2">
            <legend className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
              Position
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {DECK_TITLE_POSITIONS.map((pos) => {
                const active = titleStyle.position === pos;
                return (
                  <button
                    key={pos}
                    type="button"
                    aria-pressed={active}
                    disabled={busy}
                    onClick={() => updateStyle({ position: pos })}
                    onPointerDown={triggerRipple}
                    className={`md-ripple-container inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl border text-[13px] font-medium transition-colors disabled:opacity-60 ${
                      active
                        ? 'border-[#5D3549] bg-[#4A2C40] text-[#F5EFE7] dark:border-[#C7A9B9] dark:bg-[#5D3549] dark:text-[#F8F2EC]'
                        : 'border-[var(--md-outline-variant)]/70 bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-highest)]'
                    }`}
                  >
                    {POSITION_LABELS[pos]}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {contrast.isLow && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-[var(--md-error-container)] px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-[var(--md-on-error-container)]"
            >
              <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
              <span>
                This text color is hard to read on the chosen background (contrast{' '}
                {contrast.ratio.toFixed(1)}:1).
              </span>
            </p>
          )}
        </section>

        {/* Optional book cover action row (shown when editing an existing deck) */}
        {onOpenCoverSheet && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--md-surface-container-low)] px-3.5 py-3 ring-1 ring-[var(--md-outline-variant)]/60">
            <div className="flex min-w-0 items-center gap-3">
              <div
                aria-hidden="true"
                className={`relative h-12 w-6 shrink-0 overflow-hidden rounded-[2px] border border-black/20 ${
                  validCover ? '' : 'book-cloth-texture'
                }`}
                style={{ backgroundColor: color }}
              >
                {validCover && (
                  <>
                    <img
                      src={validCover}
                      alt=""
                      className="h-full w-full object-cover object-center"
                    />
                    <div className="absolute inset-0 bg-black/[0.24]" />
                  </>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-[var(--md-on-surface)]">Book cover</p>
                <p className="text-[11.5px] text-[var(--md-on-surface-variant)]">
                  {validCover ? 'Custom image cover applied' : 'Using matte color default'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={onOpenCoverSheet}
                onPointerDown={triggerRipple}
                className="md-ripple-container inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full bg-[var(--md-secondary-container)] px-3.5 text-[12.5px] font-semibold text-[var(--md-on-secondary-container)] transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                <Icon name="image" size={16} />
                <span>{validCover ? 'Change cover' : 'Create cover'}</span>
              </button>

              {validCover && onRemoveCover && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onRemoveCover()}
                  onPointerDown={triggerRipple}
                  aria-label="Remove cover"
                  className="md-ripple-container inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-full px-3 text-[12.5px] font-medium text-[var(--md-error)] transition-colors hover:bg-[var(--md-error-container)]/50 disabled:opacity-60"
                >
                  <Icon name="delete" size={16} />
                  <span>Remove cover</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Matte plum-theme spine color picker */}
        <fieldset className="space-y-2">
          <legend className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
            Book color
          </legend>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
            {BOOK_MATTE_COLORS.map((swatch) => {
              const active = color.toUpperCase() === swatch.hex.toUpperCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  aria-pressed={active}
                  aria-label={swatch.label}
                  title={swatch.label}
                  disabled={busy}
                  onClick={() => setColor(swatch.hex)}
                  className={`book-cloth-texture flex h-10 w-full cursor-pointer items-center justify-center rounded-lg border transition-transform active:scale-95 disabled:opacity-60 ${
                    active
                      ? 'border-[var(--md-on-surface)] ring-2 ring-[var(--md-on-surface)]/30'
                      : 'border-black/20'
                  }`}
                  style={{ backgroundColor: swatch.hex, color: swatch.ink }}
                >
                  {active && <Icon name="check" size={16} />}
                </button>
              );
            })}
          </div>
        </fieldset>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[var(--md-error-container)] px-4 py-3 text-[13px] text-[var(--md-on-error-container)]"
          >
            {error}
          </p>
        )}
      </form>
    </BottomSheet>
  );
}
