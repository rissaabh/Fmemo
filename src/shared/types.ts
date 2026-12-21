export type TimerOnFinish = 'blink' | 'setOpacity100' | 'both' | 'hide';

export interface NoteTimer {
  durationSec: number;
  elapsedBeforePauseSec: number;
  onFinish: TimerOnFinish;
  running: boolean;
  startedAt: number | null;
  finished: boolean;
}

export interface NoteBlink {
  enabled: boolean;
  intervalMs: number;
  minOpacity: number;
  maxOpacity: number;
}

export interface NoteAlarm {
  enabled: boolean;
  timeHHMM: string; // "HH:MM" in local OS time (24h)
  lastTriggeredDate: string | null; // "YYYY-MM-DD" so it fires once per day
  triggered: boolean;
}

export interface NoteItem {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number | null;
  zIndex: number;
  fontSize: number;
  fontFamily: string;
  color: string;
  bgColor: string;
  borderColor: string;
  hue: number;
  opacity: number;
  bold: boolean;
  showBorder: boolean;
  softBg: boolean;
  textShadow: boolean;
  visible: boolean;
  timer: NoteTimer;
  blink: NoteBlink;
  alarm: NoteAlarm;
}

export interface EditorTheme {
  hue: number;
  tone: number;
  accentColor: string;
  bgColor: string;
}

export type ArchiveReason = 'deleted' | 'completed';

export interface ArchivedNote {
  id: string;
  reason: ArchiveReason;
  archivedAt: number; // epoch ms
  note: NoteItem;
}

export interface HistoryFile {
  schemaVersion: 1;
  records: ArchivedNote[];
}

export interface HistoryPageResult {
  items: ArchivedNote[];
  total: number;
  hasMore: boolean;
}

export interface HistorySearchResult {
  items: ArchivedNote[];
  total: number;
}

export interface DisplayInfo {
  id: number;
  label: string;
  width: number;
  height: number;
  isPrimary: boolean;
}

export interface AppSettings {
  overlayVisible: boolean;
  globalOpacity: number;
  selectedDisplayId: number | null;
  launchAtStartup: boolean;
  saveHistory: boolean;
  historyRetentionDays: number | null; // null = OFF
  editorTheme: EditorTheme;
  defaults: {
    x: number;
    width: number;
    fontSize: number;
    fontFamily: string;
    opacity: number;
    showBorder: boolean;
    softBg: boolean;
    textShadow: boolean;
  };
}

export interface MemoStore {
  schemaVersion: 1;
  settings: AppSettings;
  notes: NoteItem[];
  archive: ArchivedNote[]; // capped at 30, newest first
}

export interface OverlayStatePayload {
  notes: NoteItem[];
  overlayVisible: boolean;
  globalOpacity: number;
  interactiveMode: boolean;
}

export type NotePatch = Partial<
  Pick<
    NoteItem,
    | 'text'
    | 'x'
    | 'y'
    | 'width'
    | 'height'
    | 'zIndex'
    | 'fontSize'
    | 'fontFamily'
    | 'color'
    | 'bgColor'
    | 'borderColor'
    | 'hue'
    | 'opacity'
    | 'bold'
    | 'showBorder'
    | 'softBg'
    | 'textShadow'
    | 'visible'
    | 'timer'
    | 'blink'
    | 'alarm'
  >
>;

export type TimerAction = 'start' | 'pause' | 'reset';

export type SettingsPatch = Partial<
  Pick<
    AppSettings,
    | 'overlayVisible'
    | 'globalOpacity'
    | 'editorTheme'
    | 'selectedDisplayId'
    | 'launchAtStartup'
    | 'saveHistory'
    | 'historyRetentionDays'
  >
>;

export interface DisplayBoundsInfo {
  width: number;
  height: number;
}

export interface MemoApi {
  getStore: () => Promise<MemoStore>;
  getOverlayState: () => Promise<OverlayStatePayload>;
  getDisplayInfo: () => Promise<DisplayBoundsInfo>;
  getDisplays: () => Promise<DisplayInfo[]>;
  createNote: () => Promise<MemoStore>;
  duplicateNote: (id: string) => Promise<MemoStore>;
  deleteNote: (id: string) => Promise<MemoStore>;
  updateNote: (id: string, patch: NotePatch) => Promise<MemoStore>;
  timerAction: (id: string, action: TimerAction) => Promise<MemoStore>;
  dismissAlert: (id: string) => Promise<MemoStore>;
  historyList: (offset: number, limit: number) => Promise<HistoryPageResult>;
  historySearch: (query: string) => Promise<HistorySearchResult>;
  historyRestore: (id: string) => Promise<{ store: MemoStore; restored: boolean }>;
  historyDeleteForever: (id: string) => Promise<boolean>;
  historyClearAll: () => Promise<MemoStore>;
  bringToFront: (id: string) => Promise<MemoStore>;
  sendToBack: (id: string) => Promise<MemoStore>;
  updateSettings: (patch: SettingsPatch) => Promise<MemoStore>;
  setInteractiveMode: (enabled: boolean) => Promise<boolean>;
  setOverlayIgnoreMouse: (ignore: boolean) => void;
  setOverlayOnTop: (onTop: boolean) => void;
  openEditorForNote: (id: string) => Promise<void>;
  exportJson: () => Promise<boolean>;
  importJson: () => Promise<MemoStore | null>;
  onOverlayState: (cb: (state: OverlayStatePayload) => void) => () => void;
  onStoreChanged: (cb: (store: MemoStore) => void) => () => void;
  onInteractiveModeChanged: (cb: (enabled: boolean) => void) => () => void;
  onSelectNote: (cb: (id: string) => void) => () => void;
}

declare global {
  interface Window {
    api: MemoApi;
  }
}
