import { lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { MainLayout } from '../presentation/MainLayout';
import { PassesPage } from '../features/passes/PassesPage';
import { useSettingsStore } from '../data/stores';

const SatellitesPage = lazy(() => import('../features/satellites/SatellitesPage'));
const RadarPage = lazy(() => import('../features/radar/RadarPage'));
const MapPage = lazy(() => import('../features/map/MapPage'));
const StatusPage = lazy(() => import('../features/status/StatusPage'));
const SettingsPage = lazy(() => import('../features/settings/SettingsPage'));

const BASENAME = import.meta.env.BASE_URL.replace(/\/$/, '');

function ThemeProvider() {
  const otherSettings = useSettingsStore((s) => s.otherSettings);

  useEffect(() => {
    const root = document.documentElement;
    if (otherSettings.stateOfLightTheme) {
      root.setAttribute('data-theme', 'light');
    } else {
      root.removeAttribute('data-theme');
    }
  }, [otherSettings.stateOfLightTheme]);

  useEffect(() => {
    const root = document.documentElement;
    if (otherSettings.stateOfNightMode) {
      root.setAttribute('data-night-mode', 'true');
    } else {
      root.removeAttribute('data-night-mode');
    }
  }, [otherSettings.stateOfNightMode]);

  return null;
}

export function App() {
  return (
    <BrowserRouter basename={BASENAME}>
      <ThemeProvider />
      <Routes>
        <Route element={<MainLayout />}>
          <Route index element={<Navigate to="/passes" replace />} />
          <Route path="satellites" element={<SatellitesPage />} />
          <Route path="passes" element={<PassesPage />} />
          <Route path="radar" element={<RadarPage />} />
          <Route path="map" element={<MapPage />} />
          <Route path="status" element={<StatusPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
