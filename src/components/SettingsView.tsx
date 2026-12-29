import { useEffect, useMemo, useRef, useState } from 'react';
import {
  areReviewIntervalsEqual,
  DEFAULT_REVIEW_INTERVALS,
  formatIntervalDaysLabel,
  MAX_REVIEW_INTERVAL_DAYS,
  validateReviewIntervals,
  type ReviewIntervals,
  type ReviewRating,
} from '../lib/srs';
import { type ThemeMode } from '../lib/theme';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface SettingsViewProps {
  userDisplayName: string | null;
  userEmail: string | null;
  timezone: string;
  themeMode: ThemeMode;
  reviewIntervals: ReviewIntervals;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onSaveReviewIntervals: (intervals: ReviewIntervals) => Promise<void>;
  onRequestSignOut: () => void;
}

const THEME_OPTIONS: Array<{ id: ThemeMode; label: string; icon: string }> = [
  { id: 'light', label: 'Light', icon: 'light_mode' },
  { id: 'dark', label: 'Dark', icon: 'dark_mode' },
  { id: 'system', label: 'System', icon: 'contrast' },
];

const INTERVAL_FIELDS: Array<{
  rating: ReviewRating;
  label: string;
  hint: string;
  defaultDays: number;
}> = [
  { rating: 'again', label: 'Again', hint: 'Really bad', defaultDays: DEFAULT_REVIEW_INTERVALS.again },
  { rating: 'hard', label: 'Hard', hint: 'OK-ish', defaultDays: DEFAULT_REVIEW_INTERVALS.hard },
  { rating: 'good', label: 'Good', hint: 'Good', defaultDays: DEFAULT_REVIEW_INTERVALS.good },
  { rating: 'easy', label: 'Easy', hint: 'Really good', defaultDays: DEFAULT_REVIEW_INTERVALS.easy },
];

type DraftStrings = Record<ReviewRating, string>;

function toDraftStrings(intervals: ReviewIntervals): DraftStrings {
  return {
    again: String(intervals.again),
    hard: String(intervals.hard),
    good: String(intervals.good),
    easy: String(intervals.easy),
  };
}

