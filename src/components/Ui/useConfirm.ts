import { createContext, useContext, type ReactNode } from 'react';

export interface ConfirmOptions {
  title?: ReactNode;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  /** Red confirm button unless false. */
  danger?: boolean;
}

/** Ask a yes/no question; resolves true when confirmed. */
export type ConfirmFn = (message: ReactNode, options?: ConfirmOptions) => Promise<boolean>;

export const ConfirmContext = createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within a ConfirmProvider');
  return ctx;
}
