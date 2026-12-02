import React from 'react';
import ReactDOM from 'react-dom/client';
// Nocturne type: Fraunces (all axes — the SOFT axis gives the friendly, rounded serif) + Plus Jakarta Sans (warm geometric UI sans).
import '@fontsource-variable/plus-jakarta-sans/wght.css';
import '@fontsource-variable/plus-jakarta-sans/wght-italic.css';
import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/fraunces/full-italic.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import 'lenis/dist/lenis.css';
import './styles/index.css';
import App from './App';
import { startBoot } from './boot';
import { installPressFX } from './animations/pressfx';
import { preloadLanding } from './routes/landing';
import { TransitionRouter } from './routes/TransitionRouter';
import { loadShell } from './routes/shell';

startBoot();
installPressFX();

// Perf (round 9): the first render is a transition, so React builds the page in ~5 ms slices instead of one
// long task (≈1.3 s on a 4×-throttled CPU for the landing). The pre-rendered HTML / intro stays on screen
// until the finished tree commits, so nothing looks different — the main thread just stays responsive.
const mount = () => {
  const root = ReactDOM.createRoot(document.getElementById('root')!);
  React.startTransition(() => {
    root.render(
      <React.StrictMode>
        <TransitionRouter>
          <App />
        </TransitionRouter>
      </React.StrictMode>,
    );
  });
};

// On "/", load the landing page's code first so its very first render is the real page (the pre-rendered
// HTML or the intro covers the wait) — no Suspense fallback, no skeleton, no second paint.
// Same for workspace URLs and the shell chunk (the intro covers the wait on a full load).
if (location.pathname === '/') preloadLanding().then(mount, mount);
else if (/^\/(admin|organizer)(\/|$)/.test(location.pathname)) loadShell().then(mount, mount);
else mount();
