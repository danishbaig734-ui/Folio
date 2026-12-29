interface SkeletonListProps {
  count?: number;
  variant?: 'list' | 'card' | 'sheet';
}

export function SkeletonList({ count = 4, variant = 'list' }: SkeletonListProps) {
  if (variant === 'sheet') {
    return (
      <div
        className="space-y-3 py-2"
        role="status"
        aria-live="polite"
        aria-label="Generating flashcards"
      >
        {Array.from({ length: count }).map((_, index) => (
          <div
            key={index}
            className="rounded-2xl bg-[var(--md-surface-container)] p-4"
          >
            <div className="md-skeleton h-4 w-3/4 rounded-md" />
            <div className="md-skeleton mt-3 h-3.5 w-full rounded-md" />
            <div className="md-skeleton mt-2 h-3.5 w-2/3 rounded-md" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className="grid grid-cols-1 gap-3 md:grid-cols-2"
      role="status"
      aria-live="polite"
      aria-label="Loading items"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-4 rounded-2xl bg-[var(--md-surface-container-low)] p-4"
        >
          {variant === 'list' && (
            <div className="md-skeleton h-12 w-12 shrink-0 rounded-2xl" />
          )}
          <div className="min-w-0 flex-1 space-y-2">
            <div className="md-skeleton h-4 w-2/3 rounded-md" />
            <div className="md-skeleton h-3.5 w-1/2 rounded-md" />
          </div>
          <div className="md-skeleton h-5 w-5 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}
