import fs from 'node:fs';
import path from 'node:path';
import { Menu, nativeImage, Tray } from 'electron';
import { APP_NAME } from '../shared/constants';

export interface TrayCallbacks {
  getOverlayVisible: () => boolean;
  getInteractiveMode: () => boolean;
  onToggleOverlay: () => void;
  onOpenEditor: () => void;
  onToggleInteractive: () => void;
  onPauseAllTimers: () => void;
  onQuit: () => void;
}

function createTrayIcon(): Electron.NativeImage {
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png');
  if (fs.existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) {
      return img.resize({ width: 16, height: 16 });
    }
  }

  // Fallback 16x16 local bitmap if assets/icon.png is unavailable.
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const inOuter = x >= 1 && x <= 14 && y >= 2 && y <= 13;
      const inLine1 = x >= 4 && x <= 11 && y >= 6 && y <= 7;
      const inLine2 = x >= 4 && x <= 9 && y >= 9 && y <= 10;
      if (inLine1 || inLine2) {
        buf[idx] = 255;
        buf[idx + 1] = 255;
        buf[idx + 2] = 255;
        buf[idx + 3] = 255;
      } else if (inOuter) {
        buf[idx] = 29;
        buf[idx + 1] = 138;
        buf[idx + 2] = 132;
        buf[idx + 3] = 255;
      } else {
        buf[idx + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBuffer(buf, { width: size, height: size });
}

export class TrayController {
  private readonly tray: Tray;
  private readonly callbacks: TrayCallbacks;

  constructor(callbacks: TrayCallbacks) {
    this.callbacks = callbacks;
    this.tray = new Tray(createTrayIcon());
    this.tray.setToolTip(`${APP_NAME} — Click-through notes overlay`);
    this.tray.on('click', () => this.callbacks.onOpenEditor());
    this.refresh();
  }

  refresh(): void {
    const menu = Menu.buildFromTemplate([
      {
        label: this.callbacks.getOverlayVisible() ? 'Hide Overlay' : 'Show Overlay',
        click: () => this.callbacks.onToggleOverlay(),
      },
      {
        label: 'Open Editor',
        click: () => this.callbacks.onOpenEditor(),
      },
      {
        label: 'Move / Resize Mode',
        type: 'checkbox',
        checked: this.callbacks.getInteractiveMode(),
        click: () => this.callbacks.onToggleInteractive(),
      },
      {
        label: 'Pause All Timers',
        click: () => this.callbacks.onPauseAllTimers(),
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => this.callbacks.onQuit(),
      },
    ]);
    this.tray.setContextMenu(menu);
  }

  destroy(): void {
    this.tray.destroy();
  }
}
