import React from 'react';
import { FolderSwatch, TabLane } from '../types/memo';

interface FolderTabShellProps {
  memoNumber: string;
  tabLane: TabLane;
  swatch: FolderSwatch;
  isActive?: boolean;
  onTabClick?: (e: React.MouseEvent) => void;
  children: React.ReactNode;
  className?: string;
}

const LANE_RATIOS: Record<TabLane, { left: number; right: number }> = {
  0: { left: 0.05, right: 0.95 },
  1: { left: 0.38, right: 0.62 },
  2: { left: 0.62, right: 0.38 },
  3: { left: 0.92, right: 0.08 },
};

export function FolderTabShell({
  memoNumber,
  tabLane,
  swatch,
  isActive = false,
  onTabClick,
  children,
  className = '',
}: FolderTabShellProps) {
  const ratio = LANE_RATIOS[tabLane] ?? LANE_RATIOS[1];

  return (
    <div
      className={`relative ${
        isActive ? 'folder-silhouette-shadow-active' : 'folder-silhouette-shadow'
      } ${className}`}
    >
      {/* Protruding Folder Tab Strip with Concave Fillets */}
      <div className="flex items-end w-full h-[28px] select-none pointer-events-none">
        <div
          style={{ flexGrow: ratio.left }}
          className="min-w-[18px] h-full shrink"
        />
        <button
          type="button"
          onClick={onTabClick}
          className="pointer-events-auto group flex items-end h-[28px] -mb-[1px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#211A1D]/50 rounded-t-xl cursor-pointer"
          aria-label={`Select ${memoNumber}`}
        >
          {/* Left Concave-to-Convex Shoulder */}
          <svg
            width="18"
            height="28"
            viewBox="0 0 18 28"
            fill="none"
            aria-hidden="true"
            className="shrink-0 block"
          >
            <path
              d="M 0 28 C 6 28, 8 22, 9 14 C 10 6, 12 0, 18 0 L 18 28 Z"
              fill={swatch.bg}
            />
          </svg>

          {/* Flat Tab Top Body */}
          <span
            style={{
              backgroundColor: swatch.bg,
              color: swatch.inkMuted,
            }}
            className="h-[28px] px-2.5 flex items-center justify-center font-mono text-[11px] font-medium tracking-[0.06em] uppercase whitespace-nowrap shrink-0"
          >
            {memoNumber}
          </span>

          {/* Right Convex-to-Concave Shoulder */}
          <svg
            width="18"
            height="28"
            viewBox="0 0 18 28"
            fill="none"
            aria-hidden="true"
            className="shrink-0 block"
          >
            <path
              d="M 0 0 C 6 0, 8 6, 9 14 C 10 22, 12 28, 18 28 L 0 28 Z"
              fill={swatch.bg}
            />
          </svg>
        </button>
        <div
          style={{ flexGrow: ratio.right }}
          className="min-w-[18px] h-full shrink"
        />
      </div>

      {/* Main Folder Body */}
      <div
        style={{
          backgroundColor: swatch.bg,
          color: swatch.inkPrimary,
        }}
        className="rounded-[20px] w-full overflow-hidden transition-colors duration-150"
      >
        {children}
      </div>
    </div>
  );
}
