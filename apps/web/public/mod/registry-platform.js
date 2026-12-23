/* HerdLink platform for the registry page: saves to the farm's registry (API) and connects RFID readers.
 *
 * Readers: ISO 11784/11785 FDX-B/HDX ear tags (15-digit EID) and UHF EPC Gen2 tags (24/32 hex):
 *  - keyboard mode (HID): Bluetooth or USB readers set to "keyboard" type the number + Enter. Recognised anywhere on the
 *    page by the typing speed, no setup.
 *  - USB serial: readers with a USB/serial cable (Chrome or Edge on a computer, Web Serial). Connected once, reconnected
 *    by itself afterwards.
 *  - fixed reader at the pen entrance, through the farm's gateway (/api/ingest "rfid"): used by the count.
 * Every read goes to the same place: a count that is running, the form that is open, or else the animal is looked up.
 */
(function () {
  'use strict';
  const D = window.HL_DATA;
  if (!D || !D.farmId || !window.HL) return; // opened without the platform: the page stays a prototype
  const farmId = D.farmId;
  const { S, ALL, IDX, openAnimal, newForm } = window.HL;
  const $ = (s, r = document) => r.querySelector(s);
  const SPN = { sheep: 'хонь', goat: 'ямаа', cattle: 'үхэр', horse: 'адуу', camel: 'тэмээ' };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------- EID parsing (same rules as @herdlink/shared parseEid) ---------- */
  function parseEid(raw) {
    const s = String(raw), h = s.trim().replace(/^EPC[:\s]*/i, '').replace(/[\s_-]/g, '');
    const fdxPadded = (d) => d.length > 15 && /^0+$/.test(d.slice(0, d.length - 15)) && !d.slice(-15).startsWith('000');
    if (/^(?:[0-9A-Fa-f]{24}|[0-9A-Fa-f]{32})$/.test(h)) return /^\d+$/.test(h) && fdxPadded(h) ? h.slice(-15) : h.toUpperCase();
    for (const g of s.match(/\d[\d _-]*\d/g) || []) {
      const d = g.replace(/[ _-]/g, '');
      if (d.length === 15 && !/^0+$/.test(d)) return d; // all zeros: a reader glitch, not a tag
      if (fdxPadded(d)) return d.slice(-15);
    }
    return null;
  }

  /* ---------- API ---------- */
  async function api(path, method = 'GET', body) {
    let r;
    try {
      r = await fetch('/api/farms/' + farmId + path, {
        method, credentials: 'same-origin',
        headers: method === 'GET' ? undefined : { 'content-type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(body || {}),
      });
    } catch (e) { throw new Error('Сүлжээнд холбогдож чадсангүй. Интернэтээ шалгана уу.'); }
    if (r.status === 401) { parent.location.replace('/login'); throw new Error('Нэвтрэх шаардлагатай'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Хадгалж чадсангүй (' + r.status + ')');
    return d;
  }
  // srcdoc frames report origin "null"; the parent checks the source window instead
  const notify = () => { try { parent.postMessage({ hl: 'registry-changed' }, '*'); } catch (e) { /* ignore */ } };

  function formBody(f) {
    const sexOut = f.sex === 'F' ? 'эм' : 'эр';
    if (f.mode === 'edit') {
      const a = f.a, b = { breed: f.breed || null, color: f.color || null, note: f.mark || null, sex: sexOut, castrated: f.sex === 'C' };
      if (f.eid && f.eid !== a.eid) b.eid = f.eid;
      return b;
    }
    const bd = new Date(f.bdate + 'T09:00');
    return {
      tag: f.tag, species: SPN[f.sp], sex: sexOut, castrated: f.sex === 'C', eid: f.eid || null,
      birthDate: +bd, birthYear: bd.getFullYear(), breed: f.breed || null, color: f.color || null, note: f.mark || null,
      damId: f.origin === 'born' && f.dam ? f.dam.hlId : null, sireId: f.origin === 'born' && f.sire ? f.sire.hlId : null,
      origin: f.origin === 'born' ? 'Манайд төрсөн' : 'Худалдаж авсан, ' + (f.seller || ''),
    };
  }
  const HLP = window.HLP = {
    parseEid,
    async saveForm(f) {
      if (!SPN[f.sp]) throw new Error('Энэ төрөл зүйлийг бүртгэх боломжгүй');
      const rec = f.mode === 'edit'
        ? await api('/animals/' + f.a.hlId, 'PATCH', formBody(f))
        : await api('/animals', 'POST', formBody(f));
      notify(); return rec;
    },
    async exit(a, x) { const r = await api('/animals/' + a.hlId, 'PATCH', x); notify(); return r; },
    async restore(a) { const r = await api('/animals/' + a.hlId, 'PATCH', { exitAt: null }); notify(); return r; },
    scanForm(btn) { waitScan(btn, 'form'); },
  };

  /* ---------- reads: one place for every reader ---------- */
  const byEid = () => new Map(ALL.filter((a) => a.eid).map((a) => [a.eid, a]));
  const recent = new Map(); let waiting = null; // eid → last time it was taken
  const reader = { kind: null, name: '', port: null, lastEid: '', lastAt: 0 }; // kind: 'serial' | 'hid'
  function onRead(raw, via) {
    const eid = parseEid(raw);
    if (!eid) return;
    const now = Date.now();
    // readers repeat a tag while it is in range (UHF many times a second, and several tags at once): take each one once per 3 s
    if (now - (recent.get(eid) || 0) < 3000) { recent.set(eid, now); return; }
    recent.set(eid, now); if (recent.size > 500) recent.clear();
    reader.lastEid = eid; reader.lastAt = now;
    if (via === 'hid' && !reader.kind) reader.kind = 'hid';
    renderChip(); renderReaderModal();
    if (RC.session) { countRead(eid); return; }
    if (S.form && S.stack[S.stack.length - 1].p === 'form') { formRead(eid); return; }
    findRead(eid);
  }
  function formRead(eid) {
    const f = S.form, owner = byEid().get(eid);
    if (owner && !(f.mode === 'edit' && owner === f.a)) { toast(`Энэ RFID ${owner.tag}-д бүртгэлтэй байна`); return; }
    if (typeof readForm === 'function') readForm();
    f.eid = eid; f.err.eid = null; stopWait(); renderForm(); toast('RFID уншигдлаа: ' + fE(eid));
  }
  function findRead(eid) {
    stopWait();
    const a = byEid().get(eid);
    if (a) { openAnimal(a); toast(`${a.tag} олдлоо`); return; }
    newForm(null); S.form.eid = eid; renderForm();
    toast('Бүртгэлгүй ээмэг: шинээр бүртгэнэ үү');
  }
  // "Уншуулах" / "RFID" buttons: wait for the next read
  function waitScan(btn, mode) {
    stopWait();
    const txt = btn.innerHTML;
    btn.classList.add('listen'); btn.innerHTML = '<i></i><span>Уншуулна уу…</span>';
    if (!reader.kind) toast('Уншигчийг гар (keyboard) горимоор холбох эсвэл Уншигч товчоор холбоно уу');
    waiting = { btn, txt, mode, t: setTimeout(stopWait, 30000) };
  }
  function stopWait() { if (!waiting) return; clearTimeout(waiting.t); if (waiting.btn.isConnected) { waiting.btn.classList.remove('listen'); waiting.btn.innerHTML = waiting.txt; waiting.btn.disabled = false; } waiting = null; }
  $('#sRfid').onclick = () => waitScan($('#sRfid'), 'find');
  // QR labels are not printed by the platform yet
  const qr = $('#sQr'); if (qr) qr.hidden = true;

  /* ---------- keyboard-mode readers: a chip number typed within a fraction of a second, then Enter ---------- */
  function hid(doc) {
    let buf = '', t0 = 0, tl = 0, target = null;
    doc.addEventListener('keydown', (e) => {
      const now = performance.now();
      if (e.key === 'Enter' || e.key === 'Tab') {
        const chars = buf.replace(/[ _-]/g, '');
        if (chars.length >= 15 && now - t0 < 1500 && parseEid(buf)) {
          e.preventDefault(); e.stopPropagation();
          // the digits went into whatever input had focus: take them out again
          if (target && 'value' in target && target.value.endsWith(buf)) { target.value = target.value.slice(0, -buf.length); target.dispatchEvent(new Event('input', { bubbles: true })); }
          onRead(buf, 'hid');
        }
        buf = ''; return;
      }
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
      const ok = /[\dA-Fa-f _-]/.test(e.key);
      if (!ok || now - tl > 80) { buf = ''; t0 = now; target = e.target; }
      if (ok) { if (!buf) { t0 = now; target = e.target; } buf += e.key; }
      tl = now;
    }, true);
  }
  hid(document);
  try { // the reader may type while the focus is outside the module (header, rail)
    if (parent !== window && parent.document) hid(parent.document);
  } catch (e) { /* not the same origin */ }

  /* ---------- USB serial readers (Web Serial) ---------- */
  const SERIAL = 'serial' in navigator;
  let baud = +(localStorage.getItem('hl-rfid-baud') || 9600);
  async function openSerial(port) {
    try {
      await port.open({ baudRate: baud });
    } catch (e) { if (!/already open/i.test(e.message)) throw e; }
    reader.kind = 'serial'; reader.port = port;
    const info = port.getInfo ? port.getInfo() : {};
    reader.name = info.usbVendorId ? `USB ${info.usbVendorId.toString(16).padStart(4, '0')}:${(info.usbProductId || 0).toString(16).padStart(4, '0')}` : 'USB уншигч';
    renderChip(); renderReaderModal();
    const dec = new TextDecoderStream(), done = port.readable.pipeTo(dec.writable).catch(() => {});
    const rd = dec.readable.getReader();
    let buf = '', idle;
    try {
      for (;;) {
        const { value, done: end } = await rd.read();
        if (end) break;
        buf += value;
        const lines = buf.split(/[\r\n]+/); buf = lines.pop();
        lines.forEach((l) => l.trim() && onRead(l, 'serial'));
        clearTimeout(idle); // readers without a line ending: take the buffer after a short pause
        idle = setTimeout(() => { if (parseEid(buf)) { onRead(buf, 'serial'); buf = ''; } }, 250);
        if (buf.length > 200) buf = buf.slice(-60);
      }
    } catch (e) { /* unplugged */ }
    rd.releaseLock(); await done;
    try { await port.close(); } catch (e) { /* closed */ }
    if (reader.port === port) { reader.kind = null; reader.port = null; renderChip(); renderReaderModal(); toast('USB уншигч салгагдлаа'); }
  }
  async function connectSerial() {
    try { const port = await navigator.serial.requestPort(); openSerial(port).catch((e) => toast('Уншигчийг нээж чадсангүй: ' + e.message)); }
    catch (e) { if (e.name !== 'NotFoundError') toast('Уншигч холбогдсонгүй: ' + e.message); }
  }
  if (SERIAL) {
    navigator.serial.getPorts().then((ps) => { if (ps[0]) openSerial(ps[0]).catch(() => {}); });
    navigator.serial.addEventListener('connect', (e) => { if (!reader.port) openSerial(e.target).catch(() => {}); });
  }

  /* ---------- reader chip + dialog (in the RFID count card) ---------- */
  const css = document.createElement('style');
  css.textContent = `
.rdr{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--line,rgba(0,0,0,.12));background:var(--surface,#fff);color:var(--ink,#1E2420);border-radius:999px;padding:7px 12px;font:600 13px/1 inherit;cursor:pointer;white-space:nowrap}
.rdr i{width:8px;height:8px;border-radius:50%;background:#A3A9A5}.rdr.on i{background:#2F9E5B;box-shadow:0 0 0 3px rgba(47,158,91,.18)}
.hlr-ov{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:16px;background:rgba(14,23,38,.45)}
.hlr{width:min(460px,100%);max-height:90vh;overflow:auto;background:var(--surface,#fff);color:var(--ink,#1E2420);border-radius:20px;padding:22px;box-shadow:0 20px 50px rgba(0,0,0,.25);display:flex;flex-direction:column;gap:14px}
.hlr h3{margin:0;font-size:20px}.hlr p{margin:0;color:var(--ink2,#5F6A63);font-size:14px;line-height:1.45}
.hlr .hl-opt{border:1px solid var(--line,rgba(0,0,0,.1));border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px}
.hlr .hl-opt b{font-size:15px}.hlr .hl-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.hlr input,.hlr select{font:inherit;font-size:15px;padding:10px 12px;border-radius:10px;border:1px solid var(--line,rgba(0,0,0,.15));background:var(--bg,#F2EDE5);color:inherit;min-width:0;flex:1}
.hlr .hl-st{font-size:13px;font-weight:600;padding:0;border:0;margin:0}.hlr .hl-st.ok{color:#2F7A4B}.hlr .hl-last{font-family:var(--f-m,monospace);font-size:14px}
.hlr .hl-x{align-self:flex-end}
.rcn .live{display:block;font-size:12px;color:var(--ink2,#5F6A63);font-weight:500}`;
  document.head.appendChild(css);
  function renderChip() {
    const h = $('#rcount .rch'); if (!h) return;
    let c = $('#rdrChip');
    if (!c) { c = document.createElement('button'); c.id = 'rdrChip'; c.className = 'rdr'; c.type = 'button'; c.onclick = openReaderModal; h.insertBefore(c, $('#rcRun')); }
    const on = !!reader.kind;
    c.classList.toggle('on', on);
    c.innerHTML = `<i></i>${reader.kind === 'serial' ? esc(reader.name) : reader.kind === 'hid' ? 'Уншигч (гар горим)' : 'Уншигч холбох'}`;
  }
  let modal = null;
  function openReaderModal() {
    modal = document.createElement('div'); modal.className = 'hlr-ov';
    modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-x]')) closeReaderModal(); });
    document.body.appendChild(modal); renderReaderModal();
  }
  function closeReaderModal() { if (modal) modal.remove(); modal = null; }
  function renderReaderModal() {
    if (!modal) return;
    const lastTx = reader.lastEid ? `${fE(reader.lastEid)} · ${new Date(reader.lastAt).toLocaleTimeString('en-GB', { hour12: false })}` : 'Одоогоор юу ч уншигдаагүй';
    modal.innerHTML = `<div class="hlr" role="dialog" aria-modal="true" aria-label="RFID уншигч">
      <h3>RFID уншигч</h3>
      <p>ISO 11784/11785 (FDX-B, HDX, 15 оронтой) малын ээмэг болон UHF (EPC, 24 тэмдэгттэй) чип уншина. Уншсан ээмэг нээлттэй байгаа цонхонд очно: тооллого, бүртгэлийн хуудас, эсвэл малыг хайж нээнэ.</p>
      <div class="hl-opt"><b>USB кабелиар (Serial)</b>
        ${SERIAL ? `<p>Уншигчийг компьютерт USB-ээр залгаад Холбох дарж жагсаалтаас сонгоно. Дараагийн удаа өөрөө холбогдоно.</p>
        <div class="hl-row"><select id="hlBaud" aria-label="Хурд">${[9600, 19200, 38400, 57600, 115200].map((b) => `<option ${b === baud ? 'selected' : ''}>${b}</option>`).join('')}</select>
        <button class="btn pri" id="hlSer">${reader.kind === 'serial' ? 'Дахин холбох' : 'Холбох'}</button></div>
        <span class="hl-st ${reader.kind === 'serial' ? 'ok' : ''}">${reader.kind === 'serial' ? 'Холбогдсон: ' + esc(reader.name) : 'Холбогдоогүй'}</span>`
        : `<p>Энэ браузер USB уншигч дэмжихгүй. Компьютер дээр Chrome эсвэл Edge-ээр нээнэ үү, эсвэл уншигчийг гар горимоор холбоно уу.</p>`}
      </div>
      <div class="hl-opt"><b>Bluetooth эсвэл USB, гар (keyboard) горим</b>
        <p>Уншигчийн тохиргоог HID / keyboard болгоод утас, компьютертэйгээ хослуулна. Тохиргоо шаардлагагүй: ээмэг уншуулахад энд автоматаар танигдана.</p>
        <span class="hl-st ${reader.kind === 'hid' ? 'ok' : ''}">${reader.kind === 'hid' ? 'Ажиллаж байна' : 'Ээмэг уншуулж шалгана уу'}</span>
      </div>
      <div class="hl-opt"><b>Хашааны үүдний уншигч (gateway)</b>
        <p>Gateway-д холбосон суурин уншигчийн уншилтыг Тооллого эхлүүлэх үед автоматаар тооцно.</p>
      </div>
      <div class="hl-opt"><b>Сүүлд уншигдсан</b><span class="hl-last">${lastTx}</span>
        <div class="hl-row"><input id="hlMan" autocapitalize="characters" placeholder="Гараар: чипийн дугаар" aria-label="RFID дугаар гараар"><button class="btn" id="hlManB">Оруулах</button></div>
      </div>
      <button class="btn hl-x" data-x>Хаах</button></div>`;
    const ser = $('#hlSer', modal); if (ser) ser.onclick = () => { baud = +$('#hlBaud', modal).value; localStorage.setItem('hl-rfid-baud', String(baud)); connectSerial(); };
    const man = () => { const v = $('#hlMan', modal).value; if (!parseEid(v)) { toast('RFID дугаар буруу байна: 15 оронтой (FDX-B) эсвэл 24 тэмдэгттэй (UHF)'); return; } closeReaderModal(); onRead(v, 'manual'); };
    $('#hlManB', modal).onclick = man; $('#hlMan', modal).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); man(); } };
  }

  /* ---------- count: every read (any reader + the gateway's pen reader) during the session is compared with the herd ---------- */
  const RCKEY = 'hl-rc-' + farmId;
  try { const saved = JSON.parse(localStorage.getItem(RCKEY) || 'null'); if (saved) { RC.at = new Date(saved.at); RC.label = saved.label; const m = byEid(); RC.miss = saved.miss.map((e) => m.get(e)).filter((a) => a && !a.exit); RC.unk = saved.unk.filter((e) => !m.has(e)); } else { RC.at = null; } } catch (e) { RC.at = null; }
  let poll = null;
  function countRead(eid) { RC.session.reads.add(eid); rcRender(); }
  window.rcRun = function () {
    if (RC.session) { finishCount(); return; }
    RC.miss = []; RC.unk = []; RC.session = { t0: Date.now(), reads: new Set() };
    poll = setInterval(() => api('/rfid?since=' + (RC.session.t0 - 1)).then((rs) => { if (RC.session) { rs.forEach((r) => RC.session.reads.add(r.eid)); rcRender(); } }).catch(() => {}), 3000);
    rcRender(); toast('Тооллого эхэллээ: малыг уншигчаар уншуулна уу');
  };
  function finishCount() {
    clearInterval(poll); const reads = RC.session.reads, m = byEid(), A = actives();
    RC.miss = A.filter((a) => !a.eid || !reads.has(a.eid)).sort((a, b) => a.tag.localeCompare(b.tag));
    RC.unk = [...reads].filter((e) => !m.has(e));
    RC.session = null; RC.at = new Date(); RC.label = 'Тооллого';
    try { localStorage.setItem(RCKEY, JSON.stringify({ at: +RC.at, label: RC.label, miss: RC.miss.map((a) => a.eid).filter(Boolean), unk: RC.unk })); } catch (e) { /* full */ }
    rcRender();
    toast(RC.miss.length ? `${RC.miss.length} мал уншигдаагүй` : RC.unk.length ? `${RC.unk.length} бүртгэлгүй таг уншигдлаа` : `Бүх ${A.length} мал уншигдлаа`);
  }
  const RF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.5a8 8 0 0 0 0 13M5.5 3a12 12 0 0 0 0 18M15.5 5.5a8 8 0 0 1 0 13M18.5 3a12 12 0 0 1 0 18"/><circle cx="12" cy="12" r="1.8"/></svg>';
  window.rcRender = function () {
    const el = document.getElementById('rcount'); if (!el) return;
    const A = actives(), tot = A.length, ses = RC.session, m = byEid();
    const read = ses ? A.filter((a) => a.eid && ses.reads.has(a.eid)).length : RC.at ? tot - RC.miss.length : 0;
    const sub = ses ? `Уншиж байна… ${ses.reads.size} ээмэг уншигдсан` : RC.at ? `${RC.label} · ${rcT(RC.at)}` : 'Тооллого хийгээгүй';
    el.innerHTML = `<div class="rch"><span class="rci">${RF}</span><div><b>RFID тооллого</b><small>${sub}</small></div><span class="sp"></span>
      <div class="rcn ${RC.miss.length && !ses ? 'bad' : ''}"><b>${read.toLocaleString('ru-RU')}</b> / ${tot.toLocaleString('ru-RU')}<small>уншигдсан</small></div>
      <button class="btn ${ses ? 'pri' : ''}" id="rcRun">${ses ? 'Дуусгах' : 'Тооллого эхлүүлэх'}</button></div>` +
      (RC.miss.length && !ses ? `<div class="rcrow danger"><b>${RC.miss.length} мал уншигдаагүй</b><span>Сүүлийн тооллогод уншигдаагүй${RC.miss.some((a) => !a.eid) ? ' (RFID-гүй мал ч орсон)' : ''}. Ээмгийг дарж малын мэдээллийг нээнэ.</span><button class="btn" data-rc="okmiss">Ойлголоо</button>
        <div class="chips">${RC.miss.slice(0, 12).map((a) => `<button data-a="${a.ord}">${esc(a.tag)}</button>`).join('')}${RC.miss.length > 12 ? `<em>+${RC.miss.length - 12}</em>` : ''}</div></div>` : '') +
      (RC.unk.length && !ses ? `<div class="rcrow warn"><b>${RC.unk.length} бүртгэлгүй таг уншигдсан</b><span>Шинэ мал, ээмэг солигдсон, эсвэл хөрш айлын мал холилдсон байж болно.</span><button class="btn" data-rc="okunk">Ойлголоо</button>
        <div class="chips">${RC.unk.map((e) => `<button data-eid="${e}">${fE(e)} · Бүртгэх</button>`).join('')}</div></div>` : '');
    renderChip();
    void m;
  };
  // "Ойлголоо" also clears the saved result
  document.getElementById('rcount').addEventListener('click', (e) => {
    const t = e.target.closest('[data-rc]'); if (!t) return;
    setTimeout(() => { try { localStorage.setItem(RCKEY, JSON.stringify({ at: +(RC.at || Date.now()), label: RC.label, miss: RC.miss.map((a) => a.eid).filter(Boolean), unk: RC.unk })); } catch (er) { /* full */ } }, 0);
  });
  rcRender();
  void IDX;
})();
