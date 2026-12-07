import { useEffect, useState } from 'react';
import Landing from './screens/Landing.jsx';
import Stage from './screens/Stage.jsx';
import Setup from './screens/Setup.jsx';
import { getJson } from './lib/api.js';
import { clog } from './lib/clog.js';

/**
 * App shell. Screens:
 *   landing → { onStart({ age, bandId, day, audioCtx, micStream, preview, debug }), onOpenSetup() }
 *   stage   → { age, bandId, day, audioCtx, micStream, preview, debug, onBack() }
 *   setup   → { onDone(), onBack() }
 *
 * First run: until a brain is chosen (config/settings.json has no configuredAt), the setup screen opens by itself
 * (old behaviour). Only admins can read the setup status in server mode, so other users are never redirected.
 */
export default function App() {
  const [screen, setScreen] = useState('landing');
  const [lesson, setLesson] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await getJson('/api/me');
        if (me.setupLocked) return;
        const status = await getJson('/api/setup/status');
        if (!cancelled && status.settings && !status.settings.configured) {
          clog('setup_auto_opened', {});
          setScreen('setup');
        }
      } catch (_) {
        /* not an admin, or offline: stay on the landing screen */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (screen === 'setup') {
    return <Setup onDone={() => setScreen('landing')} onBack={() => setScreen('landing')} />;
  }
  if (screen === 'stage' && lesson) {
    return <Stage {...lesson} onBack={() => setScreen('landing')} />;
  }
  return (
    <Landing
      onStart={(sel) => {
        setLesson(sel);
        setScreen('stage');
      }}
      onOpenSetup={() => setScreen('setup')}
    />
  );
}
