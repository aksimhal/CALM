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
        <div role="note" className="border-b border-[#EFD9C6] bg-[#FDF4EC] px-4 py-2.5 text-center text-[15px] leading-snug text-[#8A3B12] sm:text-[16px]">
          {DRAFT_BANNER}
        </div>
      )}
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-baseline justify-between gap-x-6 gap-y-2 px-5 pt-5 pb-3 sm:pb-4">
        <a href="#/" className="flex items-baseline gap-2">
          <span className="font-serif text-[26px] font-medium leading-none">CALM</span>
          <span className="text-[13px] text-muted">Beta</span>
        </a>
        <nav className="flex w-full gap-x-5 overflow-x-auto whitespace-nowrap text-[15px] sm:w-auto sm:gap-x-7"
          aria-label="Main">
          {NAV.map(n => (
            <a key={n.path} href={`#/${n.path}`}
              aria-current={page === n.path ? 'page' : undefined}
              className={`py-1.5 transition-colors ${page === n.path
                ? 'text-ink underline decoration-1 underline-offset-[6px]'
                : 'text-muted hover:text-ink'}`}>
              <span className="sm:hidden">{n.short}</span>
              <span className="hidden sm:inline">{n.label}</span>
            </a>
          ))}
        </nav>
      </header>

      {/* on every page */}
      <div className="border-b border-rule">
        <p className="mx-auto max-w-6xl px-5 pb-3 text-[13px] text-muted">
          This website is still under development. Having issues? Email{' '}
          {CONTACT_NAME} at{' '}
          <a className="text-link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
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

      <footer className="bg-band">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 text-[13px] leading-relaxed text-muted md:grid-cols-3">
          <div>
            <p className="font-serif text-[17px] font-medium text-ink">For research use only</p>
            <p className="mt-1.5">
              CALM is not a medical device. It must not be used to make decisions about the
              care of an individual patient. Patients with questions about their
              own risk should talk with their hematologist.
            </p>
          </div>
          <div>
            <p className="font-serif text-[17px] font-medium text-ink">Model</p>
            <p className="mt-1.5">
              This website currently loads {MODEL_VERSION}, trained at MSKCC.
            </p>
          </div>
          <div>
            <p className="font-serif text-[17px] font-medium text-ink">Citation and code</p>
            <p className="mt-1.5">
              Simhal AK, Firestone RS, et al.{' '}
              <a className="text-link" href={PREPRINT_URL}>{PREPRINT_TITLE}</a>.
              medRxiv 2026. doi:{PREPRINT_DOI}
            </p>
            <p className="mt-1.5">
              Code and weights: <a className="text-link" href={CODE_URL}>github.com/aksimhal/CALM</a> (AGPL-3.0).
            </p>
            <p className="mt-1.5">
              Questions or issues: <a className="text-link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
