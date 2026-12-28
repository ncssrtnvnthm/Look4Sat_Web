import { create } from 'zustand';
import type { GeoPos, OrbitalData } from '../../domain/types';
import { useSettingsStore, useSelectedStore, getAdjustedTime } from '../../data/stores';
import { getEntriesWithIds } from '../../data/database';
import { getSunPosition, getMoonPosition, getTrack } from '../../domain/wasmBridge';

interface MapState {
  selectedSat: OrbitalData | null;
  /** Ground track segments (split at dateline). Each segment is [lat, lng][] */
  trackSegments: [number, number][][];
  allSatellites: OrbitalData[];
  sunLat: number;
  sunLon: number;
  moonLat: number;
  moonLon: number;
  selectedIndex: number;
  initMap: () => () => void;
  selectSatellite: (index: number) => void;
}

export const useMapStore = create<MapState>()((set, get) => ({
  selectedSat: null,
  trackSegments: [],
  allSatellites: [],
  sunLat: NaN,
  sunLon: NaN,
  moonLat: NaN,
  moonLon: NaN,
  selectedIndex: 0,

  initMap: () => {
    let cancelled = false;
    const { selectedIds } = useSelectedStore.getState();
    getEntriesWithIds(selectedIds).then((allSatellites) => {
      if (cancelled) return;
      const viewedId = selectedIds[useSelectedStore.getState().viewedSatIndex];
      const selectedIndex = Math.max(0, allSatellites.findIndex((sat) => sat.catnum === viewedId));
      set({ allSatellites, selectedIndex, selectedSat: allSatellites[selectedIndex] ?? null });
    });

    updateSunMoon();
    const timer = window.setInterval(updateSunMoon, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      set({ selectedSat: null, allSatellites: [], trackSegments: [] });
    };
  },

  selectSatellite: (index) => {
    const { allSatellites } = get();
    if (!allSatellites.length) return;
    const selectedIndex = (index + allSatellites.length) % allSatellites.length;
    const selectedSat = allSatellites[selectedIndex];
    useSelectedStore.getState().viewSatellite(selectedSat.catnum);
    set({ selectedIndex, selectedSat });
  },
}));

let trackToken = 0;

export function startTrack(sat: OrbitalData, pos: GeoPos) {
  computeTrack(sat, pos);
  return () => {
    trackToken++;
    useMapStore.setState({ trackSegments: [] });
  };
}

/**
 * Compute ground track for the selected satellite, ported from
 * Android MapViewModel.getSatTrack().
 *
 * The bridge computes the samples in one call (batched), then the
 * result is split into segments at ±180° longitude crossings.
 */
async function computeTrack(sat: OrbitalData, pos: GeoPos, attempt = 0) {
  const token = ++trackToken;

  const orbitalDataJson = JSON.stringify(sat);
  const now = getAdjustedTime();
  const durationMs = sat.orbitalPeriod * 2.4 * 60000;
  const endTime = now + durationMs;
  const stepMs = 15000; // 15-second steps matching Android

  const resp = await getTrack(orbitalDataJson, pos.latitude, pos.longitude, pos.altitude, now, endTime, stepMs);
  if (token !== trackToken) return; // superseded by a newer selection

  if (resp.type !== 'getTrack') {
    // Bridge not loaded yet — retry a few times if still the current satellite
    if (attempt < 5) {
      setTimeout(() => {
        if (trackToken === token) computeTrack(sat, pos, attempt + 1);
      }, 2000);
    }
    return;
  }

  const segments: [number, number][][] = [];
  let currentSegment: [number, number][] = [];
  let prevLon: number | null = null;

  for (const p of resp.result) {
    let lon = p.longitude;
    while (lon > 180) lon -= 360;
    while (lon < -180) lon += 360;
    const lat = p.latitude;

    // Dateline crossing detection (matches Android logic)
    if (prevLon !== null) {
      if (prevLon < -170 && lon > 170) {
        currentSegment.push([lat, -180]);
        segments.push(currentSegment);
        currentSegment = [[lat, 180]];
      } else if (prevLon > 170 && lon < -170) {
        currentSegment.push([lat, 180]);
        segments.push(currentSegment);
        currentSegment = [[lat, -180]];
      }
    }

    currentSegment.push([lat, lon]);
    prevLon = lon;
  }

  if (currentSegment.length > 0) {
    segments.push(currentSegment);
  }

  if (token !== trackToken) return;
  useMapStore.setState({ trackSegments: segments });
}

async function updateSunMoon() {
  try {
    const { latitude, longitude } = useSettingsStore.getState().stationPosition;
    const now = getAdjustedTime();
    const [sunResp, moonResp] = await Promise.all([
      getSunPosition(latitude, longitude, now),
      getMoonPosition(latitude, longitude, now),
    ]);
    const updates: Partial<MapState> = {};
    if (sunResp.type === 'getSunPosition') {
      updates.sunLat = sunResp.result.latitude;
      updates.sunLon = sunResp.result.longitude;
    }
    if (moonResp.type === 'getMoonPosition') {
      updates.moonLat = moonResp.result.latitude;
      updates.moonLon = moonResp.result.longitude;
    }
    if (Object.keys(updates).length > 0) useMapStore.setState(updates);
  } catch { /* ignore */ }
}
