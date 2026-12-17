/* HerdLink platform for module pages: loaded right after window.HL_DATA, before the page's own script.
 *
 *   HLM.real            true when the page runs inside the signed-in app (false: standalone prototype with sample data)
 *   HLM.farmId, HLM.role ('owner'|'helper'), HLM.user, HLM.heads {sheep, goat, cattle, horse, camel}
 *   HLM.items(kind?)    the farmer's set-up for this module: [{id, kind, data, updatedAt}]
 *   HLM.item(id)
 *   HLM.save(kind, id, data)  → Promise<item>   create or replace (id: [A-Za-z0-9_-]{1,40}; HLM.newId('t') makes one)
 *   HLM.remove(id)            → Promise          (owner only on the server)
 *   HLM.logs(kind?, item?)    journal, newest first: [{id, kind, item, ts, data, by}]
 *   HLM.log(kind, data, {item, ts}) → Promise<log>
 *   HLM.unlog(id)             → Promise
 *   HLM.sensor(key)     {v, ts, h:[[bucket, avg, min, max]…]} or null, key like 'water.level:t1'
 *   HLM.value(key, maxAgeMs=30min)  latest value if fresh, else null
 *   HLM.sensors(prefix) keys starting with prefix
 *   HLM.gateway         time of the newest sensor value of this module, or null (never connected)
 *   HLM.reload(full)    → Promise, fetches the store again (full=false: sensors, gateway and journal only; done every minute)
 *   HLM.on(fn)          called after every change (save/remove/log/unlog/reload)
 * Errors reject with a message for the farmer (Mongolian). */
(function () {
  'use strict';
  const D = window.HL_DATA || null;
  const real = !!(D && D.farmId && D.store);
  const S = real ? D.store : { module: '', items: [], logs: [], sensors: {}, gateway: null };
  const subs = [];
  const fire = () => { subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); try { parent.postMessage({ hl: 'mod-changed', module: S.module }, '*'); } catch (e) { /* standalone */ } };
  async function api(path, method, body) {
    if (!real) return Promise.reject(new Error('Платформгүй горим'));
    let r;
    try {
      r = await fetch('/api/farms/' + D.farmId + '/mod/' + S.module + path, {
        method: method || 'GET', credentials: 'same-origin',
        headers: method && method !== 'GET' ? { 'content-type': 'application/json' } : undefined,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) { throw new Error('Сүлжээнд холбогдож чадсангүй. Интернэтээ шалгана уу.'); }
    if (r.status === 401) { try { parent.location.replace('/login'); } catch (e) { /* */ } throw new Error('Нэвтрэх шаардлагатай'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status === 403 ? 'Энэ үйлдлийг зөвхөн эзэмшигч хийнэ' : d.error || 'Хадгалж чадсангүй (' + r.status + ')');
    return d;
  }
  let seq = 0;
  const HLM = window.HLM = {
    real, module: S.module,
    farmId: real ? D.farmId : null, farmName: real ? D.farmName : '', role: real ? D.role : 'owner', user: real ? D.user : '',
    heads: (real && D.heads) || {},
    get gateway() { return S.gateway; },
    newId(p) { return (p || 'x') + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5); },
    items(kind) { return S.items.filter((i) => !kind || i.kind === kind); },
    item(id) { return S.items.find((i) => i.id === id) || null; },
    async save(kind, id, data) {
      const it = await api('/items/' + encodeURIComponent(id), 'PUT', { kind, data });
      const k = S.items.findIndex((i) => i.id === id);
      if (k >= 0) S.items[k] = it; else S.items.push(it);
      fire(); return it;
    },
    async remove(id) {
      await api('/items/' + encodeURIComponent(id), 'DELETE');
      S.items = S.items.filter((i) => i.id !== id); fire();
    },
    logs(kind, item) { return S.logs.filter((l) => (!kind || l.kind === kind) && (item === undefined || l.item === item)); },
    async log(kind, data, o) {
      o = o || {};
      const l = await api('/logs', 'POST', { kind, data: data || {}, item: o.item || null, ts: o.ts });
      S.logs.unshift(l); S.logs.sort((a, b) => b.ts - a.ts); fire(); return l;
    },
    async unlog(id) { await api('/logs/' + encodeURIComponent(id), 'DELETE'); S.logs = S.logs.filter((l) => l.id !== id); fire(); },
    sensor(key) { return S.sensors[key] || null; },
    value(key, maxAge) { const s = S.sensors[key]; return s && Date.now() - s.ts <= (maxAge || 30 * 60_000) ? s.v : null; },
    sensors(prefix) { return Object.keys(S.sensors).filter((k) => k.startsWith(prefix || '')); },
    /** full: items too (default); the minute refresh only brings sensors, gateway time and the journal */
    async reload(full) {
      const d = await api(S.module === 'env' ? '?hours=168' : '');
      S.sensors = d.sensors; S.gateway = d.gateway; S.logs = d.logs; if (full !== false) S.items = d.items;
      subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
    },
    on(fn) { subs.push(fn); },
  };
  // keep sensor values current while the page is open
  if (real) setInterval(() => { if (!document.hidden) HLM.reload(false).catch(() => {}); }, 60_000);
})();
