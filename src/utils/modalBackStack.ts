import { useCallback, useEffect, useRef } from 'react';

export type ModalBackHandler = () => boolean | void;

interface StackEntry {
  id: number;
  handler: ModalBackHandler;
}

const handlerStack: StackEntry[] = [];
let nextEntryId = 1;

function attachGlobalDispatcher(): void {
  if (typeof window === 'undefined') return;
  const win = window as unknown as {
    __MEMOSTUDIO_HANDLE_BACK__?: () => boolean;
  };
  win.__MEMOSTUDIO_HANDLE_BACK__ = dispatchModalBack;
}

attachGlobalDispatcher();

export function dispatchModalBack(): boolean {
  for (let i = handlerStack.length - 1; i >= 0; i--) {
    const entry = handlerStack[i];
    try {
      const handled = entry.handler();
      if (handled !== false) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

export function registerModalBackHandler(handler: ModalBackHandler): () => void {
  attachGlobalDispatcher();
  const id = nextEntryId++;
  handlerStack.push({ id, handler });
  return () => {
    const idx = handlerStack.findIndex((item) => item.id === id);
    if (idx !== -1) {
      handlerStack.splice(idx, 1);
    }
  };
}

export function useBackButtonHandler(active: boolean, handler: ModalBackHandler): void {
  const handlerRef = useRef<ModalBackHandler>(handler);
  handlerRef.current = handler;

  const stableHandler = useCallback<ModalBackHandler>(() => {
    return handlerRef.current();
  }, []);

  useEffect(() => {
    if (!active) return;
    return registerModalBackHandler(stableHandler);
  }, [active, stableHandler]);
}
