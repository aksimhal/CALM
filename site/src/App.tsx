import { useEffect } from 'react';
import { useRoute } from './lib/router';
import Explainer from './pages/Explainer';
import Examples from './pages/Examples';
import Calculator from './pages/Calculator';
import About from './pages/About';
import ErrorBoundary from './components/ErrorBoundary';
import { MODEL_VERSION } from './content/results';
import { CODE_URL, CONTACT_EMAIL, CONTACT_NAME } from './content/contact';
import { PREPRINT_DOI, PREPRINT_TITLE, PREPRINT_URL } from './content/about';
import { trackPage } from './lib/analytics';

/** Top-of-page research-use notice; set to '' to hide it. */
const DRAFT_BANNER = 'Research tool only, not yet peer reviewed. CALM cannot guide personal care decisions. This website is for clinicians and researchers to understand how CALM works.';

// `short` is shown on phones, where the full labels wrap onto several lines
const NAV = [
  { path: '', label: 'How CALM works', short: 'How it works' },
  { path: 'examples', label: 'Example synthetic-patients', short: 'Examples' },
  { path: 'calculator', label: 'Try CALM', short: 'Try CALM' },
  { path: 'about', label: 'About', short: 'About' },
];

export default function App() {
  const route = useRoute();
  const page = route[0] ?? '';
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  // one page view per section; the address includes the #/ part
  const routeKey = route.join('/');
  useEffect(() => { trackPage(); }, [routeKey]);

  return (
    <div className="flex min-h-screen flex-col">
      {DRAFT_BANNER && (
        <div role="note" className="border-b border-orange-300 bg-orange-100 px-4 py-2 text-center text-xs font-medium text-orange-900">
          {DRAFT_BANNER}
        </div>
      )}
      {/* pinned while scrolling on laptops; on phones it scrolls away to free the screen */}
      <header className="z-30 border-b border-neutral-200 bg-white/90 backdrop-blur sm:sticky sm:top-0">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1.5 px-4 py-2.5 sm:px-6 sm:py-3">
          <a href="#/" className="flex items-baseline gap-2">
            <span className="text-xl font-bold tracking-tight text-accent">CALM</span>
            <span className="self-center rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-accent">
              Beta
            </span>
            <span className="hidden text-xs text-neutral-500 sm:inline">
              Cancer AI Longitudinal Modeling
            </span>
          </a>
          <nav className="-mx-2 flex w-full gap-0.5 overflow-x-auto whitespace-nowrap text-sm sm:mx-0 sm:w-auto sm:gap-1"
            aria-label="Main">
            {NAV.map(n => (
              <a key={n.path} href={`#/${n.path}`}
                aria-current={page === n.path ? 'page' : undefined}
                className={`rounded-md px-2 py-2 transition-colors sm:px-3 sm:py-1.5 ${
                  page === n.path
                    ? 'bg-accent-soft font-semibold text-accent'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'}`}>
                <span className="sm:hidden">{n.short}</span>
                <span className="hidden sm:inline">{n.label}</span>
              </a>
            ))}
          </nav>
        </div>
      </header>

      {/* on every page */}
      <div className="border-b border-accent/15 bg-accent-soft/60">
        <p className="mx-auto max-w-6xl px-4 py-2 text-xs text-neutral-700 sm:px-6">
          <span className="font-semibold text-accent">Beta.</span>{' '}
          This website is still under development. Having issues? Email{' '}
          {CONTACT_NAME} at{' '}
          <a className="font-medium text-accent underline" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>.
        </p>
      </div>

      <main className="flex-1">
        <ErrorBoundary resetKey={route.join('/')}>
          {page === 'examples' ? <Examples id={route[1]} />
            : page === 'calculator' ? <Calculator />
              : page === 'about' ? <About />
              : <Explainer />}
        </ErrorBoundary>
      </main>

      <footer className="border-t border-neutral-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-xs text-neutral-500 sm:px-6 md:grid-cols-3">
          <div>
            <p className="font-semibold text-neutral-700">For research use only</p>
            <p className="mt-1">
              CALM is not a medical device. It must not be used to make decisions about the
              care of an individual patient. Patients with questions about their
              own risk should talk with their hematologist.
            </p>
          </div>
          <div>
            <p className="font-semibold text-neutral-700">Model</p>
            <p className="mt-1">
              This website currently loads {MODEL_VERSION}, trained at MSKCC.
            </p>
          </div>
          <div>
            <p className="font-semibold text-neutral-700">Citation and code</p>
            <p className="mt-1">
              Simhal AK, Firestone RS, et al.{' '}
              <a className="underline" href={PREPRINT_URL}>{PREPRINT_TITLE}</a>.
              medRxiv 2026. doi:{PREPRINT_DOI}
            </p>
            <p className="mt-1">
              Code and weights: <a className="underline" href={CODE_URL}>github.com/aksimhal/CALM</a> (AGPL-3.0).
            </p>
            <p className="mt-1">
              Questions or issues: <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
