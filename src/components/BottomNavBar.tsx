import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

export type NavTab = 'home' | 'study' | 'special' | 'settings';

interface BottomNavBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: string }> = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'study', label: 'Study', icon: 'style' },
  { id: 'special', label: 'Special', icon: 'extension' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export function BottomNavBar({ activeTab, onSelectTab }: BottomNavBarProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-30 bg-[var(--md-surface-container)]/95 backdrop-blur-md"
      style={{
        paddingBottom: 'var(--safe-bottom)',
        borderTop: '1px solid var(--md-outline-variant)',
      }}
    >
      <div className="mx-auto grid h-[76px] max-w-4xl grid-cols-4 items-center px-1.5 sm:px-2">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              onPointerDown={triggerRipple}
              aria-current={isActive ? 'page' : undefined}
              className="md-ripple-container group flex min-h-[56px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl transition-colors"
            >
              <span
                className={`inline-flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 sm:w-16 ${
                  isActive
                    ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                    : 'bg-transparent text-[var(--md-on-surface-variant)] group-hover:bg-[var(--md-surface-container-high)]'
                }`}
              >
                <Icon name={item.icon} filled={isActive} size={22} />
              </span>
              <span
                className={`text-[12px] leading-none tracking-[0.01em] transition-colors ${
                  isActive
                    ? 'font-semibold text-[var(--md-on-surface)]'
                    : 'font-medium text-[var(--md-on-surface-variant)]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
