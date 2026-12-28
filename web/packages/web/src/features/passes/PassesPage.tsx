import { memo, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { QuickStart } from './QuickStart';
import { TopBar, TimerRow, SwipeableItem } from '../../presentation/Components';
import { usePassesStore, formatSunTime } from './passesStore';
import { useSettingsStore, useSelectedStore } from '../../data/stores';
import type { OrbitalPass } from '../../domain/types';
import type { WasmSunTimes } from '../../domain/wasmTypes';
import { getSunTimes } from '../../domain/wasmBridge';
import { formatTimer, formatPassTime, groupPassesByDate } from '../../lib/time';
import { noradUrl } from '../../lib/noradUrl';
import { buildPassesIcs, downloadIcs } from '../../lib/ics';
import styles from './PassesPage.module.css';
import buttons from '../../presentation/buttons.module.css';

export function PassesPage() {
  const store = usePassesStore();
  const isUtc = useSettingsStore((s) => s.otherSettings.stateOfUtc);
  const hasStation = useSettingsStore((s) => s.hasStation);
  const count = useSettingsStore((s) => s.databaseState.numberOfSatellites);
  const hasSelection = useSelectedStore((s) => s.selectedIds.length > 0);
  const needsSetup = !hasStation || !count || !hasSelection;
  const activePass = store.selectedPass ?? store.nextPass;
  const beforeStart = activePass != null && store.now < activePass.aosTime;
  const nextStart = store.itemsList.find((p) => p.aosTime > store.now)?.aosTime ?? Infinity;
  const station = useSettingsStore((s) => s.stationPosition);
  const [sunTimes, setSunTimes] = useState<WasmSunTimes | null>(null);

  useEffect(() => {
    setSunTimes(null);
    if (!activePass || needsSetup) return;
    let cancelled = false;
    getSunTimes(station.latitude, station.longitude, activePass.aosTime - 86400000).then((response) => {
      if (!cancelled && response.type === 'getSunTimes') setSunTimes(response.result);
    });
    return () => { cancelled = true; };
  }, [activePass, station, needsSetup]);

  const filters = useSettingsStore((s) => s.passesSettings);
  const [draft, setDraft] = useState(filters);

  function openFilters() {
    setDraft(filters);
    store.togglePassesDialog();
  }

  useEffect(() => {
    if (needsSetup) return;
    store.refreshPasses();
    const id = window.setInterval(() => store.tickTimers(), 1000);
    return () => {
      clearInterval(id);
      store.cancelRefresh();
    };
  }, [needsSetup]); // eslint-disable-line react-hooks/exhaustive-deps

  if (needsSetup) return <QuickStart />;

  return (
    <div className={styles.page}>
      <TopBar
        title="Passes"
        actions={
          <>
            <button className={buttons.actionBtn} onClick={() => downloadIcs(buildPassesIcs(store.itemsList))} title="Export passes to calendar (.ics)">
              ⬇
            </button>
            <button className={buttons.actionBtn} onClick={openFilters}>
              Filter
            </button>
            <button className={buttons.actionBtn} onClick={store.refreshPasses}>
              ↻
            </button>
          </>
        }
      />

      {/* Next pass countdown */}
      {activePass && (
        <div className={styles.nextPass} onClick={store.selectedPass ? () => store.selectPass(null) : undefined} style={store.selectedPass ? { cursor: 'pointer' } : undefined}>
          <div className={styles.nextPassName}>
            {activePass.name}
            {store.selectedPass && (
              <span className={styles.selectedBadge} title="Click to show overall next pass">
                {' '}↩
              </span>
            )}
          </div>
          <TimerRow
            time={formatTimer((beforeStart ? activePass.aosTime : activePass.losTime) - store.now)}
            isAos={beforeStart}
            label={beforeStart ? 'Pass starts in' : 'Pass ends in'}
          />
          <div className={styles.nextPassDetails}>
            <span>Max elev: {activePass.maxElevation.toFixed(0)}°</span>
            <span>
              {formatPassTime(activePass.aosTime, isUtc)} →{' '}
              {formatPassTime(activePass.losTime, isUtc)}
            </span>
            {sunTimes && (
              <span className={styles.sunTimes} title="Sunrise / sunset on the pass day (civil twilight)">
                ☀ ↑{formatSunTime(sunTimes.sunrise, isUtc)} ↓{formatSunTime(sunTimes.sunset, isUtc)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* What's New */}
      {store.shouldSeeWhatsNew && (
        <div className={styles.warning}>
          <span>New in v4.4: improved pass calculations, OMM/CSV support.</span>
          <button className={styles.dismissBtn} onClick={store.dismissWhatsNew}>
            ✕
          </button>
        </div>
      )}

      {/* Loading with progress */}
      {store.isRefreshing && store.calcTotal > 0 && (
        <div className={styles.refreshProgressSection}>
          <div className={styles.refreshProgressBar}>
            <div
              className={styles.refreshProgressFill}
              style={{ width: `${(store.calcProgress / store.calcTotal) * 100}%` }}
            />
          </div>
          <span className={styles.progressText}>
            {store.calcProgress} / {store.calcTotal} satellites
          </span>
          <button className={styles.cancelBtn} onClick={store.cancelRefresh}>
            Cancel
          </button>
        </div>
      )}
      {store.isRefreshing && store.calcTotal === 0 && (
        <div className={styles.loading}>Loading satellite data...</div>
      )}

      {/* Pass list grouped by date */}
      <div className={styles.list}>
        {store.calculationFailed && (
          <div className={styles.warning} role="alert">
            Could not calculate all passes.
            <button className={buttons.actionBtn} onClick={store.refreshPasses}>Retry</button>
          </div>
        )}
        <PassGroups items={store.itemsList} isUtc={isUtc} nextStart={nextStart} />
        {!store.isRefreshing && !store.calculationFailed && store.itemsList.length === 0 && (
          <div className={styles.empty}>
            <p>No passes match your filters in the next {filters.hoursAhead} hours.</p>
            <button className={buttons.actionBtn} onClick={openFilters}>Adjust filters</button>{' '}
            <Link className={buttons.actionBtn} to="/satellites">Choose satellites</Link>
          </div>
        )}
      </div>

      {/* Filter dialog — edits are local until "Apply & Refresh" */}
      {store.isPassesDialogShown && (
        <div className={styles.dialogOverlay} onClick={store.togglePassesDialog}>
          <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.dialogTitle}>Pass Filters</h3>

            <label className={styles.dialogRow}>
              <span>Include deep-space satellites</span>
              <input
                type="checkbox"
                checked={draft.showDeepSpace}
                onChange={(e) => setDraft({ ...draft, showDeepSpace: e.target.checked })}
              />
            </label>

            <div className={styles.dialogRow}>
              <span>Min elevation: {draft.minElevation}°</span>
              <input
                type="range"
                min="0"
                max="60"
                step="1"
                value={draft.minElevation}
                onChange={(e) => setDraft({ ...draft, minElevation: Number(e.target.value) })}
              />
            </div>

            <div className={styles.dialogRow}>
              <span>Time window: {draft.hoursAhead}h</span>
              <select
                value={draft.hoursAhead}
                onChange={(e) => setDraft({ ...draft, hoursAhead: Number(e.target.value) })}
              >
                {[1, 2, 4, 8, 12, 24, 48, 72, 96, 120, 144, 168, 192, 216, 240].map((h) => (
                  <option key={h} value={h}>{h}h</option>
                ))}
              </select>
            </div>

            {store.availableModes.length > 0 && (
              <div className={styles.dialogRow}>
                <span>Modes</span>
                <div className={styles.modeGrid}>
                  {store.availableModes.map((mode) => (
                    <label key={mode} className={styles.modeLabel}>
                      <input
                        type="checkbox"
                        checked={draft.selectedModes.includes(mode)}
                        onChange={(e) => {
                          setDraft({
                            ...draft,
                            selectedModes: e.target.checked
                              ? [...draft.selectedModes, mode]
                              : draft.selectedModes.filter((m) => m !== mode),
                          });
                        }}
                      />
                      {mode}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.dialogActions}>
              <button className={styles.dialogBtn} onClick={store.togglePassesDialog}>
                Close
              </button>
              <button
                className={`${styles.dialogBtn} ${styles.dialogBtnPrimary}`}
                onClick={() => {
                  useSettingsStore.getState().setPassesSettings(draft);
                  store.refreshPasses();
                  store.togglePassesDialog();
                }}
              >
                Apply &amp; Refresh
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Keep the list stable between pass boundaries while the countdown ticks.
const PassGroups = memo(function PassGroups({ items, isUtc, nextStart }: {
  items: OrbitalPass[];
  isUtc: boolean;
  nextStart: number;
}) {
  const selectPass = usePassesStore((s) => s.selectPass);
  const grouped = groupPassesByDate(items, isUtc);
  return Object.entries(grouped).map(([date, passes]) => (
    <div key={date} className={styles.group}>
      <div className={styles.groupHeader}>{date}</div>
      {passes.map((pass) => (
        <SwipeableItem key={`${pass.catNum}-${pass.aosTime}`} onClick={() => selectPass(pass)}>
          <div className={styles.passRow}>
            <div className={styles.passInfo}>
              <span className={styles.passName}>
                {pass.name}{' '}
                <a
                  href={noradUrl(pass.catNum)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.noradLink}
                  title="View on N2YO"
                  onClick={(e) => e.stopPropagation()}
                >
                  #{pass.catNum}
                </a>
              </span>
              <span className={styles.passTimes}>
                {formatPassTime(pass.aosTime, isUtc)} →{' '}
                {formatPassTime(pass.losTime, isUtc)}
              </span>
            </div>
            <div className={styles.passElev}>
              {pass.maxElevation.toFixed(0)}°
            </div>
          </div>
          {pass.aosTime < nextStart && <PassProgress pass={pass} />}
        </SwipeableItem>
      ))}
    </div>
  ));
});

function PassProgress({ pass }: { pass: OrbitalPass }) {
  const now = usePassesStore((s) => s.now);
  const progress = (now - pass.aosTime) / (pass.losTime - pass.aosTime);
  return (
    <div className={styles.progressBar}>
      <div className={styles.progressFill} style={{ width: `${progress * 100}%` }} />
    </div>
  );
}