export function SettingsView({
  userDisplayName,
  userEmail,
  timezone,
  themeMode,
  reviewIntervals,
  onChangeThemeMode,
  onSaveReviewIntervals,
  onRequestSignOut,
}: SettingsViewProps) {
  const [drafts, setDrafts] = useState<DraftStrings>(() => toDraftStrings(reviewIntervals));
  const [isSavingIntervals, setIsSavingIntervals] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const prevSavedRef = useRef<ReviewIntervals>(reviewIntervals);

  useEffect(() => {
    if (!areReviewIntervalsEqual(prevSavedRef.current, reviewIntervals)) {
      prevSavedRef.current = reviewIntervals;
      setDrafts(toDraftStrings(reviewIntervals));
      setSaveError(null);
    }
  }, [reviewIntervals]);

  const validation = useMemo(() => validateReviewIntervals(drafts), [drafts]);

  const isDirty = useMemo(() => {
    if (!validation.valid || !validation.intervals) {
      return (
        drafts.again.trim() !== String(reviewIntervals.again) ||
        drafts.hard.trim() !== String(reviewIntervals.hard) ||
        drafts.good.trim() !== String(reviewIntervals.good) ||
        drafts.easy.trim() !== String(reviewIntervals.easy)
      );
    }
    return !areReviewIntervalsEqual(validation.intervals, reviewIntervals);
  }, [validation, drafts, reviewIntervals]);

  const isDefaultInDraft = useMemo(
    () =>
      Boolean(
        validation.valid &&
          validation.intervals &&
          areReviewIntervalsEqual(validation.intervals, DEFAULT_REVIEW_INTERVALS)
      ),
    [validation]
  );

  const isDefaultSaved = areReviewIntervalsEqual(reviewIntervals, DEFAULT_REVIEW_INTERVALS);

  const handleFieldChange = (rating: ReviewRating, value: string) => {
    setSaveError(null);
    setDrafts((prev) => ({ ...prev, [rating]: value }));
  };

  const handleStep = (rating: ReviewRating, delta: number) => {
    if (isSavingIntervals) return;
    setSaveError(null);
    setDrafts((prev) => {
      const parsed = Number.parseInt(prev[rating].trim(), 10);
      const base = Number.isFinite(parsed) ? parsed : reviewIntervals[rating];
      const next = Math.min(MAX_REVIEW_INTERVAL_DAYS, Math.max(1, base + delta));
      return { ...prev, [rating]: String(next) };
    });
  };

  const handleSave = async () => {
    if (!validation.valid || !validation.intervals || !isDirty || isSavingIntervals) {
      return;
    }
    setSaveError(null);
    setIsSavingIntervals(true);
    try {
      await onSaveReviewIntervals(validation.intervals);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Could not save review intervals.'
      );
    } finally {
      setIsSavingIntervals(false);
    }
  };

  const handleResetToDefault = async () => {
    if (isSavingIntervals) return;
    const defaultsCopy: ReviewIntervals = { ...DEFAULT_REVIEW_INTERVALS };
    setSaveError(null);
    setDrafts(toDraftStrings(defaultsCopy));
    if (areReviewIntervalsEqual(reviewIntervals, defaultsCopy)) {
      return;
    }
    setIsSavingIntervals(true);
    try {
      await onSaveReviewIntervals(defaultsCopy);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Could not reset review intervals.'
      );
    } finally {
      setIsSavingIntervals(false);
    }
  };

  return (
    <div className="space-y-6 pb-4">
      {/* Account */}
      <section aria-labelledby="settings-account-heading" className="space-y-2">
        <h2
          id="settings-account-heading"
          className="px-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--md-primary)]"
        >
          Account
        </h2>
        <div className="rounded-2xl bg-[var(--md-surface-container-low)] p-4">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]">
              <Icon name="person" filled size={24} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-semibold text-[var(--md-on-surface)]">
                {userDisplayName ?? 'Google account'}
              </p>
              {userEmail && (
                <p className="truncate text-[13px] text-[var(--md-on-surface-variant)]">
                  {userEmail}
                </p>
              )}
              <p className="mt-0.5 truncate text-[12px] text-[var(--md-on-surface-variant)]">
                Review timezone: {timezone}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRequestSignOut}
            onPointerDown={triggerRipple}
            className="md-ripple-container mt-4 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-surface-container-high)] px-5 text-[14px] font-semibold text-[var(--md-error)] transition-transform active:scale-[0.97]"
          >
            <Icon name="logout" size={20} />
            <span>Sign out</span>
          </button>
        </div>
      </section>

      {/* Study / Spaced Repetition */}
      <section aria-labelledby="settings-srs-heading" className="space-y-2">
        <h2
          id="settings-srs-heading"
          className="px-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--md-primary)]"
        >
          Study / Spaced Repetition
        </h2>
        <div className="rounded-2xl bg-[var(--md-surface-container-low)] p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[var(--md-on-surface)]">
                Review intervals
              </h3>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--md-on-surface-variant)]">
                Set how many days until a card is due again after each rating. Each step must increase by at least 1 day.
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {INTERVAL_FIELDS.map(({ rating, label, hint, defaultDays }) => {
              const rawValue = drafts[rating];
              const trimmed = rawValue.trim();
              const numeric = /^\d+$/.test(trimmed) ? Number.parseInt(trimmed, 10) : NaN;
              const fieldError = validation.fieldErrors[rating];
              const inputId = `review-interval-${rating}`;
              const unitText = Number.isInteger(numeric) && numeric === 1 ? 'day' : 'days';

              return (
                <div key={rating} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 px-1">
                    <label
                      htmlFor={inputId}
                      className="text-[13px] font-semibold text-[var(--md-on-surface)]"
                    >
                      {label}
                      <span className="ml-1.5 font-normal text-[var(--md-on-surface-variant)]">
                        · {hint}
                      </span>
                    </label>
                    <span className="text-[11px] font-medium tabular-nums text-[var(--md-on-surface-variant)]">
                      Default {formatIntervalDaysLabel(defaultDays)}
                    </span>
                  </div>

                  <div
                    className={`flex items-center overflow-hidden rounded-xl bg-[var(--md-surface-container-highest)] ring-1 transition-shadow focus-within:ring-2 ${
                      fieldError
                        ? 'ring-[var(--md-error)] focus-within:ring-[var(--md-error)]'
                        : 'ring-[var(--md-outline-variant)] focus-within:ring-[var(--md-primary)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleStep(rating, -1)}
                      disabled={isSavingIntervals || (Number.isInteger(numeric) && numeric <= 1)}
                      aria-label={`Decrease ${label} interval`}
                      className="inline-flex h-12 w-11 shrink-0 cursor-pointer items-center justify-center text-[var(--md-on-surface)] transition-colors hover:bg-[var(--md-surface-container-high)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Icon name="remove" size={18} />
                    </button>

                    <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 px-1">
                      <input
                        id={inputId}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={MAX_REVIEW_INTERVAL_DAYS}
                        step={1}
                        value={rawValue}
                        disabled={isSavingIntervals}
                        aria-invalid={Boolean(fieldError)}
                        aria-describedby={fieldError ? `${inputId}-error` : undefined}
                        onChange={(event) => handleFieldChange(rating, event.target.value)}
                        className="w-full min-w-[3rem] bg-transparent py-2.5 text-center text-[15px] font-semibold tabular-nums text-[var(--md-on-surface)] outline-none disabled:opacity-60"
                      />
                      <span className="shrink-0 pr-1 text-[12px] font-medium text-[var(--md-on-surface-variant)]">
                        {unitText}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleStep(rating, 1)}
                      disabled={
                        isSavingIntervals ||
                        (Number.isInteger(numeric) && numeric >= MAX_REVIEW_INTERVAL_DAYS)
                      }
                      aria-label={`Increase ${label} interval`}
                      className="inline-flex h-12 w-11 shrink-0 cursor-pointer items-center justify-center text-[var(--md-on-surface)] transition-colors hover:bg-[var(--md-surface-container-high)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Icon name="add" size={18} />
                    </button>
                  </div>

                  {fieldError && (
                    <p
                      id={`${inputId}-error`}
                      className="px-1 text-[12px] font-medium text-[var(--md-error)]"
                    >
                      {fieldError}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {!validation.valid && validation.error && (
            <p
              role="alert"
              className="mt-3 rounded-xl bg-[var(--md-error-container)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--md-on-error-container)]"
            >
              {validation.error}
            </p>
          )}

          {saveError && (
            <p
              role="alert"
              className="mt-3 rounded-xl bg-[var(--md-error-container)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--md-on-error-container)]"
            >
              {saveError}
            </p>
          )}

          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              disabled={isSavingIntervals || (isDefaultInDraft && isDefaultSaved)}
              onClick={() => void handleResetToDefault()}
              onPointerDown={triggerRipple}
              className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-4 text-[13px] font-semibold text-[var(--md-on-surface)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Icon name="restart_alt" size={18} />
              <span>Reset to default (1 / 3 / 7 / 10)</span>
            </button>

            <button
              type="button"
              disabled={!validation.valid || !isDirty || isSavingIntervals}
              onClick={() => void handleSave()}
              onPointerDown={triggerRipple}
              className="md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--md-primary)] px-6 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Icon name="check" size={18} />
              <span>{isSavingIntervals ? 'Saving…' : 'Save intervals'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Appearance */}
      <section aria-labelledby="settings-appearance-heading" className="space-y-2">
        <h2
          id="settings-appearance-heading"
          className="px-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--md-primary)]"
        >
          Appearance
        </h2>
        <div className="rounded-2xl bg-[var(--md-surface-container-low)] p-4">
          <p className="mb-3 text-[14px] font-medium text-[var(--md-on-surface)]">Theme</p>
          <div
            role="radiogroup"
            aria-label="Color theme"
            className="grid grid-cols-3 gap-2"
          >
            {THEME_OPTIONS.map((option) => {
              const selected = themeMode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChangeThemeMode(option.id)}
                  onPointerDown={triggerRipple}
                  className={`md-ripple-container inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[14px] font-medium transition-colors ${
                    selected
                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] font-semibold'
                      : 'bg-[var(--md-surface-container-high)] text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  <Icon name={option.icon} filled={selected} size={18} />
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
