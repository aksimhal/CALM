import PatientMode from '../components/PatientMode';
import CohortMode from '../components/CohortMode';

export default function Calculator({ tab }: { tab?: string }) {
  const cohort = tab === 'cohort';
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Try CALM</h1>
          <p className="mt-2 max-w-3xl text-sm text-neutral-600">
            Score one patient's visits, or a whole cohort from a CSV file.{' '}
            <strong className="text-neutral-800">Everything runs in your
            browser: the values you enter never leave this computer.</strong>{' '}
            The model files are downloaded once (about 3 MB) and nothing is sent
            back.
          </p>
        </div>
        <nav className="flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-sm"
          aria-label="Calculator mode">
          <a href="#/calculator"
            className={`rounded-md px-3 py-1 ${!cohort ? 'bg-white font-semibold shadow' : 'text-neutral-600'}`}>
            Single patient
          </a>
          <a href="#/calculator/cohort"
            className={`rounded-md px-3 py-1 ${cohort ? 'bg-white font-semibold shadow' : 'text-neutral-600'}`}>
            Cohort validation
          </a>
        </nav>
      </div>
      <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Research use only. CALM's outputs are not a diagnosis or a treatment
        recommendation and must not be used to make decisions about an individual
        patient's care.
      </p>
      <div className="mt-6">{cohort ? <CohortMode /> : <PatientMode />}</div>
    </div>
  );
}
