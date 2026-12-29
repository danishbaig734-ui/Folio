import { type PointerEvent } from 'react';

/**
 * Spawns a subtle Material ripple wave originating at the pointer press coordinate.
 * Attach `onPointerDown={triggerRipple}` to any element with class `md-ripple-container`.
 */
export function triggerRipple(event: PointerEvent<HTMLElement>): void {
  if (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  const target = event.currentTarget;
  const rect = target.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const wave = document.createElement('span');
  wave.className = 'md-ripple-wave';
  wave.style.width = `${size}px`;
  wave.style.height = `${size}px`;
  wave.style.left = `${event.clientX - rect.left - size / 2}px`;
  wave.style.top = `${event.clientY - rect.top - size / 2}px`;
  target.appendChild(wave);

  window.setTimeout(() => {
    wave.remove();
  }, 520);
}
