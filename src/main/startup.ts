import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import { APP_NAME } from '../shared/constants';

function getLinuxDesktopPath(): string {
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdgConfig, 'autostart', 'fmemo.desktop');
}

export function applyLaunchAtStartup(enabled: boolean): void {
  if (process.platform === 'linux') {
    const desktopFile = getLinuxDesktopPath();
    if (!enabled) {
      try {
        if (fs.existsSync(desktopFile)) {
          fs.unlinkSync(desktopFile);
        }
      } catch {
        // Ignore removal error.
      }
      return;
    }

    const execPath = process.execPath.replace(/"/g, '\\"');
    const content = [
      '[Desktop Entry]',
      'Type=Application',
      `Name=${APP_NAME}`,
      'Comment=Local click-through screen overlay for quick notes',
      `Exec="${execPath}"`,
      'Terminal=false',
      'Categories=Utility;',
      'X-GNOME-Autostart-enabled=true',
      '',
    ].join('\n');

    fs.mkdirSync(path.dirname(desktopFile), { recursive: true });
    fs.writeFileSync(desktopFile, content, 'utf8');
    return;
  }

  // Windows & macOS
  if (app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: enabled });
  } else {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: process.execPath,
      args: [app.getAppPath()],
    });
  }
}
