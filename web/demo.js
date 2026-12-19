(() => {
  const stage = document.getElementById('demo-stage');
  const layer = document.getElementById('demo-notes-layer');
  const menu = document.getElementById('demo-menu');
  const textInput = document.getElementById('demo-text');
  const globalOpacityInput = document.getElementById('demo-global-opacity');
  const globalOpacityVal = document.getElementById('demo-global-opacity-val');
  const blinkSecInput = document.getElementById('demo-blink-sec');
  const blinkSecVal = document.getElementById('demo-blink-sec-val');
  const toggleBlinkBtn = document.getElementById('demo-toggle-blink');
  const toggleShadowBtn = document.getElementById('demo-toggle-shadow');

  const qmHue = document.getElementById('dqm-hue');
  const qmText = document.getElementById('dqm-text');
  const qmBg = document.getElementById('dqm-bg');
  const qmBorder = document.getElementById('dqm-border');
  const qmOpacity = document.getElementById('dqm-opacity');
  const qmBorderToggle = document.getElementById('dqm-border-toggle');
  const qmBorderState = document.getElementById('dqm-border-state');

  function hslToHex(h, s, l) {
    const hue = ((h % 360) + 360) % 360;
    const sat = Math.max(0, Math.min(100, s)) / 100;
    const light = Math.max(0, Math.min(100, l)) / 100;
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

  function hexToRgba(hex, alpha) {
    const c = hex.replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return `rgba(22, 53, 58, ${alpha})`;
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function initialNotes() {
    return [
      {
        id: 'n1',
        text: 'Call Sam about the invoice before 5 PM.\nDrag ⋮⋮ to move, ◢ to resize.',
        x: 62,
        y: 12,
        width: 265,
        height: null,
        zIndex: 1,
        color: '#f2f8f9',
        bgColor: '#16353a',
        borderColor: '#98ebe2',
        hue: 186,
        opacity: 0.9,
        showBorder: true,
        textShadow: true,
        blink: false,
        blinkSec: 1.2,
        timerEnd: null,
        alerted: false,
      },
      {
        id: 'n2',
        text: 'Click ⋯ to change colors.\nNotes can overlap too!',
        x: 56,
        y: 44,
        width: 240,
        height: null,
        zIndex: 2,
        color: '#fff4f4',
        bgColor: '#4a2024',
        borderColor: '#ff9d9d',
        hue: 356,
        opacity: 0.88,
        showBorder: true,
        textShadow: true,
        blink: false,
        blinkSec: 1.2,
        timerEnd: null,
        alerted: false,
      },
    ];
  }

  let notes = initialNotes();
  let selectedId = notes[0].id;
  let menuNoteId = null;

  function getNote(id) {
    return notes.find((n) => n.id === id) || null;
  }

  function nextZ() {
    return notes.reduce((m, n) => Math.max(m, n.zIndex), 0) + 1;
  }

  function syncMenu() {
    const note = getNote(menuNoteId);
    if (!note) {
      menu.classList.add('hidden');
      menuNoteId = null;
      return;
    }
    if (document.activeElement !== qmHue) qmHue.value = String(note.hue);
    if (document.activeElement !== qmText) qmText.value = note.color;
    if (document.activeElement !== qmBg) qmBg.value = note.bgColor;
    if (document.activeElement !== qmBorder) qmBorder.value = note.borderColor;
    if (document.activeElement !== qmOpacity) qmOpacity.value = String(Math.round(note.opacity * 100));
    qmBorderState.textContent = note.showBorder ? 'ON' : 'OFF';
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
    syncPanel();
  }

  function closeMenu() {
    menuNoteId = null;
    menu.classList.add('hidden');
  }

  function syncPanel() {
    const note = getNote(selectedId);
    if (!note) {
      textInput.value = '';
      textInput.disabled = true;
      return;
    }
    textInput.disabled = false;
    if (document.activeElement !== textInput) {
      textInput.value = note.text;
    }
    blinkSecInput.value = String(note.blinkSec);
    blinkSecVal.textContent = `${note.blinkSec.toFixed(1)}s`;
    toggleBlinkBtn.textContent = note.blink ? 'Blink ON' : 'Blink OFF';
    toggleBlinkBtn.classList.toggle('active', note.blink);
    toggleShadowBtn.textContent = note.textShadow ? 'Shadow ON' : 'Shadow OFF';
    toggleShadowBtn.classList.toggle('active', note.textShadow);
  }

  function render() {
    layer.replaceChildren();
    const sorted = [...notes].sort((a, b) => a.zIndex - b.zIndex);

    for (const note of sorted) {
      const card = document.createElement('section');
      card.className = 'note-card';
      if (note.id === selectedId) card.classList.add('selected');
      if (note.showBorder) card.classList.add('has-border');
      if (note.textShadow) card.classList.add('has-shadow');
      if (note.blink) card.classList.add('blinking');
      if (note.alerted) card.classList.add('alert-bright');

      card.style.left = `clamp(6px, ${note.x}%, calc(100% - ${note.width}px - 8px))`;
      card.style.top = `clamp(6px, ${note.y}%, calc(100% - 54px))`;
      card.style.width = `${note.width}px`;
      card.style.height = note.height ? `${note.height}px` : 'auto';
      card.style.zIndex = String(note.zIndex);
      card.style.opacity = String(note.opacity);
      card.style.color = note.color;
      card.style.backgroundColor = hexToRgba(note.bgColor, 0.8);
      card.style.setProperty('--note-border', hexToRgba(note.borderColor, 0.72));
      card.style.setProperty('--blink-duration', `${note.blinkSec}s`);

      card.addEventListener('pointerdown', () => {
        selectedId = note.id;
        syncPanel();
      });

      const drag = document.createElement('button');
      drag.type = 'button';
      drag.className = 'note-drag-handle';
      drag.title = 'Drag to move';
      drag.textContent = '⋮⋮';
      drag.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectedId = note.id;
        const sRect = stage.getBoundingClientRect();
        const cRect = card.getBoundingClientRect();
        const sx = e.clientX;
        const sy = e.clientY;
        const ox = cRect.left - sRect.left;
        const oy = cRect.top - sRect.top;

        const onMove = (me) => {
          const nl = clamp(ox + (me.clientX - sx), 6, Math.max(6, sRect.width - cRect.width - 6));
          const nt = clamp(oy + (me.clientY - sy), 6, Math.max(6, sRect.height - 54));
          note.x = (nl / sRect.width) * 100;
          note.y = (nt / sRect.height) * 100;
          card.style.left = `${nl}px`;
          card.style.top = `${nt}px`;
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          render();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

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

      if (note.timerEnd) {
        const rem = Math.max(0, Math.ceil((note.timerEnd - Date.now()) / 1000));
        const pill = document.createElement('span');
        pill.className = 'note-timer-pill';
        pill.dataset.timerId = note.id;
        pill.textContent = `00:${String(rem).padStart(2, '0')}`;
        card.appendChild(pill);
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
          note.timerEnd = null;
          render();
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
        const cRect = card.getBoundingClientRect();
        const sRect = stage.getBoundingClientRect();
        const sx = e.clientX;
        const sy = e.clientY;
        const ow = cRect.width;
        const oh = cRect.height;

        const onMove = (me) => {
          note.width = Math.round(clamp(ow + (me.clientX - sx), 150, sRect.width - 20));
          note.height = Math.round(clamp(oh + (me.clientY - sy), 64, sRect.height - 20));
          card.style.width = `${note.width}px`;
          card.style.height = `${note.height}px`;
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          render();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      card.appendChild(resize);
      layer.appendChild(card);
    }

    syncPanel();
    if (menuNoteId) syncMenu();
  }

  // Side panel events
  document.getElementById('demo-add-btn').addEventListener('click', () => {
    const id = `n-${Date.now()}`;
    notes.push({
      id,
      text: 'New floating note\nDrag me anywhere!',
      x: 10 + (notes.length % 4) * 8,
      y: 12 + (notes.length % 4) * 12,
      width: 220,
      height: null,
      zIndex: nextZ(),
      color: '#f2f8f9',
      bgColor: '#1b3a3e',
      borderColor: '#7ef2e6',
      hue: 175,
      opacity: 0.9,
      showBorder: true,
      textShadow: true,
      blink: false,
      blinkSec: 1.2,
      timerEnd: null,
      alerted: false,
    });
    selectedId = id;
    render();
  });

  textInput.addEventListener('input', () => {
    const note = getNote(selectedId);
    if (!note) return;
    note.text = textInput.value;
    render();
  });

  globalOpacityInput.addEventListener('input', () => {
    const pct = Number(globalOpacityInput.value);
    globalOpacityVal.textContent = `${pct}%`;
    layer.style.setProperty('--global-opacity', String(pct / 100));
  });

  blinkSecInput.addEventListener('input', () => {
    const note = getNote(selectedId);
    if (!note) return;
    note.blinkSec = Number(blinkSecInput.value);
    blinkSecVal.textContent = `${note.blinkSec.toFixed(1)}s`;
    render();
  });

  toggleBlinkBtn.addEventListener('click', () => {
    const note = getNote(selectedId);
    if (!note) return;
    note.blink = !note.blink;
    render();
  });

  toggleShadowBtn.addEventListener('click', () => {
    const note = getNote(selectedId);
    if (!note) return;
    note.textShadow = !note.textShadow;
    render();
  });

  document.getElementById('demo-timer-btn').addEventListener('click', () => {
    const note = getNote(selectedId);
    if (!note) return;
    note.alerted = false;
    note.timerEnd = Date.now() + 5000;
    render();
  });

  document.getElementById('demo-alarm-btn').addEventListener('click', () => {
    const note = getNote(selectedId);
    if (!note) return;
    note.timerEnd = null;
    note.alerted = true;
    note.blink = true;
    note.opacity = 1;
    render();
  });

  document.getElementById('demo-reset-btn').addEventListener('click', () => {
    closeMenu();
    notes = initialNotes();
    selectedId = notes[0].id;
    globalOpacityInput.value = '100';
    globalOpacityVal.textContent = '100%';
    layer.style.setProperty('--global-opacity', '1');
    render();
  });

  // Quick ... popup bindings (never auto-closes while editing!)
  qmHue.addEventListener('input', () => {
    const note = getNote(menuNoteId);
    if (!note) return;
    const h = Number(qmHue.value);
    note.hue = h;
    note.bgColor = hslToHex(h, 44, 17);
    note.borderColor = hslToHex(h, 58, 76);
    render();
  });
  qmText.addEventListener('input', () => {
    const note = getNote(menuNoteId);
    if (!note) return;
    note.color = qmText.value;
    render();
  });
  qmBg.addEventListener('input', () => {
    const note = getNote(menuNoteId);
    if (!note) return;
    note.bgColor = qmBg.value;
    render();
  });
  qmBorder.addEventListener('input', () => {
    const note = getNote(menuNoteId);
    if (!note) return;
    note.borderColor = qmBorder.value;
    render();
  });
  qmOpacity.addEventListener('input', () => {
    const note = getNote(menuNoteId);
    if (!note) return;
    note.opacity = Number(qmOpacity.value) / 100;
    render();
  });
  qmBorderToggle.addEventListener('click', () => {
    const note = getNote(menuNoteId);
    if (!note) return;
    note.showBorder = !note.showBorder;
    render();
  });
  document.getElementById('dqm-front').addEventListener('click', () => {
    const note = getNote(menuNoteId);
    if (!note) return;
    note.zIndex = nextZ();
    render();
  });
  document.getElementById('dqm-back').addEventListener('click', () => {
    const note = getNote(menuNoteId);
    if (!note) return;
    note.zIndex = 0;
    render();
  });
  document.getElementById('dqm-delete').addEventListener('click', () => {
    if (!menuNoteId) return;
    notes = notes.filter((n) => n.id !== menuNoteId);
    selectedId = notes[0] ? notes[0].id : null;
    closeMenu();
    render();
  });

  document.addEventListener('click', (e) => {
    if (menu.classList.contains('hidden')) return;
    if (!menu.contains(e.target) && !e.target.closest('.note-dots-btn')) {
      closeMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
  });

  // Copy buttons
  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = btn.getAttribute('data-copy') || '';
      try {
        await navigator.clipboard.writeText(text);
        const orig = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = orig; }, 1400);
      } catch {
        btn.textContent = 'Copy manually';
      }
    });
  });

  // Lightweight timer countdown tick
  setInterval(() => {
    let changed = false;
    const now = Date.now();
    for (const note of notes) {
      if (!note.timerEnd) continue;
      const rem = Math.max(0, Math.ceil((note.timerEnd - now) / 1000));
      const pill = layer.querySelector(`[data-timer-id="${note.id}"]`);
      if (pill) pill.textContent = `00:${String(rem).padStart(2, '0')}`;
      if (rem === 0) {
        note.timerEnd = null;
        note.alerted = true;
        note.blink = true;
        note.opacity = 1;
        changed = true;
      }
    }
    if (changed) render();
  }, 250);

  render();
})();
