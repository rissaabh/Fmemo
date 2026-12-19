(() => {
  const stage = document.getElementById('demo-stage');
  const layer = document.getElementById('demo-notes-layer');
  const menu = document.getElementById('demo-menu');
  const editorEl = document.getElementById('demo-editor');

  const el = (id) => document.getElementById(id);

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function hslToHex(h, s, l) {
    const hue = ((h % 360) + 360) % 360;
    const sat = clamp(s, 0, 100) / 100;
    const light = clamp(l, 0, 100) / 100;
    const c = (1 - Math.abs(2 * light - 1)) * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = light - c / 2;
    let r = 0, g = 0, b = 0;
    if (hue < 60) [r, g, b] = [c, x, 0];
    else if (hue < 120) [r, g, b] = [x, c, 0];
    else if (hue < 180) [r, g, b] = [0, c, x];
    else if (hue < 240) [r, g, b] = [0, x, c];
    else if (hue < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function hexLuminance(hex) {
    const c = hex.replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return 0.1;
    const r = parseInt(c.slice(0, 2), 16) / 255;
    const g = parseInt(c.slice(2, 4), 16) / 255;
    const b = parseInt(c.slice(4, 6), 16) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function hexToRgba(hex, alpha) {
    const c = hex.replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return `rgba(22, 53, 58, ${alpha})`;
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function formatMmSs(sec) {
    const s = Math.max(0, Math.ceil(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function parseMmSs(raw) {
    const t = raw.trim();
    const m = /^(\d{1,3}):([0-5]?\d)$/.exec(t);
    if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    if (/^\d{1,5}$/.test(t)) return parseInt(t, 10);
    return 0;
  }

  function firstLine(text) {
    return (text.split('\n')[0] || '').trim() || 'Empty note';
  }

  function initialEditorTheme() {
    return { hue: 176, tone: 12, accent: '#7ef2e6', bg: '#141b24' };
  }

  function initialNotes() {
    return [
      {
        id: 'n1',
        text: 'Call Sam about the invoice before 5 PM.\nDrag anywhere or use ⋮⋮ to move, ◢ to resize.',
        x: 64,
        y: 10,
        width: 280,
        height: null,
        zIndex: 1,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        fontSize: 14,
        bold: false,
        color: '#f2f8f9',
        bgColor: '#16353a',
        borderColor: '#98ebe2',
        hue: 186,
        opacity: 0.92,
        showBorder: true,
        softBg: true,
        textShadow: true,
        visible: true,
        blink: false,
        blinkSec: 1.2,
        blinkMin: 0.25,
        blinkMax: 1.0,
        timerDurationSec: 5,
        elapsedBeforePauseSec: 0,
        timerRunning: false,
        timerStartedAt: null,
        onFinish: 'both',
        alarmEnabled: false,
        alarmTime: '',
        alarmFiredDate: null,
        alerted: false,
      },
      {
        id: 'n2',
        text: 'Click ⋯ to change colors.\nNotes can overlap too!',
        x: 56,
        y: 48,
        width: 250,
        height: null,
        zIndex: 2,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        fontSize: 14,
        bold: false,
        color: '#fff4f4',
        bgColor: '#4a2024',
        borderColor: '#ff9d9d',
        hue: 356,
        opacity: 0.9,
        showBorder: true,
        softBg: true,
        textShadow: true,
        visible: true,
        blink: false,
        blinkSec: 1.2,
        blinkMin: 0.25,
        blinkMax: 1.0,
        timerDurationSec: 0,
        elapsedBeforePauseSec: 0,
        timerRunning: false,
        timerStartedAt: null,
        onFinish: 'both',
        alarmEnabled: false,
        alarmTime: '',
        alarmFiredDate: null,
        alerted: false,
      },
    ];
  }

  let notes = initialNotes();
  let archive = [];
  let overlayVisible = true;
  let globalOpacity = 1;
  let editorTheme = initialEditorTheme();
  let selectedId = notes[0].id;
  let menuNoteId = null;
  let activeTab = 'notes';

  function getNote(id) {
    return notes.find((n) => n.id === id) || null;
  }

  function nextZ() {
    return notes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1;
  }

  function remainingSec(note, nowMs = Date.now()) {
    if (note.timerDurationSec <= 0) return 0;
    const live = note.timerRunning && note.timerStartedAt ? Math.max(0, (nowMs - note.timerStartedAt) / 1000) : 0;
    return Math.max(0, note.timerDurationSec - (note.elapsedBeforePauseSec + live));
  }

  function archiveRecord(note, reason) {
    archive.unshift({
      id: `arch-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      reason,
      archivedAt: Date.now(),
      note: JSON.parse(JSON.stringify(note)),
    });
  }

  function applyEditorTheme() {
    const isLight = hexLuminance(editorTheme.bg) >= 0.45;
    const h = editorTheme.hue;
    editorEl.style.setProperty('--ed-bg', editorTheme.bg);
    editorEl.style.setProperty('--ed-bar', isLight ? hslToHex(h, 24, 91) : hslToHex(h, 20, 10));
    editorEl.style.setProperty('--ed-panel', isLight ? hslToHex(h, 22, 99) : hslToHex(h, 18, 15));
    editorEl.style.setProperty('--ed-soft', isLight ? hslToHex(h, 22, 94) : hslToHex(h, 18, 12));
    editorEl.style.setProperty('--ed-border', isLight ? 'rgba(20,48,52,0.14)' : 'rgba(230,245,245,0.13)');
    editorEl.style.setProperty('--ed-border-strong', isLight ? 'rgba(20,48,52,0.28)' : 'rgba(230,245,245,0.24)');
    editorEl.style.setProperty('--ed-text', isLight ? hslToHex(h, 38, 15) : hslToHex(h, 20, 93));
    editorEl.style.setProperty('--ed-muted', isLight ? hslToHex(h, 20, 38) : hslToHex(h, 16, 66));
    editorEl.style.setProperty('--ed-accent', editorTheme.accent);
    editorEl.style.setProperty('--ed-accent-soft', hexToRgba(editorTheme.accent, isLight ? 0.14 : 0.22));
    editorEl.style.setProperty('--ed-danger', isLight ? '#b83a3a' : '#ff8080');

    if (document.activeElement !== el('ed-hue')) el('ed-hue').value = String(editorTheme.hue);
    if (document.activeElement !== el('ed-tone')) el('ed-tone').value = String(editorTheme.tone);
    if (document.activeElement !== el('ed-accent')) el('ed-accent').value = editorTheme.accent;
    if (document.activeElement !== el('ed-bg')) el('ed-bg').value = editorTheme.bg;
  }

  function syncMenu() {
    const note = getNote(menuNoteId);
    if (!note) {
      menu.classList.add('hidden');
      menuNoteId = null;
      return;
    }
    if (document.activeElement !== el('dqm-hue')) el('dqm-hue').value = String(note.hue);
    if (document.activeElement !== el('dqm-text')) el('dqm-text').value = note.color;
    if (document.activeElement !== el('dqm-bg')) el('dqm-bg').value = note.bgColor;
    if (document.activeElement !== el('dqm-border')) el('dqm-border').value = note.borderColor;
    if (document.activeElement !== el('dqm-opacity')) el('dqm-opacity').value = String(Math.round(note.opacity * 100));
    el('dqm-border-state').textContent = note.showBorder ? 'ON' : 'OFF';
  }

  function openMenu(note, anchor) {
    menuNoteId = note.id;
    selectedId = note.id;
    syncMenu();
    const sRect = stage.getBoundingClientRect();
    const aRect = anchor.getBoundingClientRect();
    const prefLeft = aRect.left - sRect.left - 238;
    const left = prefLeft >= 10 ? prefLeft : Math.min(sRect.width - 240, aRect.right - sRect.left + 8);
    const top = clamp(aRect.top - sRect.top, 10, Math.max(10, sRect.height - 300));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    menu.classList.remove('hidden');
    syncEditor();
  }

  function closeMenu() {
    menuNoteId = null;
    menu.classList.add('hidden');
  }

  function setPill(id, on, onLabel, offLabel) {
    const b = el(id);
    b.classList.toggle('active', on);
    if (onLabel && offLabel) b.textContent = on ? onLabel : offLabel;
  }

  function renderStage() {
    layer.replaceChildren();
    layer.style.setProperty('--global-opacity', String(globalOpacity));
    if (!overlayVisible) return;

    const sRect = stage.getBoundingClientRect();
    const stageW = Math.max(320, sRect.width);
    const stageH = Math.max(260, sRect.height);

    const visible = [...notes].filter((n) => n.visible).sort((a, b) => a.zIndex - b.zIndex);

    for (const note of visible) {
      const card = document.createElement('section');
      card.className = 'note-card';
      if (note.id === selectedId) card.classList.add('selected');
      if (note.softBg) card.classList.add('soft-bg');
      if (note.showBorder) card.classList.add('has-border');
      if (note.textShadow) card.classList.add('has-shadow');
      if (note.blink) card.classList.add('blinking');
      if (note.alerted) card.classList.add('alert-bright');

      const pxLeft = clamp((note.x / 100) * stageW, 6, Math.max(6, stageW - note.width - 6));
      const pxTop = clamp((note.y / 100) * stageH, 6, Math.max(6, stageH - 54));

      card.style.left = `${Math.round(pxLeft)}px`;
      card.style.top = `${Math.round(pxTop)}px`;
      card.style.width = `${note.width}px`;
      card.style.height = note.height ? `${note.height}px` : 'auto';
      card.style.zIndex = String(note.zIndex);
      card.style.opacity = String(note.opacity);
      card.style.color = note.color;
      card.style.fontFamily = note.fontFamily;
      card.style.fontSize = `${note.fontSize}px`;
      card.style.fontWeight = note.bold ? '700' : '400';
      card.style.backgroundColor = note.softBg ? hexToRgba(note.bgColor, 0.8) : 'transparent';
      card.style.setProperty('--note-border', hexToRgba(note.borderColor, 0.72));
      card.style.setProperty('--blink-duration', `${note.blinkSec}s`);
      card.style.setProperty('--blink-min', String(note.blinkMin));
      card.style.setProperty('--blink-max', String(note.blinkMax));

      const beginDrag = (e) => {
        if (e.target.closest('.note-dots-btn') || e.target.closest('.resize-handle') || e.target.closest('.note-dismiss-btn')) {
          return;
        }
        e.preventDefault();
        selectedId = note.id;
        const rect = stage.getBoundingClientRect();
        const cRect = card.getBoundingClientRect();
        const startX = e.clientX;
        const startY = e.clientY;
        const origL = cRect.left - rect.left;
        const origT = cRect.top - rect.top;

        try { card.setPointerCapture(e.pointerId); } catch {}

        const onMove = (me) => {
          const nl = clamp(origL + (me.clientX - startX), 6, Math.max(6, rect.width - cRect.width - 6));
          const nt = clamp(origT + (me.clientY - startY), 6, Math.max(6, rect.height - 54));
          note.x = Math.round(((nl / rect.width) * 100) * 10) / 10;
          note.y = Math.round(((nt / rect.height) * 100) * 10) / 10;
          card.style.left = `${Math.round(nl)}px`;
          card.style.top = `${Math.round(nt)}px`;
          if (document.activeElement !== el('ed-x')) el('ed-x').value = String(Math.round(note.x));
          if (document.activeElement !== el('ed-y')) el('ed-y').value = String(Math.round(note.y));
        };

        const onUp = () => {
          card.removeEventListener('pointermove', onMove);
          card.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          renderAll();
        };

        card.addEventListener('pointermove', onMove);
        card.addEventListener('pointerup', onUp);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      };

      card.addEventListener('pointerdown', beginDrag);

      const drag = document.createElement('button');
      drag.type = 'button';
      drag.className = 'note-drag-handle';
      drag.title = 'Drag to move';
      drag.textContent = '⋮⋮';

      const dots = document.createElement('button');
      dots.type = 'button';
      dots.className = 'note-dots-btn';
      dots.title = 'Customize note';
      dots.textContent = '⋯';
      dots.addEventListener('click', (e) => {
        e.stopPropagation();
        if (menuNoteId === note.id) closeMenu();
        else openMenu(note, dots);
      });

      const body = document.createElement('div');
      body.className = 'note-text';
      body.textContent = note.text;

      card.append(drag, dots, body);

      if (note.timerDurationSec > 0 && (note.timerRunning || note.elapsedBeforePauseSec > 0)) {
        const pill = document.createElement('span');
        pill.className = 'note-timer-pill';
        pill.dataset.timerId = note.id;
        pill.textContent = formatMmSs(remainingSec(note));
        card.appendChild(pill);
      }

      if (note.alarmEnabled && note.alarmTime) {
        const ap = document.createElement('span');
        ap.className = 'note-timer-pill';
        ap.textContent = note.alerted ? `Alarm ${note.alarmTime}!` : note.alarmTime;
        card.appendChild(ap);
      }

      if (note.alerted) {
        const dismiss = document.createElement('button');
        dismiss.type = 'button';
        dismiss.className = 'note-dismiss-btn';
        dismiss.textContent = 'Dismiss';
        dismiss.addEventListener('click', (e) => {
          e.stopPropagation();
          note.alerted = false;
          note.blink = false;
          note.timerRunning = false;
          note.timerStartedAt = null;
          renderAll();
        });
        card.appendChild(dismiss);
      }

      const resize = document.createElement('div');
      resize.className = 'resize-handle';
      resize.title = 'Drag to resize';
      resize.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectedId = note.id;
        const rect = stage.getBoundingClientRect();
        const cRect = card.getBoundingClientRect();
        const sx = e.clientX;
        const sy = e.clientY;
        const ow = cRect.width;
        const oh = cRect.height;

        try { resize.setPointerCapture(e.pointerId); } catch {}

        const onMove = (me) => {
          note.width = Math.round(clamp(ow + (me.clientX - sx), 140, rect.width - 20));
          note.height = Math.round(clamp(oh + (me.clientY - sy), 56, rect.height - 20));
          card.style.width = `${note.width}px`;
          card.style.height = `${note.height}px`;
        };

        const onUp = () => {
          resize.removeEventListener('pointermove', onMove);
          resize.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          renderAll();
        };

        resize.addEventListener('pointermove', onMove);
        resize.addEventListener('pointerup', onUp);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      card.appendChild(resize);
      layer.appendChild(card);
    }
  }

  function renderNotesList() {
    const ul = el('ed-notes-list');
    ul.replaceChildren();
    for (const note of notes) {
      const li = document.createElement('li');
      li.className = 'ed-note-item';
      if (note.id === selectedId) li.classList.add('selected');
      li.addEventListener('click', () => {
        selectedId = note.id;
        renderAll();
      });

      const top = document.createElement('div');
      top.className = 'ed-ni-top';
      const title = document.createElement('div');
      title.className = 'ed-ni-title';
      const dot = document.createElement('span');
      dot.className = 'ed-dot';
      dot.style.background = note.borderColor;
      const txt = document.createElement('span');
      txt.className = 'txt';
      txt.textContent = firstLine(note.text);
      title.append(dot, txt);

      const vis = document.createElement('button');
      vis.type = 'button';
      vis.className = 'ed-vis-btn';
      vis.textContent = note.visible ? 'Hide' : 'Show';
      vis.addEventListener('click', (e) => {
        e.stopPropagation();
        note.visible = !note.visible;
        renderAll();
      });
      top.append(title, vis);

      const meta = document.createElement('div');
      meta.className = 'ed-ni-meta';
      meta.innerHTML = `<span>X:${Math.round(note.x)}% Y:${Math.round(note.y)}%</span><span>${Math.round(note.opacity * 100)}%</span>`;
      li.append(top, meta);
      ul.appendChild(li);
    }
  }

  function renderMinimap() {
    const map = el('ed-minimap');
    map.replaceChildren();
    const rect = stage.getBoundingClientRect();
    const sw = Math.max(320, rect.width);
    const sh = Math.max(260, rect.height);

    for (const note of [...notes].filter((n) => n.visible).sort((a, b) => a.zIndex - b.zIndex)) {
      const box = document.createElement('div');
      box.className = 'mm-note';
      if (note.id === selectedId) box.classList.add('selected');
      const wPct = clamp((note.width / sw) * 100, 10, 95);
      const hPct = clamp(((note.height || 76) / sh) * 100, 12, 95);
      box.style.left = `${clamp(note.x, 0, 100 - wPct)}%`;
      box.style.top = `${clamp(note.y, 0, 100 - hPct)}%`;
      box.style.width = `${wPct}%`;
      box.style.height = `${hPct}%`;
      box.style.zIndex = String(note.zIndex);
      box.style.background = hexToRgba(note.bgColor, 0.72);
      box.style.borderColor = note.borderColor;
      const lbl = document.createElement('span');
      lbl.textContent = firstLine(note.text);
      box.appendChild(lbl);

      box.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        selectedId = note.id;
        const mRect = map.getBoundingClientRect();
        const sx = e.clientX;
        const sy = e.clientY;
        const ox = note.x;
        const oy = note.y;

        const onMove = (me) => {
          note.x = Math.round(clamp(ox + ((me.clientX - sx) / mRect.width) * 100, 0, 100 - wPct) * 10) / 10;
          note.y = Math.round(clamp(oy + ((me.clientY - sy) / mRect.height) * 100, 0, 100 - hPct) * 10) / 10;
          box.style.left = `${note.x}%`;
          box.style.top = `${note.y}%`;
          renderStage();
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          renderAll();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      map.appendChild(box);
    }
  }

  function renderHistory() {
    const ul = el('ed-history-list');
    ul.replaceChildren();
    const q = el('ed-history-search').value.trim().toLowerCase();
    const items = q ? archive.filter((r) => r.note.text.toLowerCase().includes(q) || r.reason.includes(q)) : archive;

    if (items.length === 0) {
      const li = document.createElement('li');
      li.className = 'ed-history-empty';
      li.textContent = 'No deleted or completed notes yet. Delete a note or finish a timer to see it here.';
      ul.appendChild(li);
      return;
    }

    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'ed-history-item';
      const info = document.createElement('div');
      info.innerHTML = `<strong>${firstLine(item.note.text).replace(/</g, '&lt;')}</strong><div class="ed-muted" style="margin-left:0">${item.reason} · ${new Date(item.archivedAt).toLocaleTimeString()}</div>`;
      const acts = document.createElement('div');
      acts.style.display = 'flex';
      acts.style.gap = '6px';

      const restore = document.createElement('button');
      restore.type = 'button';
      restore.className = 'ed-btn ed-btn-accent';
      restore.textContent = 'Restore';
      restore.addEventListener('click', () => {
        archive = archive.filter((r) => r.id !== item.id);
        const restored = { ...item.note, id: `n-${Date.now()}`, visible: true, zIndex: nextZ(), alerted: false };
        notes.push(restored);
        selectedId = restored.id;
        renderAll();
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'ed-btn ed-btn-danger';
      del.textContent = 'Delete forever';
      del.addEventListener('click', () => {
        archive = archive.filter((r) => r.id !== item.id);
        renderHistory();
      });

      acts.append(restore, del);
      li.append(info, acts);
      ul.appendChild(li);
    }
  }

  function syncEditor() {
    applyEditorTheme();
    const ovBtn = el('demo-overlay-toggle');
    ovBtn.textContent = overlayVisible ? 'Overlay ON' : 'Overlay OFF';
    ovBtn.classList.toggle('ed-btn-on', overlayVisible);

    const note = getNote(selectedId);
    if (!note) return;

    if (document.activeElement !== el('demo-text')) el('demo-text').value = note.text;
    if (document.activeElement !== el('ed-x')) el('ed-x').value = String(Math.round(note.x));
    if (document.activeElement !== el('ed-y')) el('ed-y').value = String(Math.round(note.y));
    if (document.activeElement !== el('ed-w')) el('ed-w').value = String(note.width);
    if (document.activeElement !== el('ed-h')) el('ed-h').value = note.height ? String(note.height) : '';
    if (document.activeElement !== el('ed-n-text')) el('ed-n-text').value = note.color;
    if (document.activeElement !== el('ed-n-bg')) el('ed-n-bg').value = note.bgColor;
    if (document.activeElement !== el('ed-n-border')) el('ed-n-border').value = note.borderColor;
    if (document.activeElement !== el('ed-n-hue')) el('ed-n-hue').value = String(note.hue);
    el('ed-n-hue-val').textContent = `${note.hue}°`;
    if (document.activeElement !== el('ed-n-font')) el('ed-n-font').value = note.fontFamily;
    if (document.activeElement !== el('ed-n-opacity')) el('ed-n-opacity').value = String(Math.round(note.opacity * 100));
    el('ed-n-opacity-val').textContent = `${Math.round(note.opacity * 100)}%`;
    if (document.activeElement !== el('ed-n-size')) el('ed-n-size').value = String(note.fontSize);
    el('ed-n-size-val').textContent = `${note.fontSize}px`;

    setPill('ed-t-border', note.showBorder);
    setPill('ed-t-softbg', note.softBg);
    setPill('ed-t-shadow', note.textShadow);
    setPill('ed-t-bold', note.bold);

    el('ed-timer-left').textContent = formatMmSs(remainingSec(note));
    if (document.activeElement !== el('ed-on-finish')) el('ed-on-finish').value = note.onFinish;
    if (document.activeElement !== el('ed-alarm-time')) el('ed-alarm-time').value = note.alarmTime;
    setPill('ed-alarm-toggle', note.alarmEnabled, 'Alarm ON', 'Alarm OFF');

    setPill('demo-toggle-blink', note.blink, 'Blink ON', 'Blink OFF');
    if (document.activeElement !== el('demo-blink-sec')) el('demo-blink-sec').value = String(note.blinkSec);
    el('demo-blink-sec-val').textContent = `${note.blinkSec.toFixed(1)}s`;
    if (document.activeElement !== el('ed-blink-min')) el('ed-blink-min').value = String(Math.round(note.blinkMin * 100));
    el('ed-blink-min-val').textContent = `${Math.round(note.blinkMin * 100)}%`;
    if (document.activeElement !== el('ed-blink-max')) el('ed-blink-max').value = String(Math.round(note.blinkMax * 100));
    el('ed-blink-max-val').textContent = `${Math.round(note.blinkMax * 100)}%`;
  }

  function renderAll() {
    if (!selectedId || !notes.some((n) => n.id === selectedId)) {
      selectedId = notes[0]?.id || null;
    }
    renderStage();
    renderNotesList();
    renderMinimap();
    syncEditor();
    if (menuNoteId) syncMenu();
    if (activeTab === 'history') renderHistory();
  }

  // Tabs
  el('ed-tab-notes').addEventListener('click', () => {
    activeTab = 'notes';
    el('ed-tab-notes').classList.add('active');
    el('ed-tab-history').classList.remove('active');
    el('ed-notes-view').classList.remove('hidden');
    el('ed-history-view').classList.add('hidden');
  });
  el('ed-tab-history').addEventListener('click', () => {
    activeTab = 'history';
    el('ed-tab-history').classList.add('active');
    el('ed-tab-notes').classList.remove('active');
    el('ed-history-view').classList.remove('hidden');
    el('ed-notes-view').classList.add('hidden');
    renderHistory();
  });

  // Topbar & Editor Color Grading
  el('demo-global-opacity').addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    globalOpacity = pct / 100;
    el('demo-global-opacity-val').textContent = `${pct}%`;
    layer.style.setProperty('--global-opacity', String(globalOpacity));
  });
  el('demo-overlay-toggle').addEventListener('click', () => {
    overlayVisible = !overlayVisible;
    renderAll();
  });
  el('ed-hue').addEventListener('input', (e) => {
    editorTheme.hue = Number(e.target.value);
    const isLight = editorTheme.tone >= 45;
    editorTheme.bg = hslToHex(editorTheme.hue, isLight ? 24 : 20, Math.round(10 + editorTheme.tone * 0.86));
    editorTheme.accent = hslToHex(editorTheme.hue, 65, isLight ? 36 : 68);
    applyEditorTheme();
  });
  el('ed-tone').addEventListener('input', (e) => {
    editorTheme.tone = Number(e.target.value);
    const isLight = editorTheme.tone >= 45;
    editorTheme.bg = hslToHex(editorTheme.hue, isLight ? 24 : 20, Math.round(10 + editorTheme.tone * 0.86));
    editorTheme.accent = hslToHex(editorTheme.hue, 65, isLight ? 36 : 68);
    applyEditorTheme();
  });
  el('ed-accent').addEventListener('input', (e) => {
    editorTheme.accent = e.target.value;
    applyEditorTheme();
  });
  el('ed-bg').addEventListener('input', (e) => {
    editorTheme.bg = e.target.value;
    editorTheme.tone = Math.round(hexLuminance(editorTheme.bg) * 100);
    applyEditorTheme();
  });
  el('ed-grade-reset').addEventListener('click', () => {
    editorTheme = initialEditorTheme();
    applyEditorTheme();
  });

  // Note CRUD
  el('demo-add-btn').addEventListener('click', () => {
    const id = `n-${Date.now()}`;
    notes.push({
      ...initialNotes()[0],
      id,
      text: 'New floating note\nDrag me anywhere!',
      x: 12 + (notes.length % 4) * 8,
      y: 12 + (notes.length % 4) * 14,
      width: 230,
      zIndex: nextZ(),
      timerDurationSec: 0,
      elapsedBeforePauseSec: 0,
      timerRunning: false,
      timerStartedAt: null,
      alerted: false,
    });
    selectedId = id;
    renderAll();
  });
  el('demo-dup-btn').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (!n) return;
    const copy = { ...n, id: `n-${Date.now()}`, x: clamp(n.x - 3, 2, 85), y: clamp(n.y + 6, 2, 80), zIndex: nextZ(), alerted: false };
    notes.push(copy);
    selectedId = copy.id;
    renderAll();
  });
  el('demo-del-btn').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (!n) return;
    archiveRecord(n, 'deleted');
    notes = notes.filter((x) => x.id !== n.id);
    if (menuNoteId === n.id) closeMenu();
    renderAll();
  });

  el('demo-text').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.text = e.target.value; renderAll(); }
  });
  el('ed-x').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.x = clamp(Number(e.target.value) || 0, 0, 100); renderAll(); }
  });
  el('ed-y').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.y = clamp(Number(e.target.value) || 0, 0, 100); renderAll(); }
  });
  el('ed-w').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.width = clamp(Number(e.target.value) || 140, 140, 700); renderAll(); }
  });
  el('ed-h').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (!n) return;
    const v = e.target.value.trim();
    n.height = v === '' ? null : clamp(Number(v) || 56, 56, 420);
    renderAll();
  });
  el('ed-reset-right').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (n) { n.x = 64; n.y = 10; n.width = 280; n.height = null; renderAll(); }
  });
  el('ed-front-btn').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (n) { n.zIndex = nextZ(); renderAll(); }
  });
  el('ed-back-btn').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (n) { n.zIndex = 0; renderAll(); }
  });

  // Per-note Color & Style
  el('ed-n-text').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.color = e.target.value; renderAll(); }
  });
  el('ed-n-bg').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.bgColor = e.target.value; renderAll(); }
  });
  el('ed-n-border').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.borderColor = e.target.value; renderAll(); }
  });
  el('ed-n-hue').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (!n) return;
    n.hue = Number(e.target.value);
    n.bgColor = hslToHex(n.hue, 44, 17);
    n.borderColor = hslToHex(n.hue, 58, 76);
    renderAll();
  });
  el('ed-n-font').addEventListener('change', (e) => {
    const n = getNote(selectedId);
    if (n) { n.fontFamily = e.target.value; renderAll(); }
  });
  el('ed-n-opacity').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.opacity = Number(e.target.value) / 100; renderAll(); }
  });
  el('ed-n-size').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.fontSize = Number(e.target.value); renderAll(); }
  });
  el('ed-t-border').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (n) { n.showBorder = !n.showBorder; renderAll(); }
  });
  el('ed-t-softbg').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (n) { n.softBg = !n.softBg; renderAll(); }
  });
  el('ed-t-shadow').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (n) { n.textShadow = !n.textShadow; renderAll(); }
  });
  el('ed-t-bold').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (n) { n.bold = !n.bold; renderAll(); }
  });

  // Timer, Alarm & Blink
  el('ed-timer-start').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (!n) return;
    const dur = parseMmSs(el('ed-timer-in').value);
    if (dur <= 0) return;
    if (!n.timerRunning) {
      if (n.timerDurationSec !== dur || n.elapsedBeforePauseSec >= n.timerDurationSec) {
        n.timerDurationSec = dur;
        n.elapsedBeforePauseSec = 0;
      }
      n.timerRunning = true;
      n.timerStartedAt = Date.now();
      n.alerted = false;
      renderAll();
    }
  });
  el('ed-timer-pause').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (!n || !n.timerRunning) return;
    n.elapsedBeforePauseSec = n.timerDurationSec - remainingSec(n);
    n.timerRunning = false;
    n.timerStartedAt = null;
    renderAll();
  });
  el('ed-timer-reset').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (!n) return;
    n.elapsedBeforePauseSec = 0;
    n.timerRunning = false;
    n.timerStartedAt = null;
    n.alerted = false;
    n.blink = false;
    renderAll();
  });
  el('ed-on-finish').addEventListener('change', (e) => {
    const n = getNote(selectedId);
    if (n) n.onFinish = e.target.value;
  });
  el('ed-alarm-time').addEventListener('change', (e) => {
    const n = getNote(selectedId);
    if (n) { n.alarmTime = e.target.value; n.alarmFiredDate = null; renderAll(); }
  });
  el('ed-alarm-toggle').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (n) { n.alarmEnabled = !n.alarmEnabled; n.alarmFiredDate = null; renderAll(); }
  });
  el('demo-alarm-btn').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (!n) return;
    n.visible = true;
    n.opacity = 1;
    n.blink = true;
    n.alerted = true;
    archiveRecord(n, 'completed');
    renderAll();
  });
  el('demo-toggle-blink').addEventListener('click', () => {
    const n = getNote(selectedId);
    if (n) { n.blink = !n.blink; renderAll(); }
  });
  el('demo-blink-sec').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.blinkSec = Number(e.target.value); renderAll(); }
  });
  el('ed-blink-min').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.blinkMin = Number(e.target.value) / 100; renderAll(); }
  });
  el('ed-blink-max').addEventListener('input', (e) => {
    const n = getNote(selectedId);
    if (n) { n.blinkMax = Number(e.target.value) / 100; renderAll(); }
  });

  // History controls
  el('ed-history-search').addEventListener('input', renderHistory);
  el('ed-history-clear').addEventListener('click', () => {
    archive = [];
    renderHistory();
  });

  el('demo-reset-btn').addEventListener('click', () => {
    closeMenu();
    notes = initialNotes();
    archive = [];
    overlayVisible = true;
    globalOpacity = 1;
    editorTheme = initialEditorTheme();
    el('demo-global-opacity').value = '100';
    el('demo-global-opacity-val').textContent = '100%';
    selectedId = notes[0].id;
    renderAll();
  });

  // Quick ... popup bindings (never auto-closes while editing)
  el('dqm-hue').addEventListener('input', (e) => {
    const n = getNote(menuNoteId);
    if (!n) return;
    n.hue = Number(e.target.value);
    n.bgColor = hslToHex(n.hue, 44, 17);
    n.borderColor = hslToHex(n.hue, 58, 76);
    renderAll();
  });
  el('dqm-text').addEventListener('input', (e) => {
    const n = getNote(menuNoteId);
    if (n) { n.color = e.target.value; renderAll(); }
  });
  el('dqm-bg').addEventListener('input', (e) => {
    const n = getNote(menuNoteId);
    if (n) { n.bgColor = e.target.value; renderAll(); }
  });
  el('dqm-border').addEventListener('input', (e) => {
    const n = getNote(menuNoteId);
    if (n) { n.borderColor = e.target.value; renderAll(); }
  });
  el('dqm-opacity').addEventListener('input', (e) => {
    const n = getNote(menuNoteId);
    if (n) { n.opacity = Number(e.target.value) / 100; renderAll(); }
  });
  el('dqm-border-toggle').addEventListener('click', () => {
    const n = getNote(menuNoteId);
    if (n) { n.showBorder = !n.showBorder; renderAll(); }
  });
  el('dqm-front').addEventListener('click', () => {
    const n = getNote(menuNoteId);
    if (n) { n.zIndex = nextZ(); renderAll(); }
  });
  el('dqm-back').addEventListener('click', () => {
    const n = getNote(menuNoteId);
    if (n) { n.zIndex = 0; renderAll(); }
  });
  el('dqm-delete').addEventListener('click', () => {
    const n = getNote(menuNoteId);
    if (!n) return;
    archiveRecord(n, 'deleted');
    notes = notes.filter((x) => x.id !== n.id);
    closeMenu();
    renderAll();
  });

  document.addEventListener('click', (e) => {
    if (menu.classList.contains('hidden')) return;
    if (!menu.contains(e.target) && !e.target.closest('.note-dots-btn')) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
  });

  // Copy buttons
  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.getAttribute('data-copy') || '');
        const orig = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = orig; }, 1400);
      } catch {}
    });
  });

  // Timer + OS Clock ticker
  setInterval(() => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    el('ed-os-clock').textContent = `OS ${hh}:${mm}`;

    let changed = false;
    for (const n of notes) {
      if (n.timerRunning) {
        const rem = remainingSec(n, now.getTime());
        const pill = layer.querySelector(`[data-timer-id="${n.id}"]`);
        if (pill) pill.textContent = formatMmSs(rem);
        if (n.id === selectedId) el('ed-timer-left').textContent = formatMmSs(rem);
        if (rem <= 0) {
          n.timerRunning = false;
          n.timerStartedAt = null;
          n.elapsedBeforePauseSec = n.timerDurationSec;
          n.alerted = true;
          if (n.onFinish === 'blink' || n.onFinish === 'both') n.blink = true;
          if (n.onFinish === 'setOpacity100' || n.onFinish === 'both') n.opacity = 1;
          if (n.onFinish === 'hide') n.visible = false;
          archiveRecord(n, 'completed');
          changed = true;
        }
      }
      if (n.alarmEnabled && n.alarmTime === `${hh}:${mm}` && n.alarmFiredDate !== today) {
        n.alarmFiredDate = today;
        n.visible = true;
        n.opacity = 1;
        n.blink = true;
        n.alerted = true;
        archiveRecord(n, 'completed');
        changed = true;
      }
    }
    if (changed) renderAll();
  }, 400);

  window.addEventListener('resize', renderStage);
  renderAll();
})();
