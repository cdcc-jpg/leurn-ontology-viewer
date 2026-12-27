/**
 * Priory Docked Structural Sash (ResizeHandle).
 * Renders an unmistakable 6px structural sash with a centered 5-tick grip bar,
 * extended hit rail, hover/drag accent spine, keyboard support, live size readout,
 * and double-click / Enter reset.
 */

import React, { useState, useRef, useCallback } from 'react';

export interface ResizeHandleProps {
  direction: 'horizontal' | 'vertical'; // horizontal = vertical sash resizing width; vertical = horizontal sash resizing height
  onResize: (delta: number) => void;
  onReset?: () => void;
  onDragStart?: () => void;
  currentSizeLabel?: string;
  dataResizeHandle?: string;
  ariaLabel?: string;
  className?: string;
  tooltip?: string;
  testId?: string;
}

export const ResizeHandle: React.FC<ResizeHandleProps> = ({
  direction,
  onResize,
  onReset,
  onDragStart,
  currentSizeLabel,
  dataResizeHandle,
  ariaLabel,
  className = '',
  tooltip = 'Drag to resize • Double-click to reset',
  testId,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const startPosRef = useRef<number>(0);
  const onResizeRef = useRef(onResize);
  onResizeRef.current = onResize;
  const onDragStartRef = useRef(onDragStart);
  onDragStartRef.current = onDragStart;

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
      onDragStartRef.current?.();
      startPosRef.current = direction === 'horizontal' ? e.clientX : e.clientY;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const currentPos = direction === 'horizontal' ? moveEvent.clientX : moveEvent.clientY;
        const delta = currentPos - startPosRef.current;
        startPosRef.current = currentPos;
        onResizeRef.current(delta);
      };

      const handleMouseUp = () => {
        setIsDragging(false);
        if (typeof window !== 'undefined') {
          window.removeEventListener('mousemove', handleMouseMove);
          window.removeEventListener('mouseup', handleMouseUp, { capture: true });
        }
        if (typeof document !== 'undefined' && document.body) {
          document.body.style.userSelect = '';
          document.body.style.cursor = '';
        }
      };

      if (typeof document !== 'undefined' && document.body) {
        document.body.style.userSelect = 'none';
        document.body.style.cursor = direction === 'horizontal' ? 'col-resize' : 'row-resize';
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp, { capture: true });
      }
    },
    [direction]
  );

  const isHorizontal = direction === 'horizontal';

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 48 : 16;
      if (isHorizontal) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onResizeRef.current(-step);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onResizeRef.current(step);
        }
      } else {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          onResizeRef.current(-step);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          onResizeRef.current(step);
        }
      }
      if (e.key === 'Enter' && onReset) {
        e.preventDefault();
        onReset();
      }
    },
    [isHorizontal, onReset]
  );

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={isHorizontal ? 'vertical' : 'horizontal'}
      aria-label={ariaLabel ?? (isHorizontal ? 'Resize panel horizontally' : 'Resize panel vertically')}
      data-testid={testId}
      data-resize-handle={dataResizeHandle}
      data-dragging={isDragging ? 'true' : undefined}
      title={tooltip}
      onMouseDown={handleMouseDown}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      className={`wb-sash relative group shrink-0 select-none flex items-center justify-center rounded-none ${
        isDragging ? 'z-30' : 'z-20'
      } ${isHorizontal ? 'w-[6px] h-full wb-sash-h' : 'h-[6px] w-full wb-sash-v'} ${className}`}
    >
      {/* Extended Interactive Hit Rail */}
      <div
        className={`absolute rounded-none transition-colors ${
          isHorizontal
            ? 'inset-y-0 -left-[3px] -right-[3px] cursor-col-resize'
            : 'inset-x-0 -top-[3px] -bottom-[3px] cursor-row-resize'
        }`}
      />

      {/* Full-Span Accent Spine on Hover / Drag */}
      <div
        className={`pointer-events-none absolute rounded-none transition-colors ${
          isHorizontal
            ? `inset-y-0 left-1/2 -translate-x-1/2 ${
                isDragging
                  ? 'w-[2px] bg-accent'
                  : 'w-[1px] bg-transparent group-hover:w-[2px] group-hover:bg-accent group-focus-visible:w-[2px] group-focus-visible:bg-accent'
              }`
            : `inset-x-0 top-1/2 -translate-y-1/2 ${
                isDragging
                  ? 'h-[2px] bg-accent'
                  : 'h-[1px] bg-transparent group-hover:h-[2px] group-hover:bg-accent group-focus-visible:h-[2px] group-focus-visible:bg-accent'
              }`
        }`}
      />

      {/* Centered 5-Tick Grip Bar (Pill-Free) */}
      <div
        className={`pointer-events-none relative z-10 flex items-center justify-center gap-[3px] rounded-none ${
          isHorizontal ? 'flex-col w-[2px] h-[28px]' : 'flex-row h-[2px] w-[28px]'
        }`}
      >
        {[0, 1, 2, 3, 4].map((tick) => (
          <span
            key={tick}
            className={`w-[2px] h-[2px] rounded-none shrink-0 ${
              isDragging ? 'bg-accent' : 'bg-strong group-hover:bg-accent'
            }`}
          />
        ))}
      </div>

      {/* Live Drag Readout */}
      {isDragging && currentSizeLabel && (
        <span
          className={`pointer-events-none absolute z-30 px-1 py-0 text-[10px] tabular-nums bg-accent text-accent-text rounded-[2px] whitespace-nowrap ${
            isHorizontal ? 'top-2 left-2.5' : 'top-2 left-1/2 -translate-x-1/2'
          }`}
        >
          {currentSizeLabel}
        </span>
      )}
    </div>
  );
};
