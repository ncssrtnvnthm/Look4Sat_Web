import { create } from 'zustand';
import type { OrbitalPass } from '../../domain/types';
import { useSettingsStore, useSelectedStore, getAdjustedTime } from '../../data/stores';
import { getEntriesWithIds, getModesForIds } from '../../data/database';
import { calculatePasses, loadOrbitEngine } from '../../domain/wasmBridge';
import { formatPassTime } from '../../lib/time';

const CHUNK_SIZE = 8;   // satellites per chunk — keep UI responsive
const YIELD_MS = 1;     // yield to event loop between chunks

interface PassesState {
  isPassesDialogShown: boolean;
  isRefreshing: boolean;
  nextPass: OrbitalPass | null;
  selectedPass: OrbitalPass | null;
  now: number;
  calculationFailed: boolean;
  /** Distinct radio modes available for filtering (from the transceiver DB). */
  availableModes: string[];
  itemsList: OrbitalPass[];
  shouldSeeWhatsNew: boolean;
  /** Pass calculation progress — processed satellite count */
  calcProgress: number;
  calcTotal: number;

  refreshPasses: () => Promise<void>;
  cancelRefresh: () => void;
  tickTimers: () => void;
  dismissWhatsNew: () => void;
  selectPass: (pass: OrbitalPass | null) => void;
  togglePassesDialog: () => void;
}

/** Format an epoch-ms time as HH:MM in UTC or local (for sun times). */
export function formatSunTime(ms: number, isUtc: boolean): string {
  if (ms <= 0) return '—';
  return formatPassTime(ms, isUtc).substring(0, 5);
}

// Monotonic token invalidating in-flight refreshes when cancelled or restarted.
let refreshToken = 0;

export const usePassesStore = create<PassesState>()((set, get) => ({
  isPassesDialogShown: false,
  isRefreshing: true,
  nextPass: null,
  selectedPass: null,
  now: getAdjustedTime(),
  calculationFailed: false,
  availableModes: [],
  itemsList: [],
  shouldSeeWhatsNew: false,
  calcProgress: 0,
  calcTotal: 0,

  refreshPasses: async () => {
    const token = ++refreshToken;
    set({ isRefreshing: true, calculationFailed: false, calcProgress: 0, calcTotal: 0 });

    try {
      const settings = useSettingsStore.getState();
      set({ shouldSeeWhatsNew: settings.otherSettings.shouldSeeWhatsNew });

      const selectedIds = useSelectedStore.getState().selectedIds;
      const [entries, modesById, engine] = await Promise.all([
        getEntriesWithIds(selectedIds),
        getModesForIds(selectedIds),
        loadOrbitEngine(),
      ]);
      if (token !== refreshToken) return;
      const { latitude, longitude, altitude } = settings.stationPosition;
      if (!engine) throw new Error('Failed to load the orbit engine');
      const { hoursAhead, minElevation, showDeepSpace, selectedModes } = settings.passesSettings;
      const now = getAdjustedTime();
      const endTime = now + hoursAhead * 3600000;

      // Distinct radio modes available for the selected satellites (filter UI).
      const availableModes = new Set(selectedModes);
      for (const modes of modesById.values()) {
        for (const mode of modes) availableModes.add(mode);
      }
      const toProcess = entries.filter((entry) => {
        if (!showDeepSpace && entry.isDeepSpace) return false;
        const modes = modesById.get(entry.catnum);
        return !selectedModes.length || selectedModes.some((mode) => modes?.has(mode));
      });

      const total = toProcess.length;
      set({ calcTotal: total, availableModes: [...availableModes].sort() });

      const allPasses: OrbitalPass[] = [];
      let calculationFailed = false;

      // Process in chunks, yielding to the event loop between chunks
      for (let i = 0; i < total; i += CHUNK_SIZE) {
        if (token !== refreshToken) return;

        const chunk = toProcess.slice(i, i + CHUNK_SIZE);
        const results = await Promise.allSettled(
          chunk.map((entry) =>
            calculatePasses(
              JSON.stringify(entry),
              latitude, longitude, altitude,
              now, endTime, minElevation,
            ),
          ),
        );
        if (token !== refreshToken) return;

        for (const result of results) {
          if (result.status === 'fulfilled' && result.value.type === 'calculatePasses') {
            allPasses.push(...result.value.result);
          } else {
            calculationFailed = true;
          }
        }

        // Update progress and yield to event loop
        set({ calcProgress: Math.min(i + CHUNK_SIZE, total) });

        if (i + CHUNK_SIZE < total) {
          await new Promise((r) => setTimeout(r, YIELD_MS));
        }
      }

      if (token !== refreshToken) return;

      const finishedAt = getAdjustedTime();
      const itemsList = allPasses.filter((p) => p.losTime > finishedAt).sort((a, b) => a.aosTime - b.aosTime);
      const selected = get().selectedPass;
      const selectedPass = selected && itemsList.find((p) =>
        p.catNum === selected.catNum && p.aosTime < selected.losTime && p.losTime > selected.aosTime
      );
      set({
        isRefreshing: false,
        calculationFailed,
        itemsList,
        now: finishedAt,
        nextPass: itemsList.find((p) => p.aosTime > finishedAt) ?? itemsList[0] ?? null,
        selectedPass: selectedPass ?? null,
        calcProgress: total,
      });
    } catch (err) {
      console.error('Failed to refresh passes:', err);
      if (token === refreshToken) set({ isRefreshing: false, calculationFailed: true });
    }
  },

  tickTimers: () => {
    const { itemsList, selectedPass, nextPass } = get();
    if (!itemsList.length) return;
    const now = getAdjustedTime();

    // Sorted by start time. Only passes that have started can have expired.
    for (const pass of itemsList) {
      if (pass.aosTime > now) break;
      if (pass.losTime > now) continue;
      const remaining = itemsList.filter((p) => p.losTime > now);
      set({
        now,
        itemsList: remaining,
        selectedPass: selectedPass && selectedPass.losTime > now ? selectedPass : null,
        nextPass: nextPass && nextPass.losTime > now
          ? nextPass
          : remaining.find((p) => p.aosTime > now) ?? remaining[0] ?? null,
      });
      return;
    }
    set({ now });
  },

  cancelRefresh: () => {
    refreshToken++;
    // Hide the progress UI immediately; the in-flight run is token-guarded.
    set({ isRefreshing: false });
  },

  dismissWhatsNew: () => {
    useSettingsStore.getState().updateOtherSettings((s) => ({
      ...s,
      shouldSeeWhatsNew: false,
    }));
    set({ shouldSeeWhatsNew: false });
  },

  selectPass: (selectedPass) => {
    if (selectedPass) useSelectedStore.getState().viewSatellite(selectedPass.catNum);
    set({ selectedPass });
  },

  togglePassesDialog: () =>
    set((s) => ({ isPassesDialogShown: !s.isPassesDialogShown })),
}));
