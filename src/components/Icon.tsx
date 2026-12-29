interface IconProps {
  name: string;
  filled?: boolean;
  size?: number;
  className?: string;
}

/**
 * Material Symbols Rounded icon wrapper.
 * Uses outlined weight by default and filled style for active/selected states.
 */
export function Icon({ name, filled = false, size = 24, className = '' }: IconProps) {
  return (
    <span
      aria-hidden="true"
      className={`material-symbols-rounded inline-flex shrink-0 select-none items-center justify-center ${filled ? 'icon-filled' : ''} ${className}`}
      style={{ fontSize: `${size}px`, width: `${size}px`, height: `${size}px` }}
    >
      {name}
    </span>
  );
}
