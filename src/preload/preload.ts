import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  DisplayBoundsInfo,
  DisplayInfo,
  HistoryPageResult,
  HistorySearchResult,
  NotePatch,
  OverlayStatePayload,
  SettingsPatch,
  MemoApi,
  MemoStore,
  TimerAction,
} from '../shared/types';

const api: MemoApi = {
  getStore: (): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:get-store') as Promise<MemoStore>,
  getOverlayState: (): Promise<OverlayStatePayload> =>
    ipcRenderer.invoke('memo:get-overlay-state') as Promise<OverlayStatePayload>,
  getDisplayInfo: (): Promise<DisplayBoundsInfo> =>
    ipcRenderer.invoke('memo:get-display-info') as Promise<DisplayBoundsInfo>,
  getDisplays: (): Promise<DisplayInfo[]> =>
    ipcRenderer.invoke('memo:get-displays') as Promise<DisplayInfo[]>,
  createNote: (): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:create-note') as Promise<MemoStore>,
  duplicateNote: (id: string): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:duplicate-note', id) as Promise<MemoStore>,
  deleteNote: (id: string): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:delete-note', id) as Promise<MemoStore>,
  updateNote: (id: string, patch: NotePatch): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:update-note', id, patch) as Promise<MemoStore>,
  timerAction: (id: string, action: TimerAction): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:timer-action', id, action) as Promise<MemoStore>,
  dismissAlert: (id: string): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:dismiss-alert', id) as Promise<MemoStore>,
  historyList: (offset: number, limit: number): Promise<HistoryPageResult> =>
    ipcRenderer.invoke('history:list', offset, limit) as Promise<HistoryPageResult>,
  historySearch: (query: string): Promise<HistorySearchResult> =>
    ipcRenderer.invoke('history:search', query) as Promise<HistorySearchResult>,
  historyRestore: (id: string): Promise<{ store: MemoStore; restored: boolean }> =>
    ipcRenderer.invoke('history:restore', id) as Promise<{
      store: MemoStore;
      restored: boolean;
    }>,
  historyDeleteForever: (id: string): Promise<boolean> =>
    ipcRenderer.invoke('history:deleteForever', id) as Promise<boolean>,
  historyClearAll: (): Promise<MemoStore> =>
    ipcRenderer.invoke('history:clearAll') as Promise<MemoStore>,
  bringToFront: (id: string): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:bring-to-front', id) as Promise<MemoStore>,
  sendToBack: (id: string): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:send-to-back', id) as Promise<MemoStore>,
  updateSettings: (patch: SettingsPatch): Promise<MemoStore> =>
    ipcRenderer.invoke('memo:update-settings', patch) as Promise<MemoStore>,
  setInteractiveMode: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('memo:set-interactive-mode', enabled) as Promise<boolean>,
  setOverlayIgnoreMouse: (ignore: boolean): void => {
    ipcRenderer.send('memo:overlay-ignore-mouse', ignore);
  },
  setOverlayOnTop: (onTop: boolean): void => {
    ipcRenderer.send('memo:overlay-on-top', onTop);
  },
  openEditorForNote: (id: string): Promise<void> =>
    ipcRenderer.invoke('memo:open-editor-for-note', id) as Promise<void>,
  exportJson: (): Promise<boolean> =>
    ipcRenderer.invoke('memo:export-json') as Promise<boolean>,
  importJson: (): Promise<MemoStore | null> =>
    ipcRenderer.invoke('memo:import-json') as Promise<MemoStore | null>,
  onOverlayState: (cb: (state: OverlayStatePayload) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, state: OverlayStatePayload): void => cb(state);
    ipcRenderer.on('memo:overlay-state', listener);
    return () => ipcRenderer.removeListener('memo:overlay-state', listener);
  },
  onStoreChanged: (cb: (store: MemoStore) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, store: MemoStore): void => cb(store);
    ipcRenderer.on('memo:store-changed', listener);
    return () => ipcRenderer.removeListener('memo:store-changed', listener);
  },
  onInteractiveModeChanged: (cb: (enabled: boolean) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, enabled: boolean): void => cb(enabled);
    ipcRenderer.on('memo:interactive-mode', listener);
    return () => ipcRenderer.removeListener('memo:interactive-mode', listener);
  },
  onSelectNote: (cb: (id: string) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, id: string): void => cb(id);
    ipcRenderer.on('memo:select-note', listener);
    return () => ipcRenderer.removeListener('memo:select-note', listener);
  },
};

contextBridge.exposeInMainWorld('api', api);
