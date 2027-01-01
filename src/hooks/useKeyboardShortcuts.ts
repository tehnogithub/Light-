import { useEffect, useRef } from 'react';

export function useKeyboardShortcuts(params: {
  hasSelected: boolean;
  togglePower: () => void;
  stepBrightness: (delta: number) => void;
}) {
  const keyActionsRef = useRef(params);
  keyActionsRef.current = params;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!keyActionsRef.current.hasSelected) return;

      if (e.code === 'Space') {
        if (target?.closest('button, a, [role="button"], [role="switch"]')) return;
        e.preventDefault();
        keyActionsRef.current.togglePower();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        keyActionsRef.current.stepBrightness(5);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        keyActionsRef.current.stepBrightness(-5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
