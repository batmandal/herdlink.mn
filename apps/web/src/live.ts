import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { LiveMsg } from '@herdlink/shared';
import { useUi, type OverviewRes } from './api';

/** One WebSocket per open farm. Live values go straight into the overview cache, so every screen updates. */
export function useLive(farmId: string) {
  const qc = useQueryClient();
  const setOnline = useUi((s) => s.setOnline);
  useEffect(() => {
    if (!farmId) return;
    let ws: WebSocket | null = null, stop = false, tries = 0;
    let ping: ReturnType<typeof setInterval> | undefined, retry: ReturnType<typeof setTimeout> | undefined;
    const key = ['overview', farmId];

    const connect = () => {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/farms/${farmId}/live`);
      ws.onopen = () => {
        tries = 0; setOnline(true);
        qc.invalidateQueries({ queryKey: key }); // catch up on whatever happened while we were away
        ping = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send('ping'), 30_000);
      };
      ws.onmessage = (e) => {
        if (e.data === 'pong') return;
        const msg = JSON.parse(e.data as string) as LiveMsg;
        if (msg.t === 'state') qc.setQueryData<OverviewRes>(key, (o) => o && { ...o, state: msg.state, gatewaySeen: msg.gatewaySeen });
        else if (msg.t === 'alerts') qc.invalidateQueries({ queryKey: key });
        else if (msg.t === 'command') qc.setQueryData<OverviewRes>(key, (o) => {
          if (!o) return o;
          const rest = o.pending.filter((c) => c.id !== msg.command.id);
          const live = msg.command.status === 'queued' || msg.command.status === 'sent';
          return { ...o, pending: live ? [...rest, msg.command] : rest };
        });
      };
      ws.onclose = () => {
        clearInterval(ping);
        if (stop) return;
        setOnline(false);
        retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** tries++));
      };
    };
    connect();
    const onOnline = () => { if (ws?.readyState !== WebSocket.OPEN) { clearTimeout(retry); tries = 0; connect(); } };
    addEventListener('online', onOnline);
    return () => { stop = true; clearInterval(ping); clearTimeout(retry); removeEventListener('online', onOnline); ws?.close(); };
  }, [farmId, qc, setOnline]);
}
