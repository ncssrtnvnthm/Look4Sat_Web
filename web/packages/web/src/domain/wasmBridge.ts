// ── Wasm bridge: calls Kotlin/JS SGP4 functions exposed as globals ──
// The UMD bundle is shared by the first requests for passes, radar or the map.
// (built from web/packages/domain/src/jsMain — see JsBridge.kt).

import type { OrbitalPass } from './types';
import type { WasmOrbitalPos, WasmSunPosition, WasmMoonPosition, WasmTrackPoint, WasmSunTimes } from './wasmTypes';

interface WasmModule {
  look4satGetPosition(orbitalDataJson: string, lat: number, lon: number, alt: number, timeMs: number): string;
  look4satGetSunPosition(lat: number, lon: number, timeMs: number): string;
  look4satGetMoonPosition(lat: number, lon: number, timeMs: number): string;
  look4satGetSunTimes(lat: number, lon: number, timeMs: number): string;
  look4satCalculatePasses(orbitalDataJson: string, lat: number, lon: number, alt: number, startTimeMs: number, endTimeMs: number, minElevation: number): string;
  look4satGetTrack(orbitalDataJson: string, lat: number, lon: number, alt: number, startTimeMs: number, endTimeMs: number, stepMs: number): string;
}

declare global {
  interface Window {
    domain?: { com: { rtbishop: { look4sat: { core: { domain: WasmModule } } } } };
  }
}

let loading: Promise<WasmModule | null> | undefined;

export function loadOrbitEngine(): Promise<WasmModule | null> {
  loading ??= new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = `${import.meta.env.BASE_URL}wasm/domain.js`;
    const finish = () => {
      const module = window.domain?.com?.rtbishop?.look4sat?.core?.domain;
      if (!module) loading = undefined; // Allow a later refresh to retry.
      script.remove();
      resolve(module ?? null);
    };
    script.onload = finish;
    script.onerror = finish;
    document.head.append(script);
  });
  return loading;
}

// ── Public API — direct calls (no worker) ──

export async function getPosition(
  orbitalDataJson: string, lat: number, lon: number, alt: number, timeMs: number,
): Promise<{ type: 'getPosition'; result: WasmOrbitalPos | null } | { type: 'error' }> {
  const w = await loadOrbitEngine();
  if (!w) return { type: 'error' };
  try {
    const json = w.look4satGetPosition(orbitalDataJson, lat, lon, alt, timeMs);
    if (json === 'null') {
      console.warn('[wasm] getPosition returned null');
      return { type: 'getPosition', result: null };
    }
    const result: WasmOrbitalPos = JSON.parse(json);
    return { type: 'getPosition', result };
  } catch (e) {
    console.error('[wasm] getPosition error:', e);
    return { type: 'error' };
  }
}

export async function getSunPosition(lat: number, lon: number, timeMs: number) {
  const w = await loadOrbitEngine();
  if (!w) return { type: 'error' as const };
  try {
    const result: WasmSunPosition = JSON.parse(w.look4satGetSunPosition(lat, lon, timeMs));
    return { type: 'getSunPosition' as const, result };
  } catch { return { type: 'error' as const }; }
}

export async function getMoonPosition(lat: number, lon: number, timeMs: number) {
  const w = await loadOrbitEngine();
  if (!w) return { type: 'error' as const };
  try {
    const result: WasmMoonPosition = JSON.parse(w.look4satGetMoonPosition(lat, lon, timeMs));
    return { type: 'getMoonPosition' as const, result };
  } catch { return { type: 'error' as const }; }
}

/** Next sunrise/sunset (epoch ms) for the observer from a start time. */
export async function getSunTimes(lat: number, lon: number, timeMs: number) {
  const w = await loadOrbitEngine();
  if (!w) return { type: 'error' as const };
  try {
    const result: WasmSunTimes = JSON.parse(w.look4satGetSunTimes(lat, lon, timeMs));
    return { type: 'getSunTimes' as const, result };
  } catch { return { type: 'error' as const }; }
}

export async function calculatePasses(
  orbitalDataJson: string, lat: number, lon: number, alt: number,
  startTimeMs: number, endTimeMs: number, minElevation: number,
) {
  const w = await loadOrbitEngine();
  if (!w) return { type: 'error' as const };
  try {
    const json = w.look4satCalculatePasses(orbitalDataJson, lat, lon, alt, startTimeMs, endTimeMs, minElevation);
    const parsed = JSON.parse(json) as { passes: OrbitalPass[] };
    return { type: 'calculatePasses' as const, result: parsed.passes };
  } catch (e) {
    console.error('[wasm] calculatePasses error:', e);
    return { type: 'error' as const };
  }
}

/** Ground-track points computed in one bridge call (avoids thousands of round-trips). */
export async function getTrack(
  orbitalDataJson: string, lat: number, lon: number, alt: number,
  startTimeMs: number, endTimeMs: number, stepMs: number,
) {
  const w = await loadOrbitEngine();
  if (!w) return { type: 'error' as const };
  try {
    const json = w.look4satGetTrack(orbitalDataJson, lat, lon, alt, startTimeMs, endTimeMs, stepMs);
    const parsed = JSON.parse(json) as { points: WasmTrackPoint[] };
    return { type: 'getTrack' as const, result: parsed.points };
  } catch (e) {
    console.error('[wasm] getTrack error:', e);
    return { type: 'error' as const };
  }
}
