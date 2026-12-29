import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

export interface OverflowMenuItem {
  label: string;
  icon: string;
  destructive?: boolean;
  onSelect: () => void;
}

interface TopAppBarProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  backLabel?: string;
  onBack?: () => void;
  trailingAction?: ReactNode;
  overflowItems?: OverflowMenuItem[];
  collapsed?: boolean;
  compactOnly?: boolean;
  centered?: boolean;
  darkBackdrop?: boolean;
}

/**
 * Material 3 Top App Bar with optional collapsing large title, centered header mode,
 * back arrow, primary inline action, and overflow menu.
 */
export function TopAppBar({
  title,
  subtitle,
  showBack = false,
  backLabel = 'Back',
  onBack,
  trailingAction,
  overflowItems = [],
  collapsed = false,
  compactOnly = false,
  centered = false,
  darkBackdrop = false,
}: TopAppBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const showCompactTitle = compactOnly || (collapsed && !centered);
  const headerBgClass = darkBackdrop
    ? showCompactTitle
      ? 'bg-[#1a1118]/80 backdrop-blur-md'
      : 'bg-transparent'
    : centered && !collapsed
      ? 'bg-transparent'
      : showCompactTitle || (centered && collapsed)
        ? 'bg-[var(--md-surface)]/95 backdrop-blur-md'
        : 'bg-[var(--md-surface)]';
  const titleColorClass = darkBackdrop ? 'text-[#F5EFE7]' : 'text-[var(--md-on-surface)]';
  const subtitleColorClass = darkBackdrop
    ? 'text-[#DDD0D8]'
    : 'text-[var(--md-on-surface-variant)]';
  const iconButtonClass = darkBackdrop
    ? 'text-[#F5EFE7] hover:bg-white/10'
    : 'text-[var(--md-on-surface)] hover:bg-[var(--md-surface-container-high)]';

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-30 transition-colors duration-200 ${headerBgClass}`}
        style={{
          paddingTop: 'var(--safe-top)',
          borderBottom: showCompactTitle
            ? darkBackdrop
              ? '1px solid rgba(245, 239, 231, 0.14)'
              : '1px solid color-mix(in srgb, var(--md-outline-variant) 55%, transparent)'
            : '1px solid transparent',
        }}
      >
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-2 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-1">
            {showBack && onBack && (
              <button
                type="button"
                onClick={onBack}
                onPointerDown={triggerRipple}
                title={backLabel}
                aria-label={backLabel}
                className={`md-ripple-container inline-flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${iconButtonClass}`}
              >
                <Icon name="arrow_back" size={24} />
              </button>
            )}

            {!centered && (
              <div
                className={`min-w-0 flex-1 transition-opacity duration-200 ${
                  showBack ? 'pl-1' : 'pl-3'
                } ${showCompactTitle ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
              >
                <span className={`block truncate text-[18px] font-semibold leading-tight ${titleColorClass}`}>
                  {title}
                </span>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {trailingAction}

            {overflowItems.length > 0 && (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  onPointerDown={triggerRipple}
                  title="More options"
                  aria-label="More options"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className={`md-ripple-container inline-flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${iconButtonClass}`}
                >
                  <Icon name="more_vert" size={24} />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="animate-md-fade md-elev-2 absolute right-0 top-13 z-40 min-w-[200px] overflow-hidden rounded-2xl bg-[var(--md-surface-container)] py-2"
                  >
                    {overflowItems.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          item.onSelect();
                        }}
                        onPointerDown={triggerRipple}
                        className={`md-ripple-container flex min-h-[48px] w-full cursor-pointer items-center gap-3 px-4 text-left text-[14px] font-medium transition-colors hover:bg-[var(--md-surface-container-highest)] ${
                          item.destructive
                            ? 'text-[var(--md-error)]'
                            : 'text-[var(--md-on-surface)]'
                        }`}
                      >
                        <Icon name={item.icon} size={20} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Constant-height spacer matching the fixed top bar */}
      <div
        aria-hidden="true"
        className="shrink-0"
        style={{ height: `calc(${centered ? '40px' : '56px'} + var(--safe-top))` }}
      />

      {/* Single clean headline scrolls naturally beneath the fixed bar with zero duplication */}
      {!compactOnly && (
        <div
          className={`relative z-10 mx-auto max-w-4xl px-4 transition-opacity duration-200 sm:px-6 ${
            centered ? 'pb-4 pt-3 text-center' : 'pb-4 pt-1'
          } ${!centered && collapsed ? 'opacity-0' : 'opacity-100'}`}
        >
          <h1
            className={`text-balance font-display text-[28px] font-semibold leading-tight tracking-tight sm:text-[32px] ${titleColorClass}`}
          >
            {title}
          </h1>
          {subtitle && (
            <p className={`mt-1 text-[14px] leading-snug tabular-nums ${subtitleColorClass}`}>
              {subtitle}
            </p>
          )}
        </div>
      )}
    </>
  );
}
