interface Battery extends EventTarget {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
}

const spanText = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

/** Tells how full the battery is, now and at each change. */
export function followBattery(told: (now: { percent: number; state: string }) => void): () => void {
  let stop = false;
  let battery: Battery | undefined;
  const changes = ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange'];
  const tell = () => {
    const { level, charging, chargingTime, dischargingTime } = battery!;
    const known = (seconds: number) => Number.isFinite(seconds) && seconds > 0;
    const state = level >= 1 ? (charging ? 'Fully charged' : '') : charging ? (known(chargingTime) ? `Charging, ${spanText(chargingTime)} until full` : 'Charging') : known(dischargingTime) ? `${spanText(dischargingTime)} left` : '';
    told({ percent: Math.round(level * 100), state });
  };
  void (navigator as unknown as { getBattery?(): Promise<Battery> }).getBattery?.().then((found) => {
    if (stop) return;
    battery = found;
    for (const change of changes) found.addEventListener(change, tell);
    tell();
  });
  return () => {
    stop = true;
    for (const change of changes) battery?.removeEventListener(change, tell);
  };
}
