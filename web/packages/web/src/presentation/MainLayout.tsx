import { Suspense } from 'react';
import { Outlet, NavLink, Link, useLocation } from 'react-router-dom';
import { useSettingsStore } from '../data/stores';
import styles from './MainLayout.module.css';

const NAV_ITEMS = [
  { to: '/satellites', label: 'Satellites', icon: 'M7 10l7 7 3-3-7-7z M9 12l-5 5 3 3 5-5 M12 9l5-5 3 3-5 5 M6 6a4 4 0 0 0 4 4 M3 5a8 8 0 0 0 8 8' },
  { to: '/passes', label: 'Passes', icon: 'M12 6a8 8 0 1 0 0 16 8 8 0 1 0 0-16 M10 2h4 M12 2v4 M18 8l2-2 M12 14l3-4' },
  { to: '/radar', label: 'Radar', icon: 'M12 2a10 10 0 1 0 10 10 M12 6a6 6 0 1 0 6 6 M12 12L21 3 M12 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2' },
  { to: '/map', label: 'Map', icon: 'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3z M9 3v15 M15 6v15' },
  { to: '/status', label: 'Status', icon: 'M3 18h4l4-13 3 14 3-9 2 4h3' },
  { to: '/settings', label: 'Settings', icon: 'M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11 M8 4h4v4H8z M13 10h4v4h-4z M6 16h4v4H6z' },
] as const;

export function MainLayout() {
  const satelliteCount = useSettingsStore((s) => s.databaseState.numberOfSatellites);
  const hasStation = useSettingsStore((s) => s.hasStation);
  const { pathname } = useLocation();

  return (
    <>
      {(!satelliteCount || !hasStation) && ['/map', '/radar'].includes(pathname) && (
        <div className={styles.warning}>
          <Link to="/passes" className={styles.warningLink}>Set up satellite tracking</Link>
        </div>
      )}
      <div className={styles.layout}>
        <main className={styles.content}>
          <Suspense fallback={<p role="status">Loading…</p>}>
            <Outlet />
          </Suspense>
        </main>
        <nav className={styles.nav} aria-label="Main">
          {NAV_ITEMS.map(({ to, label, icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `${styles.navItem} ${isActive ? styles.active : ''}`
              }
            >
              <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={icon} />
              </svg>
              <span className={styles.label}>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </>
  );
}
