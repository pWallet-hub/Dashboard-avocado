import { createContext, useContext, type ReactNode } from 'react';

/** Show a toast; returns its id. duration is in ms (default 4000). */
type ShowToast = (message: ReactNode, duration?: number) => number;

export interface ToastApi {
  success: ShowToast;
  error: ShowToast;
  info: ShowToast;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}
