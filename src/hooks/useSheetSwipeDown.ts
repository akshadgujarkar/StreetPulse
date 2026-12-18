'use client';

import { useRef, type PointerEvent } from 'react';

export function useSheetSwipeDown(onDismiss: () => void) {
  const startY = useRef<number | null>(null);

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') return;
      startY.current = event.clientY;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (startY.current === null) return;
      const distance = event.clientY - startY.current;
      startY.current = null;
      if (distance >= 72) onDismiss();
    },
  };
}
