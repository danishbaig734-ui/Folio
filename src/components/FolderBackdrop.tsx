import { memo } from 'react';

interface FolderBackdropProps {
  isDarkMode?: boolean;
  now?: Date;
}

/**
 * Fixed plum background with two soft overlapping top shapes for the Home (folder) screen.
 * Uses the compressed WebP asset with object-cover object-top so it fills every viewport
 * without stretching while keeping the top shapes cleanly framed.
 */
export const FolderBackdrop = memo(function FolderBackdrop(_props: FolderBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none bg-[#160f16]"
      style={{ contain: 'strict' }}
    >
      <img
        src="/assets/aistudio/folder-wall.webp"
        alt=""
        draggable={false}
        className="h-full w-full object-cover object-top"
      />
    </div>
  );
});
