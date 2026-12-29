import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DEFAULT_FOLDER_ICON,
  validateRequiredText,
  type Folder,
  type FolderIconType,
} from '../lib/flashcards';
import {
  CURATED_SCIENCE_ICONS,
  QUICK_EMOJI_ASCII_PRESETS,
  classifyCustomIconValue,
  filterMaterialIcons,
} from '../lib/folderIcons';
import { createEmptyFolderBuckets } from '../lib/folderVisuals';
import { SCHEMA_LIMITS } from '../lib/validation';
import { BottomSheet } from './BottomSheet';
import { FolderCard } from './FolderCard';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface FolderFormSheetProps {
  isOpen: boolean;
  title: string;
  descriptionText?: string;
  submitLabel: string;
  isDarkMode: boolean;
  timezone: string;
  initialName?: string;
  initialDescription?: string;
  initialIconType?: FolderIconType;
  initialIconValue?: string;
  onClose: () => void;
  onSubmit: (values: {
    name: string;
    description: string;
    iconType: FolderIconType;
    iconValue: string;
  }) => Promise<void> | void;
}

type PickerMode = 'material' | 'custom';

export function FolderFormSheet({
  isOpen,
  title,
  descriptionText,
  submitLabel,
  isDarkMode,
  timezone,
  initialName = '',
  initialDescription = '',
  initialIconType = DEFAULT_FOLDER_ICON.iconType,
  initialIconValue = DEFAULT_FOLDER_ICON.iconValue,
  onClose,
  onSubmit,
}: FolderFormSheetProps) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [pickerMode, setPickerMode] = useState<PickerMode>(
    initialIconType === 'material' ? 'material' : 'custom'
  );
  const [materialIcon, setMaterialIcon] = useState<string>(
    initialIconType === 'material' && initialIconValue ? initialIconValue : DEFAULT_FOLDER_ICON.iconValue
  );
  const [customIcon, setCustomIcon] = useState<string>(
    initialIconType !== 'material' ? initialIconValue : 'π'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialName);
    setDescription(initialDescription);
    const startMode: PickerMode = initialIconType === 'material' ? 'material' : 'custom';
    setPickerMode(startMode);
    setMaterialIcon(
      initialIconType === 'material' && initialIconValue
        ? initialIconValue
        : DEFAULT_FOLDER_ICON.iconValue
    );
    setCustomIcon(initialIconType !== 'material' && initialIconValue ? initialIconValue : 'π');
    setSearchQuery('');
    setError(null);
    setIsSubmitting(false);
  }, [isOpen, initialName, initialDescription, initialIconType, initialIconValue]);

  const activeIconType: FolderIconType =
    pickerMode === 'material' ? 'material' : classifyCustomIconValue(customIcon);
  const activeIconValue: string =
    pickerMode === 'material'
      ? materialIcon || DEFAULT_FOLDER_ICON.iconValue
      : customIcon.trim() || DEFAULT_FOLDER_ICON.iconValue;

  const { results: filteredIcons, customCandidate } = useMemo(
    () => filterMaterialIcons(searchQuery),
    [searchQuery]
  );

  const isSearching = searchQuery.trim().length > 0;
  const curatedNames = useMemo(() => new Set(CURATED_SCIENCE_ICONS.map((i) => i.name)), []);
  const otherIcons = useMemo(
    () => (isSearching ? filteredIcons : filteredIcons.filter((i) => !curatedNames.has(i.name))),
    [filteredIcons, isSearching, curatedNames]
  );

  const previewFolder: Folder = useMemo(
    () => ({
      id: 'preview-folder',
      name: name.trim() || 'Folder name',
      description: description.trim(),
      iconType: pickerMode === 'custom' && !customIcon.trim() ? 'material' : activeIconType,
      iconValue: activeIconValue,
      decks: [],
      createdAt: new Date().toISOString(),
    }),
    [name, description, pickerMode, customIcon, activeIconType, activeIconValue]
  );

  const previewBuckets = useMemo(() => createEmptyFolderBuckets(), []);
  const previewDate = useMemo(() => new Date(), [isOpen]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nameErr = validateRequiredText(name, 'Folder name');
    if (nameErr) {
      setError(nameErr);
      return;
    }
    if (name.trim().length > SCHEMA_LIMITS.folderNameMax) {
      setError(`Folder name must be ${SCHEMA_LIMITS.folderNameMax} characters or fewer.`);
      return;
    }
    if (description.trim().length > SCHEMA_LIMITS.descriptionMax) {
      setError(`Description must be ${SCHEMA_LIMITS.descriptionMax} characters or fewer.`);
      return;
    }
    if (pickerMode === 'custom' && !customIcon.trim()) {
      setError('Enter an emoji or symbol, or switch to Material icon.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        iconType: activeIconType,
        iconValue: activeIconValue,
      });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Something went wrong.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      title={title}
      description={descriptionText}
      onClose={onClose}
      dismissible={!isSubmitting}
    >
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4 pb-2" noValidate>
        {/* Live folder card preview */}
        <div className="mx-auto max-w-[320px]">
          <FolderCard
            folder={previewFolder}
            buckets={previewBuckets}
            cardsReady
            timezone={timezone}
            now={previewDate}
            isDarkMode={isDarkMode}
            isTopCard
            stackDepth={0}
            compact
            previewOnly
          />
        </div>

        {/* Name */}
        <div>
          <label
            htmlFor="folder-name-input"
            className="mb-1.5 block text-[12px] font-medium text-[var(--md-on-surface-variant)]"
          >
            Folder name
          </label>
          <input
            id="folder-name-input"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Organic Chemistry"
            disabled={isSubmitting}
            maxLength={SCHEMA_LIMITS.folderNameMax}
            className="min-h-[48px] w-full rounded-xl bg-[var(--md-surface-container-highest)] px-4 text-[16px] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] transition-shadow focus:ring-2 focus:ring-[var(--md-primary)] disabled:opacity-60"
            autoFocus
          />
        </div>

        {/* Icon picker */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--md-on-surface-variant)]">
              Icon
            </span>
            <div
              role="tablist"
              aria-label="Icon picker mode"
              className="inline-flex rounded-lg bg-[var(--md-surface-container-high)] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={pickerMode === 'material'}
                onClick={() => setPickerMode('material')}
                className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                  pickerMode === 'material'
                    ? 'bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface)] md-elev-1'
                    : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                Material icon
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={pickerMode === 'custom'}
                onClick={() => setPickerMode('custom')}
                className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                  pickerMode === 'custom'
                    ? 'bg-[var(--md-surface-container-lowest)] text-[var(--md-on-surface)] md-elev-1'
                    : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                }`}
              >
                Emoji / Symbol
              </button>
            </div>
          </div>

          {pickerMode === 'material' ? (
            <div className="space-y-2.5 rounded-2xl bg-[var(--md-surface-container-low)] p-3">
              <div className="relative">
                <Icon
                  name="search"
                  size={18}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search icons or type symbol name…"
                  aria-label="Search Material Symbols icons"
                  disabled={isSubmitting}
                  className="min-h-[42px] w-full rounded-xl bg-[var(--md-surface-container-highest)] pl-9 pr-3 text-[14px] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] focus:ring-2 focus:ring-[var(--md-primary)]"
                />
              </div>

              <div className="max-h-[210px] space-y-3 overflow-y-auto pr-1">
                {!isSearching && (
                  <div className="space-y-1.5">
                    <p className="px-1 text-[11px] font-medium text-[var(--md-on-surface-variant)]">
                      Science &amp; subjects
                    </p>
                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                      {CURATED_SCIENCE_ICONS.map((entry) => {
                        const selected = materialIcon === entry.name;
                        return (
                          <button
                            key={entry.name}
                            type="button"
                            onClick={() => setMaterialIcon(entry.name)}
                            title={`${entry.label} (${entry.name})`}
                            aria-label={`${entry.label} icon`}
                            aria-pressed={selected}
                            className={`flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium transition-colors ${
                              selected
                                ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                                : 'bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)] hover:text-[var(--md-on-surface)]'
                            }`}
                          >
                            <Icon name={entry.name} filled={false} size={22} />
                            <span className="max-w-full truncate">{entry.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  {!isSearching && (
                    <p className="px-1 text-[11px] font-medium text-[var(--md-on-surface-variant)]">
                      All icons
                    </p>
                  )}

                  <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
                    {customCandidate && (
                      <button
                        type="button"
                        onClick={() => setMaterialIcon(customCandidate)}
                        title={`Use Material Symbol "${customCandidate}"`}
                        aria-label={`Use Material Symbol ${customCandidate}`}
                        aria-pressed={materialIcon === customCandidate}
                        className={`flex h-11 cursor-pointer items-center justify-center rounded-xl transition-colors ${
                          materialIcon === customCandidate
                            ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] ring-1 ring-[var(--md-primary)]'
                            : 'bg-[var(--md-surface-container)] text-[var(--md-primary)] ring-1 ring-dashed ring-[var(--md-primary)]/50 hover:bg-[var(--md-surface-container-high)]'
                        }`}
                      >
                        <Icon name={customCandidate} filled={false} size={22} />
                      </button>
                    )}

                    {otherIcons.map((entry) => {
                      const selected = materialIcon === entry.name;
                      return (
                        <button
                          key={entry.name}
                          type="button"
                          onClick={() => setMaterialIcon(entry.name)}
                          title={`${entry.label} (${entry.name})`}
                          aria-label={entry.label}
                          aria-pressed={selected}
                          className={`flex h-11 cursor-pointer items-center justify-center rounded-xl transition-colors ${
                            selected
                              ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                              : 'bg-[var(--md-surface-container)] text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)] hover:text-[var(--md-on-surface)]'
                          }`}
                        >
                          <Icon name={entry.name} filled={false} size={22} />
                        </button>
                      );
                    })}
                  </div>

                  {otherIcons.length === 0 && !customCandidate && (
                    <p className="py-4 text-center text-[12px] text-[var(--md-on-surface-variant)]">
                      No matching icons found. Try a Material Symbol name like <code className="font-mono">bolt</code> or <code className="font-mono">eco</code>.
                    </p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl bg-[var(--md-surface-container-low)] p-3">
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  value={customIcon}
                  onChange={(event) => {
                    setCustomIcon(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="π, ∑, ∫, Ω, or an emoji"
                  aria-label="Emoji or short symbol"
                  disabled={isSubmitting}
                  maxLength={SCHEMA_LIMITS.iconValueMax}
                  className="min-h-[48px] flex-1 rounded-xl bg-[var(--md-surface-container-highest)] px-4 text-center text-[20px] text-[var(--md-on-surface)] placeholder:text-[14px] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] focus:ring-2 focus:ring-[var(--md-primary)]"
                />
                <span className="shrink-0 text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                  {customIcon.trim()
                    ? classifyCustomIconValue(customIcon) === 'emoji'
                      ? 'Emoji'
                      : 'Symbol'
                    : 'Empty'}
                </span>
              </div>

              <div className="grid grid-cols-10 gap-1">
                {QUICK_EMOJI_ASCII_PRESETS.map((glyph) => {
                  const selected = customIcon.trim() === glyph;
                  return (
                    <button
                      key={glyph}
                      type="button"
                      onClick={() => {
                        setCustomIcon(glyph);
                        if (error) setError(null);
                      }}
                      aria-label={`Use symbol ${glyph}`}
                      aria-pressed={selected}
                      className={`flex h-9 cursor-pointer items-center justify-center rounded-lg text-[16px] transition-colors ${
                        selected
                          ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                          : 'bg-[var(--md-surface-container)] text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]'
                      }`}
                    >
                      {glyph}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Description (optional) */}
        <div>
          <label
            htmlFor="folder-desc-input"
            className="mb-1.5 block text-[12px] font-medium text-[var(--md-on-surface-variant)]"
          >
            Description (optional)
          </label>
          <textarea
            id="folder-desc-input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Optional short note"
            disabled={isSubmitting}
            maxLength={SCHEMA_LIMITS.descriptionMax}
            rows={2}
            className="w-full resize-none rounded-xl bg-[var(--md-surface-container-highest)] px-4 py-2.5 text-[14px] leading-relaxed text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]/60 outline-none ring-1 ring-[var(--md-outline-variant)] transition-shadow focus:ring-2 focus:ring-[var(--md-primary)] disabled:opacity-60"
          />
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[var(--md-error-container)] px-4 py-3 text-[13px] text-[var(--md-on-error-container)]"
          >
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            onPointerDown={triggerRipple}
            disabled={isSubmitting}
            className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[14px] font-medium text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:opacity-60"
          >
            <Icon name="close" size={18} />
            <span>Cancel</span>
          </button>

          <button
            type="submit"
            onPointerDown={triggerRipple}
            disabled={isSubmitting}
            className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.97] disabled:opacity-60"
          >
            <Icon name="check" size={18} />
            <span>{isSubmitting ? 'Saving…' : submitLabel}</span>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
