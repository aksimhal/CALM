import PatientMode from '../components/PatientMode';

// Cohort validation (components/CohortMode.tsx) is hidden for now: no tab,
// and #/calculator/cohort shows the single-patient calculator. To bring it
// back, restore the tab and render <CohortMode /> for that route.
export default function Calculator() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Try CALM</h1>
      <p className="mt-2 max-w-3xl text-sm text-neutral-600">
        Enter one patient's lab visits and score them with CALM.
      </p>
      <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Research use only. CALM's outputs are not a diagnosis or a treatment
        recommendation and must not be used to make decisions about an individual
        patient's care.
      </p>
      <div className="mt-6"><PatientMode /></div>
    </div>
  );
}
