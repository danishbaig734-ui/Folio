import { Icon } from './Icon';
import { triggerRipple } from './Ripple';

interface LoginScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  errorMessage: string | null;
}

export function LoginScreen({ onSignIn, isSigningIn, errorMessage }: LoginScreenProps) {
  return (
    <div
      className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--md-surface)] px-6 py-12 text-[var(--md-on-surface)]"
      style={{
        paddingTop: 'calc(32px + var(--safe-top))',
        paddingBottom: 'calc(32px + var(--safe-bottom))',
      }}
    >
      <div className="animate-md-fade w-full max-w-sm rounded-[28px] bg-[var(--md-surface-container-low)] p-8 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
          <Icon name="style" filled size={32} />
        </div>

        <h1 className="mt-6 text-[28px] font-semibold leading-tight tracking-tight text-[var(--md-on-surface)]">
          Folio
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-[var(--md-on-surface-variant)]">
          Calm, focused flashcards organized into folders and decks.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-2 rounded-2xl bg-[var(--md-error-container)] px-4 py-3 text-left text-[13px] leading-snug text-[var(--md-on-error-container)]"
          >
            <Icon name="error" size={18} className="mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onSignIn}
          onPointerDown={triggerRipple}
          disabled={isSigningIn}
          className="md-ripple-container mt-8 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-3 rounded-full bg-[var(--md-primary)] px-6 text-[15px] font-semibold text-[var(--md-on-primary)] transition-transform duration-150 hover:opacity-95 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <GoogleMark />
          <span>{isSigningIn ? 'Signing in…' : 'Sign in with Google'}</span>
        </button>

        <p className="mt-6 text-[12px] leading-relaxed text-[var(--md-on-surface-variant)]">
          Your folders, decks, and flashcards stay privately synced to your Google account.
        </p>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--md-surface-container-lowest)]">
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
        <path
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          fill="#4285F4"
        />
        <path
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          fill="#34A853"
        />
        <path
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          fill="#FBBC05"
        />
        <path
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          fill="#EA4335"
        />
      </svg>
    </span>
  );
}
