import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export interface ConfirmOptions {
  title?: ReactNode;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  /** Red confirm button unless false. */
  danger?: boolean;
}

/** Ask a yes/no question; resolves true when confirmed. */
export type ConfirmFn = (message: ReactNode, options?: ConfirmOptions) => Promise<boolean>;

interface OpenDialog extends ConfirmOptions {
  message: ReactNode;
  resolve: (result: boolean) => void;
}

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

  const confirm = useCallback<ConfirmFn>((message, options = {}) => {
    return new Promise<boolean>((resolve) => {
      setDialog({ message, resolve, ...options });
    });
  }, []);

  const handle = (result: boolean) => {
    dialog?.resolve(result);
    setDialog(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-[1200] flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4"
          role="alertdialog"
          aria-modal="true"
          onKeyDown={(e) => e.key === 'Escape' && handle(false)}
        >
          <div className="w-full rounded-t-2xl bg-white p-6 shadow-2xl sm:max-w-sm sm:rounded-2xl">
            {dialog.title && <h3 className="mb-2 text-base font-semibold text-slate-900">{dialog.title}</h3>}
            <p className="mb-6 text-sm text-slate-600">{dialog.message}</p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => handle(false)}
                className="h-10 rounded-lg bg-white px-4 text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
              >
                {dialog.cancelLabel || 'Cancel'}
              </button>
              <button
                autoFocus
                onClick={() => handle(true)}
                className={`h-10 rounded-lg px-4 text-sm font-medium text-white ${dialog.danger === false ? 'bg-brand-600 hover:bg-brand-700' : 'bg-rose-600 hover:bg-rose-700'}`}
              >
                {dialog.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within a ConfirmProvider');
  return ctx;
}
