import { afterEach, expect, it, vi } from 'vitest';
import type { OrbitalPass } from '../../domain/types';
import { usePassesStore } from './passesStore';

function pass(aosTime: number, losTime: number): OrbitalPass {
  return {
    catNum: 25544, name: 'ISS', aosTime, losTime, aosAzimuth: 0, losAzimuth: 180,
    altitude: 420, maxElevation: 45, isDeepSpace: false, hasDecayed: false,
  };
}

afterEach(() => {
  vi.useRealTimers();
  usePassesStore.setState(usePassesStore.getInitialState());
});

it('keeps the same list while ticking and removes a shorter overlapping pass first', () => {
  vi.useFakeTimers();
  const active = pass(1000, 5000);
  const shorter = { ...pass(2000, 3000), catNum: 25994, name: 'Terra' };
  const itemsList = [active, shorter, pass(6000, 7000)];
  usePassesStore.setState({ itemsList, nextPass: active, selectedPass: shorter });

  vi.setSystemTime(2500);
  usePassesStore.getState().tickTimers();
  expect(usePassesStore.getState().itemsList).toBe(itemsList);
  expect(usePassesStore.getState().now).toBe(2500);

  vi.setSystemTime(3000);
  usePassesStore.getState().tickTimers();
  expect(usePassesStore.getState().itemsList).toEqual([active, itemsList[2]]);
  expect(usePassesStore.getState().selectedPass).toBeNull();
  expect(usePassesStore.getState().nextPass).toBe(active);

  vi.setSystemTime(8000);
  usePassesStore.getState().tickTimers();
  expect(usePassesStore.getState().itemsList).toEqual([]);
  expect(usePassesStore.getState().nextPass).toBeNull();
});
