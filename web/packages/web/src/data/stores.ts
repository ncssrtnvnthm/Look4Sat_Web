import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  OtherSettings,
  PassesSettings,
  DataSourcesSettings,
  GeoPos,
  DatabaseState,
} from '../domain/types';

// ── Default values mirroring Android defaults ──

const DEFAULT_OTHER: OtherSettings = {
  stateOfSensors: false,
  stateOfSweep: true,
  stateOfUtc: false,
  stateOfLightTheme: false,
  stateOfNightMode: false,
  shouldSeeWarning: true,
  shouldSeeWhatsNew: false,
  timeOffsetMinutes: 0,
};

const DEFAULT_PASSES: PassesSettings = {
  showDeepSpace: true,
  hoursAhead: 12,
  minElevation: 16,
  selectedModes: [],
};

const DEFAULT_DATA_SOURCES: DataSourcesSettings = {
  transceiversUrl: 'https://db.satnogs.org/api/transmitters/?format=json',
  satelliteSources: [], // empty = use the built-in Celestrak group list
};

const DEFAULT_POSITION: GeoPos = {
  latitude: 0,
  longitude: 0,
  altitude: 0,
};

// Some location providers report -Number.MAX_VALUE instead of null for unknown altitude.
// Allow below-sea-level stations and airborne observers. Values are in metres.
export function isStationAltitude(value: unknown): value is number {
  return typeof value === 'number' && value >= -1000 && value <= 100000;
}

function normalizeStation(position: GeoPos): GeoPos {
  return isStationAltitude(position.altitude) ? position : { ...position, altitude: 0 };
}

const DEFAULT_DATABASE_STATE: DatabaseState = {
  numberOfRadios: 0,
  numberOfSatellites: 0,
  updateTimestamp: 0,
};

// ── Store interfaces ──

interface SelectedState {
  selectedIds: number[];
  selectedTypes: string[];
  /** Index of the satellite currently viewed on map/radar (shared between pages). */
  viewedSatIndex: number;
  setSelectedIds: (ids: number[]) => void;
  setSelectedTypes: (types: string[]) => void;
  viewSatellite: (catnum: number) => void;
}

export interface SettingsState {
  // Sub-states
  otherSettings: OtherSettings;
  passesSettings: PassesSettings;
  dataSourcesSettings: DataSourcesSettings;
  stationPosition: GeoPos;
  hasStation: boolean;
  databaseState: DatabaseState;
  appVersionName: string;

  // Actions
  updateOtherSettings: (transform: (s: OtherSettings) => OtherSettings) => void;
  setPassesSettings: (settings: PassesSettings) => void;
  updateDataSourcesSettings: (settings: DataSourcesSettings) => void;
  setStationPosition: (pos: GeoPos) => void;
  updateDatabaseState: (state: DatabaseState) => void;
}

// ── Stores ──

export const useSelectedStore = create<SelectedState>()(
  persist(
    (set, get) => ({
      selectedIds: [],
      selectedTypes: [],
      viewedSatIndex: 0,
      setSelectedIds: (ids) => set({ selectedIds: ids }),
      setSelectedTypes: (types) => set({ selectedTypes: types }),
      viewSatellite: (catnum) => {
        // The map and radar can have fewer entries than the persisted selection.
        const { selectedIds, viewedSatIndex } = get();
        const index = selectedIds.indexOf(catnum);
        if (index >= 0 && index !== viewedSatIndex) set({ viewedSatIndex: index });
      },
    }),
    { name: 'look4sat-selected' },
  ),
);

/**
 * Merge persisted settings over the current state, filling missing fields of
 * sub-objects from defaults. Older saved settings (before a field was added,
 * e.g. satelliteSources) would otherwise replace the whole sub-object and
 * crash on access (e.g. `.satelliteSources.length`). Exported for tests.
 */
export function migrateSettings(persisted: unknown, current: SettingsState): SettingsState {
  const p = (persisted ?? {}) as Partial<SettingsState>;
  return {
    ...current,
    ...p,
    stationPosition: normalizeStation(p.stationPosition ?? current.stationPosition),
    hasStation: p.hasStation ?? Boolean(p.stationPosition?.latitude || p.stationPosition?.longitude),
    dataSourcesSettings: { ...DEFAULT_DATA_SOURCES, ...p.dataSourcesSettings },
    otherSettings: { ...DEFAULT_OTHER, ...p.otherSettings },
    passesSettings: { ...DEFAULT_PASSES, ...p.passesSettings },
  };
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      otherSettings: DEFAULT_OTHER,
      passesSettings: DEFAULT_PASSES,
      dataSourcesSettings: DEFAULT_DATA_SOURCES,
      stationPosition: DEFAULT_POSITION,
      hasStation: false,
      databaseState: DEFAULT_DATABASE_STATE,
      appVersionName: '4.4.3',

      updateOtherSettings: (transform) =>
        set((s) => ({ otherSettings: transform(s.otherSettings) })),
      setPassesSettings: (settings) => set({ passesSettings: settings }),
      updateDataSourcesSettings: (settings) => set({ dataSourcesSettings: settings }),
      setStationPosition: (pos) => set({ stationPosition: normalizeStation(pos), hasStation: true }),
      updateDatabaseState: (state) => set({ databaseState: state }),
    }),
    {
      name: 'look4sat-settings',
      merge: migrateSettings,
    },
  ),
);

/** Get current time adjusted by the user's time offset setting (milliseconds). */
export function getAdjustedTime(): number {
  const offset = useSettingsStore.getState().otherSettings.timeOffsetMinutes ?? 0;
  return Date.now() + offset * 60000;
}
