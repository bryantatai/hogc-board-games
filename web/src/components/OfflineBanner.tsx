// A thin bar while the phone has no connection (navigator.onLine), so a slow save isn't a mystery.
import { useEffect, useState } from 'preact/hooks';
import { T } from '../copy.ts';

export function OfflineBanner() {
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && navigator.onLine === false);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  if (!offline) return null;
  return (
    <div class="offline" role="status">
      📡 {T.offline}
    </div>
  );
}
