import { useEffect } from 'react';
import { useRoute } from './lib/router';
import Explainer from './pages/Explainer';
import Examples from './pages/Examples';
import Calculator from './pages/Calculator';
import ErrorBoundary from './components/ErrorBoundary';
import { MANUSCRIPT_VERSION, MODEL_VERSION } from './content/results';

/** Shown until the site goes public with the preprint. */
const DRAFT_BANNER = `Draft preview, not public. Numbers follow the ${MANUSCRIPT_VERSION}.`;

const NAV = [
  { path: '', label: 'How CALM works' },
  { path: 'examples', label: 'Example patients' },
  { path: 'calculator', label: 'Try CALM' },
];

export default function App() {
  const route = useRoute();
  const page = route[0] ?? '';
  useEffect(() => { window.scrollTo(0, 0); }, [page]);

  return (
    <div className="flex min-h-screen flex-col">
      {DRAFT_BANNER && (
        <div className="bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900 border-b border-amber-200">
          {DRAFT_BANNER}
        </div>
      )}
      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <a href="#/" className="flex items-baseline gap-2">
            <span className="text-xl font-bold tracking-tight text-accent">CALM</span>
            <span className="hidden text-xs text-neutral-500 sm:inline">
              Cancer AI Longitudinal Modeling
            </span>
          </a>
          <nav className="flex gap-1 text-sm" aria-label="Main">
            {NAV.map(n => (
              <a key={n.path} href={`#/${n.path}`}
                aria-current={page === n.path ? 'page' : undefined}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  page === n.path
                    ? 'bg-accent-soft font-semibold text-accent'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'}`}>
                {n.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <ErrorBoundary resetKey={route.join('/')}>
          {page === 'examples' ? <Examples id={route[1]} />
            : page === 'calculator' ? <Calculator tab={route[1]} />
              : <Explainer />}
        </ErrorBoundary>
      </main>

      <footer className="border-t border-neutral-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-xs text-neutral-500 sm:px-6 md:grid-cols-3">
          <div>
            <p className="font-semibold text-neutral-700">For research use only</p>
            <p className="mt-1">
              CALM is not a medical device and has not been reviewed by the FDA
              or any regulator. It must not be used to make decisions about the
              care of an individual patient. Patients with questions about their
              own risk should talk with their hematologist.
            </p>
          </div>
          <div>
            <p className="font-semibold text-neutral-700">Model</p>
            <p className="mt-1">
              {MODEL_VERSION}, trained at Memorial Sloan Kettering Cancer
              Center. Numbers on this site follow the{' '}
              {MANUSCRIPT_VERSION}.
            </p>
          </div>
          <div>
            <p className="font-semibold text-neutral-700">Citation and code</p>
            <p className="mt-1">
              Simhal AK, Firestone RS, et al. Predicting progression in
              smoldering multiple myeloma: a dynamic AI model that updates risk
              at every clinical visit. Preprint forthcoming.
            </p>
            <p className="mt-1">
              Code and weights: <a className="underline" href="https://github.com/aksimhal/CALM">github.com/aksimhal/CALM</a> (AGPL-3.0).
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
