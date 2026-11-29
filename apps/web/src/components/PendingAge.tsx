import { useEffect, useState } from 'react';
import { pendingAge } from '../utils/pendingAge';

export function usePendingClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  return now;
}

export function PendingAge({ since, now }: { since?: string; now: number }) {
  const age = pendingAge(since, now);
  return <span className={`pending-age-badge ${age.className}`}>{age.label}</span>;
}
