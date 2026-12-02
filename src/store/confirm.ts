import { create } from 'zustand';

export interface ConfirmOptions { title: string; message?: string; confirmLabel?: string; tone?: 'danger' | 'default' }
interface ConfirmState { open: boolean; opts: ConfirmOptions | null; resolve: ((v: boolean) => void) | null; close: (v: boolean) => void }

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  open: false, opts: null, resolve: null,
  close: (v) => { get().resolve?.(v); set({ open: false, resolve: null }); },
}));

export const confirm = (opts: ConfirmOptions) =>
  new Promise<boolean>((resolve) => useConfirmStore.setState({ open: true, opts, resolve }));
