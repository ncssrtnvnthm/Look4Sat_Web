import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getEntriesWithIds } from '../../data/database';
import { fetchAndStoreSatelliteData, SATELLITE_DATA_URLS } from '../../data/satelliteData';
import { useSelectedStore, useSettingsStore } from '../../data/stores';
import type { GeoPos } from '../../domain/types';
import styles from './PassesPage.module.css';

// ISS, Hubble, Terra, Aqua, NOAA 20, Suomi NPP and Landsat 8.
const starterIds = [25544, 20580, 25994, 27424, 43013, 37849, 39084];

export function QuickStart() {
  const hasStation = useSettingsStore((s) => s.hasStation);
  const hasSelection = useSelectedStore((s) => s.selectedIds.length > 0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [manual, setManual] = useState(!navigator.geolocation || !window.isSecureContext);

  async function start(position?: GeoPos) {
    setError('');
    if (position) useSettingsStore.getState().setStationPosition(position);
    setBusy('Loading satellite orbits…');
    try {
      const ids = hasSelection ? useSelectedStore.getState().selectedIds : starterIds;
      let entries = await getEntriesWithIds(ids);
      if (!entries.length) {
        await fetchAndStoreSatelliteData([hasSelection ? SATELLITE_DATA_URLS.All : SATELLITE_DATA_URLS.Brightest]);
        entries = await getEntriesWithIds(ids);
      }
      if (!entries.length) {
        setError('No matching satellites found. Retry online or import orbital data in Settings.');
        return;
      }
      if (!useSelectedStore.getState().selectedIds.length) {
        useSettingsStore.getState().setPassesSettings({
          hoursAhead: 24, minElevation: 5, showDeepSpace: true, selectedModes: [],
        });
        useSelectedStore.getState().setSelectedIds(entries.map((entry) => entry.catnum));
      }
    } catch {
      setError('Could not load satellite data. Check your connection and browser storage, then retry.');
    } finally {
      setBusy('');
    }
  }

  function locate() {
    setError('');
    setBusy('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => start({ latitude: coords.latitude, longitude: coords.longitude, altitude: coords.altitude ?? 0 }),
      () => {
        setBusy('');
        setManual(true);
        setError('Location unavailable. Enter your coordinates below or set a pin on the map.');
      },
      { timeout: 10000, maximumAge: 300000 },
    );
  }

  return (
    <section className={styles.setup}>
      {(!manual || hasStation) && <div className={styles.orbit} aria-hidden="true" />}
      <h1>Satellite passes near you</h1>
      {(!manual || hasStation) && <p>{hasSelection ? 'Track your selected satellites.' : 'See when the ISS and other bright satellites pass overhead in the next 24 hours.'}</p>}
      {!hasStation && <p>Your location is saved on this device.</p>}
      <button className={styles.start} disabled={!!busy} onClick={hasStation ? () => start() : locate}>
        {busy || (hasStation ? 'Load passes' : 'Use my location')}
      </button>
      <div role="status">{error}</div>
      {!hasStation && (
        <details open={manual} onToggle={(event) => setManual(event.currentTarget.open)}>
          <summary>Enter coordinates manually</summary>
          <form onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            start({ latitude: Number(data.get('lat')), longitude: Number(data.get('lon')), altitude: 0 });
          }}>
            <label>Latitude<input required type="number" step="any" name="lat" min="-90" max="90" placeholder="47.4979" /></label>
            <label>Longitude<input required type="number" step="any" name="lon" min="-180" max="180" placeholder="19.0402" /></label>
            <button className={styles.start} disabled={!!busy}>Show passes</button>
          </form>
        </details>
      )}
      <div className={styles.setupLinks}>
        {!hasStation && <Link to="/map">Set map pin</Link>}
        <Link to="/satellites">Choose satellites</Link>
        <Link to="/settings">Settings</Link>
      </div>
    </section>
  );
}
