import { useEffect, useState, type ReactNode } from 'react';
import Scrubber from '../components/Scrubber';
import FourViews from '../components/FourViews';
import { loadExamples, type ExamplePatient } from '../lib/examples';
import { loadConfig, type CalmConfig } from '../lib/model';
import { ZONE_COLOR } from '../lib/colors';
import {
  architecture as A, cohorts, comparators, deEscalation, discrimination,
  MODEL_VERSION, missedVisits, reducedMonitoring as RM,
  zones2yr,
} from '../content/results';
import { CODE_URL, CONTACT_EMAIL, CONTACT_NAME } from '../content/contact';
import { PREPRINT_DOI, PREPRINT_URL } from '../content/about';

function Section({ id, kicker, title, children }: {
  id: string; kicker?: string; title: string; children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-neutral-200 py-12">
      {kicker && (
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">{kicker}</p>
      )}
      <h2 className="mt-1 text-2xl font-bold tracking-tight">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

const LABS = [
  ['Involved FLC', 'mg/dL', 'the light chain made by the clonal plasma cells'],
  ['Uninvolved FLC', 'mg/dL', 'the other light chain; the two give the FLC ratio'],
  ['M-spike', 'g/dL', 'monoclonal protein on serum protein electrophoresis'],
  ['Total protein', 'g/dL', 'serum total protein, which includes the M-protein'],
  ['Albumin', 'g/dL', 'serum albumin, from the metabolic panel'],
  ['Hemoglobin', 'g/dL', 'from the complete blood count'],
];

export default function Explainer() {
  const [pats, setPats] = useState<ExamplePatient[] | null>(null);
  const [cfg, setCfg] = useState<CalmConfig | null>(null);
  useEffect(() => {
    loadExamples().then(setPats);
    loadConfig().then(setCfg);
  }, []);
  const riser = pats?.find(p => p.id === 'slow-riser');
  const msk = cohorts.msk;

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      {/* hero */}
      <section className="py-14">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">
          Smoldering multiple myeloma
        </p>
        <h1 className="mt-2 max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
          CALM: Cancer AI Longitudinal Modeling
        </h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-neutral-600">
          CALM is an AI tool that estimates the risk that smoldering multiple
          myeloma will progress to multiple myeloma, and updates that estimate
          every 3 months from the serial laboratory tests patients already have
          during surveillance.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <a href="#/examples" className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white">
            See example synthetic-patients
          </a>
          <a href="#/calculator" className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold">
            Try CALM on your own values
          </a>
        </div>
        <p className="mt-4 text-sm">
          <a href={PREPRINT_URL} className="font-medium text-accent underline underline-offset-2">
            Read the preprint on medRxiv →
          </a>
        </p>
        <dl className="mt-10 grid max-w-2xl grid-cols-3 gap-6">
          {[
            [msk.n.toLocaleString(), 'patients at MSK (development)'],
            ['6', 'surveillance labs, no new tests'],
            ['3 mo', 'between risk updates'],
          ].map(([v, l]) => (
            <div key={l}>
              <dt className="text-2xl font-bold text-neutral-900">{v}</dt>
              <dd className="text-xs text-neutral-500">{l}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Section id="why" kicker="Background" title="Why CALM">
        <div className="prose-calm max-w-3xl">
          <p>
            Multiple myeloma can be detected before it causes symptoms, in
            precursor stages called monoclonal gammopathy of undetermined
            significance (MGUS) and smoldering multiple myeloma (SMM). About
            30-35% of patients with SMM progress to multiple myeloma within five
            years, but many never do. Knowing who is at highest risk, and when,
            matters: high-risk patients may benefit from early treatment, while
            low-risk patients could be monitored with fewer visits.
          </p>
          <p>
            Patients in surveillance have labs drawn several times a year (at
            MSK, a median of {msk.medianVisits} visits over {msk.medianFollowupY}{' '}
            years). Yet the most widely used model, Mayo 20/2/20, scores a patient
            once, at diagnosis. PANGEA 2.0 updates over time but reduces the
            history to current values and a few prespecified changes. That is
            what motivates CALM: a risk estimate that reads the whole lab history
            and updates as new results arrive.
          </p>
        </div>
      </Section>

      <Section id="inputs" kicker="Inputs" title="Six labs patients already get">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LABS.map(([n, u, d]) => (
            <div key={n} className="rounded-lg border border-neutral-200 bg-white p-3">
              <p className="text-sm font-semibold">{n} <span className="font-normal text-neutral-500">({u})</span></p>
              <p className="mt-0.5 text-xs text-neutral-500">{d}</p>
            </div>
          ))}
        </div>
        <div className="prose-calm mt-5 max-w-3xl">
          <p>
            These six were chosen by forward selection from {A.candidateLabs}{' '}
            labs measured during surveillance, with the Mayo 20/2/20 variables included by
            design. CALM also uses two facts from diagnosis: the Mayo 20/2/20
            group, which sets the starting point, and the bone marrow plasma cell
            percentage. Because few patients have repeat marrow biopsies, the
            marrow value is never updated. <strong>CALM-Blood</strong> is a
            second model trained without any marrow input, for patients who do
            not have a recent biopsy.
          </p>
          <p>
            At every assessment, CALM looks at each lab in four ways. For the
            synthetic-patient below, here is involved FLC as CALM sees it:
          </p>
        </div>
        {riser && <div className="mt-4"><FourViews p={riser} /></div>}
        <p className="mt-3 max-w-3xl text-xs text-neutral-500">
          Synthetic-patient. The same four views are computed for every lab and
          for the FLC ratio. Missing values carry the last measurement forward.
        </p>
      </Section>

      <Section id="reading" kicker="How it works" title="CALM reads the visits in order and never looks ahead">
        <div className="prose-calm max-w-3xl">
          <p>
            CALM is a <strong>transformer</strong>, the kind of neural network
            built to read sequences. Every 3 months it reads the patient's visits
            from diagnosis to that day, in order, with the actual time between
            visits, and produces a risk score. A score at month 24 uses only labs
            drawn by month 24, so the history of scores is exactly what a
            clinician would have seen in real time.
          </p>
          <p>
            Press play to watch one synthetic-patient's follow-up unfold. Each dot uses
            only the labs to its left.
          </p>
        </div>
        <div className="mt-5">
          {riser && cfg ? <Scrubber p={riser} cfg={cfg} />
            : <div className="h-96 rounded-xl border border-dashed border-neutral-300" />}
        </div>
      </Section>

      <Section id="zones" kicker="Output" title="From a score to a risk zone">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ['1. Recenter', 'Raw scores drift downward the longer a patient is followed. Each score is compared with the cohort\'s average score at the same point in follow-up, so a score means the same thing at month 6 and at year 6.'],
            ['2. Convert to a probability', 'A logistic map (Platt scaling) turns the recentered score into the probability of progressing within the next 2 years.'],
            ['3. Assign a zone', 'Zone boundaries were set so that at the 6-month assessment each zone\'s 2-year progression rate matched the corresponding Mayo 20/2/20 group. The aim: a patient in CALM\'s high zone at any point in follow-up has about the same 2-year risk as a newly diagnosed Mayo high-risk patient.'],
          ].map(([t, d]) => (
            <div key={t} className="rounded-lg border border-neutral-200 bg-white p-4">
              <p className="text-sm font-semibold">{t}</p>
              <p className="mt-1.5 text-sm text-neutral-600">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full max-w-2xl text-sm">
            <thead>
              <tr className="text-left text-xs text-neutral-500">
                <th className="pb-2 font-medium">2-year progression, assessments from 6 to 48 months</th>
                <th className="pb-2 font-medium">MSK</th>
              </tr>
            </thead>
            <tbody>
              {(['high', 'int', 'low'] as const).map(z => {
                const name = z === 'high' ? 'High' : z === 'int' ? 'Intermediate' : 'Low';
                return (
                  <tr key={z} className="border-t border-neutral-200">
                    <td className="py-2 font-semibold" style={{ color: ZONE_COLOR[name] }}>{name} zone</td>
                    <td>{zones2yr.msk[z]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="prose-calm mt-5 max-w-3xl">
          <p>
            Because CALM keeps updating, it can also move a patient{' '}
            <strong>down</strong>. Patients whose risk returned to the low zone
            after an intermediate or high assessment had the same 2-year
            progression rate as patients CALM never escalated:{' '}
            {deEscalation.returnedToLow} versus {deEscalation.neverEscalated}.
          </p>
        </div>
      </Section>

      <Section id="performance" kicker="Results" title="How well CALM ranks patients">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <p className="text-sm font-semibold">Global C-index</p>
            <p className="mt-1.5 text-sm text-neutral-600">
              Take two patients. How often does the one who progresses sooner
              get the higher risk score? This asks whether CALM ranks patients
              correctly over the whole course of their disease.
            </p>
          </div>
          <div className="rounded-lg border border-neutral-200 bg-white p-4">
            <p className="text-sm font-semibold">Dynamic C-index</p>
            <p className="mt-1.5 text-sm text-neutral-600">
              At the moment a patient progresses, did CALM's most recent
              assessment rank them above everyone still being watched? This asks
              whether the score is right <em>at the time it is used</em>.
            </p>
          </div>
        </div>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-neutral-500">
                <th className="pb-2 font-medium">Model (MSK, out-of-fold)</th>
                <th className="pb-2 font-medium">Global C-index</th>
                <th className="pb-2 font-medium">Dynamic C-index</th>
              </tr>
            </thead>
            <tbody>
              {discrimination.map(r => (
                <tr key={r.model} className="border-t border-neutral-200">
                  <td className="py-2">{r.model}</td>
                  <td className="py-2 font-semibold">
                    {r.global.toFixed(3)}
                    {'globalCi' in r && <span className="font-normal text-neutral-500"> ({r.globalCi})</span>}
                  </td>
                  <td className="py-2 font-semibold">
                    {r.dynamic.toFixed(3)}
                    {'dynamicCi' in r && <span className="font-normal text-neutral-500"> ({r.dynamicCi})</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="prose-calm mt-5 max-w-3xl">
          <p>
            At MSK, CALM had higher global and dynamic C-indices than Mayo
            20/2/20 and PANGEA 2.0 with bone marrow input, and its 24-month
            time-dependent AUC averaged {comparators.mskTdAuc24.mean} (95% CI{' '}
            {comparators.mskTdAuc24.ci}), higher than both at every landmark from
            6 to 48 months. All MSK results are out-of-fold: each patient was
            scored by a model that never saw them in training.
          </p>
        </div>
      </Section>

      <Section id="real-world" kicker="Real-world follow-up" title="Missed visits, and lighter monitoring for low-risk patients">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-neutral-200 bg-white p-4 text-sm text-neutral-600">
            <p className="font-semibold text-neutral-900">Missed visits</p>
            <p className="mt-1.5">
              Removing up to three random visits from the middle of each
              patient's history left the global C-index essentially unchanged
              ({missedVisits.threeRandomRemoved} vs {missedVisits.allVisits}). With
              ten removed it fell to {missedVisits.tenRandomRemoved}. Losing the
              most recent visits, as when a patient is lost to follow-up,
              mattered more: {missedVisits.tenRecentRemoved} with ten removed.
            </p>
          </div>
          <div className="rounded-lg border border-neutral-200 bg-white p-4 text-sm text-neutral-600">
            <p className="font-semibold text-neutral-900">Fewer visits for low-risk patients</p>
            <p className="mt-1.5">
              Among {RM.lowAt6mo} patients in the low zone at 6 months,{' '}
              {RM.escalatedProgressors} later rose in risk and progressed. With
              quarterly visits for 2 years and then every 6 months, all{' '}
              {RM.escalatedProgressors} were still flagged before progression (
              {RM.semiannualAfter2y.onTime} on time, {RM.semiannualAfter2y.late}{' '}
              later), with {RM.semiannualAfter2y.fewerVisits} fewer visits. These
              are simulations on retrospective data.
            </p>
          </div>
        </div>
      </Section>

      <Section id="limits" kicker="Limitations" title="What CALM does not do">
        <ul className="max-w-3xl list-disc space-y-2 pl-5 text-[15px] text-neutral-700">
          <li>All data are retrospective. CALM has not been tested prospectively.</li>
          <li>It was trained at a tertiary referral center, where progression is more common than in the general SMM population.</li>
          <li>It uses no cytogenetics or imaging. Progressions found on imaging without preceding lab changes, such as new bone lesions, are hard for it to anticipate.</li>
          <li>The missed-visit and reduced-monitoring results are simulations, not observations of patients on those schedules.</li>
          <li>It is a research tool. It is not cleared by any regulator and must not guide an individual patient's care.</li>
        </ul>
      </Section>

      <Section id="your-data" kicker="Your data" title="Train CALM on your data for the best results">
        <div className="max-w-3xl space-y-4 text-[15px] leading-relaxed text-neutral-700">
          <p>
            CALM is a novel AI model, and it is best suited to being trained
            on your own data. Lab assays, visit schedules and patient
            populations differ between centers. A model trained on your own
            cohort learns them.
          </p>
          <p>
            The code to train, calibrate and evaluate CALM is open source, with
            a synthetic dataset to try it on before you use your own.
          </p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={CODE_URL} className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white">
            Get the training code
          </a>
          <a href={`mailto:${CONTACT_EMAIL}`} className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold">
            Email {CONTACT_NAME}
          </a>
        </div>
        <p className="mt-3 text-sm text-neutral-600">
          Need help? Email {CONTACT_NAME} at{' '}
          <a className="font-medium text-accent underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </Section>

      <Section id="technical" kicker="For ML readers" title="Under the hood">
        <div className="grid gap-x-10 gap-y-6 text-sm leading-relaxed text-neutral-700 md:grid-cols-2">
          <div>
            <h3 className="font-semibold text-neutral-900">Architecture</h3>
            <p className="mt-1">
              A {A.layers}-layer transformer encoder (d<sub>model</sub> {A.dModel},{' '}
              {A.heads} attention heads, feed-forward {A.feedForward}, dropout{' '}
              {A.dropout}; {A.paramsPerFold} parameters per network). Positions are
              encoded from days since diagnosis rather than visit index, so
              irregular spacing is part of the input. Attention is causal: each
              visit attends only to earlier visits. The Mayo 20/2/20 group enters
              as a learned embedding added at every visit, and baseline BMPC as a
              static input (CALM only). The released model is a single file that
              averages the {A.folds} networks trained in cross-validation, so its
              score is exactly the one evaluated in the paper.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-neutral-900">Input channels</h3>
            <p className="mt-1">
              {A.inputChannels} channels per visit: 7 series (the six labs and the
              FLC ratio) × 4 views, plus an M-spike-present flag. Labs are
              log-transformed (log(x + 0.01)) and forward-filled causally. The views
              are the level, the change from baseline (mean of the first two
              visits), the change from the running peak, and the change from the
              latest visit at least 3 months earlier. Every channel at visit t
              depends only on visits up to t.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-neutral-900">Training objective</h3>
            <p className="mt-1">
              Each patient contributes three truncated views of their history
              (the first third, the first two-thirds, and all of it), so the model
              learns to score partial histories. The loss adds a ranking term and
              a 2-year term with equal weight. The ranking term is a Cox partial
              likelihood computed twice, on time from diagnosis and on time
              remaining after the end of each view, averaged ("dual Cox"). The
              2-year term is a time-dependent binary cross-entropy for progression
              within 24 months. Adam, learning rate 5×10<sup>−4</sup>, weight
              decay 10<sup>−4</sup>, early stopping on validation loss.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-neutral-900">Calibration and zones</h3>
            <p className="mt-1">
              Calibrated score = raw score − cohort mean raw score at that
              landmark + cohort mean at 6 months. P(progression within 2 years) =
              logistic(a·score + b), fit on the development cohort. Zone
              boundaries are cut on the calibrated score at the 6-month
              assessment to match Mayo 20/2/20 2-year progression rates and are
              then held fixed. CALM and CALM-Blood each have their own drift
              table, Platt map and boundaries.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-neutral-900">Explanations</h3>
            <p className="mt-1">
              The dashboard heat map is integrated gradients (50 steps) from an
              all-zero baseline in standardized feature space, which is the
              cohort-average input. Attributions are summed over visits and over
              each lab's four views and divided by their pooled standard
              deviation across MSK assessments, so one color scale fits every
              patient.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-neutral-900">Evaluation</h3>
            <p className="mt-1">
              Five-fold stratified cross-validation; every MSK number is
              out-of-fold. Global C (Harrell) ranks each patient's score on their
              full pre-progression history against time from diagnosis. Dynamic C
              (Antolini) compares, at each progression, the progressing patient's
              score at the last 3-month assessment against all patients still at
              risk at that assessment. 95% CIs and paired differences from 500
              patient-level bootstrap resamples.
            </p>
          </div>
          <div className="md:col-span-2">
            <h3 className="font-semibold text-neutral-900">This website's copy of the model</h3>
            <p className="mt-1">
              The model is exported to one ONNX file per arm and run in the
              browser with onnxruntime-web; it matches PyTorch to better than 10
              <sup>−6</sup>, and the browser's feature code is tested against the
              Python feature code. The calculator downloads the model once, and
              the values you enter never leave your browser.
            </p>
          </div>
        </div>
      </Section>

      <Section id="model-card" kicker="Model card" title={`${MODEL_VERSION} at a glance`}>
        <dl className="grid max-w-4xl gap-x-8 gap-y-4 text-sm sm:grid-cols-[180px_1fr]">
          {([
            ['Intended use', 'Research on longitudinal risk in smoldering multiple myeloma: method comparison and hypothesis generation for risk-adapted surveillance.'],
            ['Not intended for', 'Decisions about the diagnosis, monitoring or treatment of an individual patient.'],
            ['Population', 'Adults with IMWG-defined SMM, at least two lab visits and at least 90 days of follow-up after diagnosis.'],
            ['Development data', `${msk.n} patients at Memorial Sloan Kettering, diagnosed ${msk.diagnosed} (median age ${msk.medianAge}; ${msk.progressed} progressed over a median ${msk.medianFollowupY} years).`],
            ['Inputs', 'Visit dates and six labs (involved and uninvolved FLC in mg/dL; M-spike, total protein, albumin, hemoglobin in g/dL); optional BMPC % at diagnosis.'],
            ['Outputs', 'Every 3 months from diagnosis: a calibrated risk score, a 2-year progression probability, and a low, intermediate or high zone.'],
            ['Version', MODEL_VERSION],
            ['Preprint', <a href={PREPRINT_URL} className="text-accent underline underline-offset-2">medRxiv 2026, doi:{PREPRINT_DOI}</a>],
            ['License', "Code and the website's model files under AGPL-3.0; the Python weights will be released on publication."],
          ] as [string, ReactNode][]).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-semibold text-neutral-900">{k}</dt>
              <dd className="text-neutral-700">{v}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
