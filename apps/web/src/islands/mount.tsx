import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../api';
import { Dialogs, openDialog } from './Dialogs';

declare global {
  interface Window { HL_UI: { pair: (o: DialogOpts) => void; invite: (o: DialogOpts) => void } }
}
export type DialogOpts = { farmId: string; onDone: (msg: string) => void };

/* React parts that live inside the HerdLink screens */
export function mountIslands() {
  const el = document.createElement('div');
  el.id = 'hl-islands';
  document.body.appendChild(el);
  createRoot(el).render(<QueryClientProvider client={queryClient}><Dialogs /></QueryClientProvider>);
  window.HL_UI = { pair: (o) => openDialog({ kind: 'pair', ...o }), invite: (o) => openDialog({ kind: 'invite', ...o }) };
}
