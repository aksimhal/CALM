import PatientMode from '../components/PatientMode';

// Cohort validation (components/CohortMode.tsx) is hidden for now: no tab,
// and #/calculator/cohort shows the single-patient calculator. To bring it
// back, restore the tab and render <CohortMode /> for that route.
export default function Calculator() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-10 pb-16 sm:pt-14">
      <h1 className="font-serif text-[38px] font-medium leading-[1.1] sm:text-[48px]">Try CALM</h1>
      <p className="mt-4 max-w-[720px] text-[17px] leading-[1.6] text-ink/90">
        Enter one patient's lab visits and score them with CALM.
      </p>
      <p className="mt-4 max-w-[720px] border-l-2 border-[#C9813F] bg-[#FDF4EC] px-3 py-2 text-[13px] text-[#6B3410]">
        Research use only. CALM's outputs are not a diagnosis or a treatment
        recommendation and must not be used to make decisions about an individual
        patient's care.
      </p>
      <div className="mt-8"><PatientMode /></div>
    </div>
  );
}
