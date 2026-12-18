import { useEffect, useState, type ReactNode } from 'react';
import Scrubber from '../components/Scrubber';
import FourViews from '../components/FourViews';
import RiskChart from '../components/RiskChart';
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

const WRAP = 'mx-auto max-w-6xl px-5';
const DPM = 30.44;

function Section({ id, title, children }: {
  id: string; title: string; children: ReactNode;
}) {
  return (
    <section id={id} className={`${WRAP} scroll-mt-6`}>
      <div className="border-t border-rule py-14 sm:py-16">
        <h2 className="max-w-[820px] font-serif text-[30px] font-medium leading-[1.15] sm:text-[36px]">{title}</h2>
        <div className="mt-6">{children}</div>
      </div>
    </section>
  );
}

/** Three short columns under a hairline, used in place of boxed cards. */
function Columns({ items, n = 3 }: { items: [ReactNode, ReactNode][]; n?: 2 | 3 }) {
  return (
    <div className={`grid gap-x-10 gap-y-6 ${n === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
      {items.map(([t, d], i) => (
        <div key={i} className="border-t border-ink/80 pt-3">
          <p className="text-[16px] font-bold">{t}</p>
          <div className="mt-1.5 text-[15.5px] leading-[1.6] text-ink/85">{d}</div>
        </div>
      ))}
    </div>
  );
}

const CONTENTS: [string, string][] = [
  ['why', 'Why CALM'],
  ['inputs', 'Six labs'],
  ['reading', 'Reading the visits'],
  ['zones', 'Risk zones'],
  ['performance', 'How well it ranks'],
  ['real-world', 'Real-world follow\u2011up'],
  ['limits', 'Limitations'],
  ['your-data', 'Train on your data'],
  ['technical', 'Under the hood'],
  ['model-card', 'Model card'],
];

/** Links to the sections below. The site uses #/ routes, so these scroll
 *  instead of changing the address. */
function OnThisPage() {
  return (
    <nav aria-label="On this page" className={`${WRAP} py-10 sm:py-12`}>
      <p className="font-serif text-[19px] italic text-ink/70">On this page</p>
      <ol className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
        {CONTENTS.map(([id, label], i) => (
          <li key={id} className="border-t border-rule pt-2.5">
            <button type="button"
              onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })}
              className="group flex w-full items-baseline gap-2.5 text-left">
              <span className="font-serif text-[15px] text-muted">{i + 1}</span>
              <span className="text-[16px] text-accent group-hover:underline">
                {label}<span aria-hidden className="ml-1 text-[13px]">↓</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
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
    <div>
      <section className={`${WRAP} pt-10 pb-12 sm:pt-16 sm:pb-14`}>
        <h1 className="max-w-[880px] font-serif text-[42px] font-medium leading-[1.05] tracking-[-0.01em] sm:text-[68px]">
          CALM: Cancer AI Longitudinal Modeling
        </h1>
        <p className="mt-6 max-w-[660px] text-[18px] leading-[1.6] text-ink/90 sm:text-[19px]">
          CALM is an AI tool that estimates the risk that smoldering multiple
          myeloma will progress to multiple myeloma, and updates that estimate
          every 3 months from the serial laboratory tests patients already have
          during surveillance.
        </p>
        <p className="mt-7 flex flex-wrap gap-x-7 gap-y-2 text-[17px]">
          <a className="text-accent hover:underline" href="#/examples">See example synthetic-patients ›</a>
          <a className="text-accent hover:underline" href="#/calculator">Try CALM ›</a>
          <a className="text-accent hover:underline" href={PREPRINT_URL}>Read the preprint ›</a>
        </p>
      </section>

      <section className="bg-band py-10 sm:py-14">
        <figure className={WRAP}>
          {riser && cfg ? (
            <RiskChart
              points={riser.python.map(l => ({ months: l.day / DPM, cal: l.cal, zone: l.zone, p2yr: l.p2yr }))}
              zones={cfg.arms[riser.arm].zones}
              xMax={Math.ceil((riser.outcome.day / DPM + 2) / 12) * 12}
              event={{ months: riser.outcome.day / DPM, progressed: riser.outcome.progressed }}
              trajHeight={300} />
          ) : <div className="h-[360px]" />}
          <figcaption className="mt-4 max-w-[720px] font-serif text-[17px] italic leading-relaxed text-ink/80">
            An example synthetic-patient. Each dot is CALM’s risk at a 3-month
            assessment, using only the labs available that day; the bands are
            the low, intermediate and high zones. This synthetic-patient is low
            risk for years, then rises into the high zone before progressing
            {riser ? ` at month ${Math.round(riser.outcome.day / DPM)}` : ''}.
          </figcaption>
        </figure>
      </section>

      <OnThisPage />

      <Section id="why" title="Why CALM">
        <div className="prose-calm max-w-[680px]">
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

      <Section id="inputs" title="Six labs patients already get">
        <dl className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
          {LABS.map(([n, u, d]) => (
            <div key={n} className="border-t border-rule py-3">
              <dt className="text-[16px] font-bold">{n} <span className="font-normal text-muted">({u})</span></dt>
              <dd className="mt-0.5 text-[14.5px] text-muted">{d}</dd>
            </div>
          ))}
        </dl>
        <div className="prose-calm mt-8 max-w-[680px]">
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
        {riser && <div className="mt-6"><FourViews p={riser} /></div>}
        <p className="mt-3 max-w-[720px] font-serif text-[15px] italic text-ink/75">
          Synthetic-patient. The same four views are computed for every lab and
          for the FLC ratio. Missing values carry the last measurement forward.
        </p>
      </Section>

      <Section id="reading" title="CALM reads the visits in order and never looks ahead">
        <div className="prose-calm max-w-[680px]">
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
        <div className="mt-8">
          {riser && cfg ? <Scrubber p={riser} cfg={cfg} />
            : <div className="h-96 bg-band" />}
        </div>
      </Section>

      <Section id="zones" title="From a score to a risk zone">
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-3">
          {[
            ['Recenter', 'Raw scores drift downward the longer a patient is followed. Each score is compared with the cohort\'s average score at the same point in follow-up, so a score means the same thing at month 6 and at year 6.'],
            ['Convert to a probability', 'A logistic map (Platt scaling) turns the recentered score into the probability of progressing within the next 2 years.'],
            ['Assign a zone', 'Zone boundaries were set so that at the 6-month assessment each zone\'s 2-year progression rate matched the corresponding Mayo 20/2/20 group. The aim: a patient in CALM\'s high zone at any point in follow-up has about the same 2-year risk as a newly diagnosed Mayo high-risk patient.'],
          ].map(([t, d], i) => (
            <div key={t}>
              <p className="font-serif text-[44px] font-medium leading-none text-ink/30">{i + 1}</p>
              <p className="mt-3 text-[16px] font-bold">{t}</p>
              <p className="mt-1.5 text-[15.5px] leading-[1.6] text-ink/85">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 overflow-x-auto">
          <table className="w-full max-w-2xl text-[15px]">
            <thead>
              <tr className="border-b border-ink/80 text-left text-[13px] text-muted">
                <th className="pb-2 pr-4 font-normal">2-year progression, assessments from 6 to 48 months</th>
                <th className="pb-2 pr-4 font-normal">MSK</th>
              </tr>
            </thead>
            <tbody>
              {(['high', 'int', 'low'] as const).map(z => {
                const name = z === 'high' ? 'High' : z === 'int' ? 'Intermediate' : 'Low';
                return (
                  <tr key={z} className="border-b border-rule">
                    <td className="py-2.5 pr-4 font-bold" style={{ color: ZONE_COLOR[name] }}>{name} zone</td>
                    <td>{zones2yr.msk[z]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="prose-calm mt-8 max-w-[680px]">
          <p>
            Because CALM keeps updating, it can also move a patient{' '}
            <strong>down</strong>. Patients whose risk returned to the low zone
            after an intermediate or high assessment had the same 2-year
            progression rate as patients CALM never escalated:{' '}
            {deEscalation.returnedToLow} versus {deEscalation.neverEscalated}.
          </p>
        </div>
      </Section>

      <Section id="performance" title="How well CALM ranks patients">
        <Columns n={2} items={[
          ['Global C-index', <>
            Take two patients. How often does the one who progresses sooner
            get the higher risk score? This asks whether CALM ranks patients
            correctly over the whole course of their disease.
          </>],
          ['Dynamic C-index', <>
            At the moment a patient progresses, did CALM's most recent
            assessment rank them above everyone still being watched? This asks
            whether the score is right <em>at the time it is used</em>.
          </>],
        ]} />
        <div className="mt-10 overflow-x-auto">
          <table className="w-full max-w-3xl text-[15px]">
            <thead>
              <tr className="border-b border-ink/80 text-left text-[13px] text-muted">
                <th className="pb-2 pr-4 font-normal">Model (MSK, out-of-fold)</th>
                <th className="pb-2 pr-4 font-normal">Global C-index</th>
                <th className="pb-2 pr-4 font-normal">Dynamic C-index</th>
              </tr>
            </thead>
            <tbody>
              {discrimination.map(r => (
                <tr key={r.model} className="border-b border-rule">
                  <td className="py-2.5 pr-4">{r.model}</td>
                  <td className="py-2.5 pr-4 font-bold tabular-nums">
                    {r.global.toFixed(3)}
                    {'globalCi' in r && <span className="font-normal text-muted"> ({r.globalCi})</span>}
                  </td>
                  <td className="py-2.5 pr-4 font-bold tabular-nums">
                    {r.dynamic.toFixed(3)}
                    {'dynamicCi' in r && <span className="font-normal text-muted"> ({r.dynamicCi})</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="prose-calm mt-8 max-w-[680px]">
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

      <Section id="real-world" title="Missed visits, and lighter monitoring for low-risk patients">
        <Columns n={2} items={[
          ['Missed visits', <>
            Removing up to three random visits from the middle of each
            patient's history left the global C-index essentially unchanged
            ({missedVisits.threeRandomRemoved} vs {missedVisits.allVisits}). With
            ten removed it fell to {missedVisits.tenRandomRemoved}. Losing the
            most recent visits, as when a patient is lost to follow-up,
            mattered more: {missedVisits.tenRecentRemoved} with ten removed.
          </>],
          ['Fewer visits for low-risk patients', <>
            Among {RM.lowAt6mo} patients in the low zone at 6 months,{' '}
            {RM.escalatedProgressors} later rose in risk and progressed. With
            quarterly visits for 2 years and then every 6 months, all{' '}
            {RM.escalatedProgressors} were still flagged before progression (
            {RM.semiannualAfter2y.onTime} on time, {RM.semiannualAfter2y.late}{' '}
            later), with {RM.semiannualAfter2y.fewerVisits} fewer visits. These
            are simulations on retrospective data.
          </>],
        ]} />
      </Section>

      <Section id="limits" title="What CALM does not do">
        <ul className="max-w-[680px] list-disc space-y-2.5 pl-5 text-[17px] leading-[1.6] marker:text-muted">
          <li>All data are retrospective. CALM has not been tested prospectively.</li>
          <li>It was trained at a tertiary referral center, where progression is more common than in the general SMM population.</li>
          <li>It uses no cytogenetics or imaging. Progressions found on imaging without preceding lab changes, such as new bone lesions, are hard for it to anticipate.</li>
          <li>The missed-visit and reduced-monitoring results are simulations, not observations of patients on those schedules.</li>
          <li>It is a research tool. It is not cleared by any regulator and must not guide an individual patient's care.</li>
        </ul>
      </Section>

      <Section id="your-data" title="Train CALM on your data for the best results">
        <div className="max-w-[680px] space-y-4 text-[17px] leading-[1.65]">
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
        <p className="mt-6 flex flex-wrap gap-x-7 gap-y-2 text-[17px]">
          <a href={CODE_URL} className="text-accent hover:underline">Get the training code ›</a>
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent hover:underline">Email {CONTACT_NAME} ›</a>
        </p>
        <p className="mt-3 text-[15px] text-muted">
          Need help? Email {CONTACT_NAME} at{' '}
          <a className="text-link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </Section>

      <Section id="technical" title="Under the hood">
        <div className="grid gap-x-12 gap-y-8 text-[15px] leading-[1.65] text-ink/85 md:grid-cols-2">
          <div>
            <h3 className="font-serif text-[21px] font-medium text-ink">Architecture</h3>
            <p className="mt-1.5">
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
            <h3 className="font-serif text-[21px] font-medium text-ink">Input channels</h3>
            <p className="mt-1.5">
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
            <h3 className="font-serif text-[21px] font-medium text-ink">Training objective</h3>
            <p className="mt-1.5">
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
            <h3 className="font-serif text-[21px] font-medium text-ink">Calibration and zones</h3>
            <p className="mt-1.5">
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
            <h3 className="font-serif text-[21px] font-medium text-ink">Explanations</h3>
            <p className="mt-1.5">
              The heat maps on the example pages and in the calculator are
              integrated gradients (50 steps) from an all-zero baseline in standardized feature space, which is the
              cohort-average input. Attributions are summed over visits and over
              each lab's four views and divided by their pooled standard
              deviation across MSK assessments, so one color scale fits every
              patient.
            </p>
          </div>
          <div>
            <h3 className="font-serif text-[21px] font-medium text-ink">Evaluation</h3>
            <p className="mt-1.5">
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
            <h3 className="font-serif text-[21px] font-medium text-ink">This website's copy of the model</h3>
            <p className="mt-1.5">
              The model is exported to one ONNX file per arm and run in the
              browser with onnxruntime-web; it matches PyTorch to better than 10
              <sup>−6</sup>, and the browser's feature code is tested against the
              Python feature code. A second file per arm holds the same model's
              gradients, for the calculator's lab contributions; they match the
              Python attributions to better than 10<sup>−3</sup> cohort SD. The
              calculator downloads these files once, and the values you enter
              never leave your browser.
            </p>
          </div>
        </div>
      </Section>

      <Section id="model-card" title={`${MODEL_VERSION} at a glance`}>
        <dl className="grid max-w-4xl text-[15.5px] sm:grid-cols-[200px_1fr]">
          {([
            ['Intended use', 'Research on longitudinal risk in smoldering multiple myeloma: method comparison and hypothesis generation for risk-adapted surveillance.'],
            ['Not intended for', 'Decisions about the diagnosis, monitoring or treatment of an individual patient.'],
            ['Population', 'Adults with IMWG-defined SMM, at least two lab visits and at least 90 days of follow-up after diagnosis.'],
            ['Development data', `${msk.n} patients at Memorial Sloan Kettering, diagnosed ${msk.diagnosed} (median age ${msk.medianAge}; ${msk.progressed} progressed over a median ${msk.medianFollowupY} years).`],
            ['Inputs', 'Visit dates and six labs (involved and uninvolved FLC in mg/dL; M-spike, total protein, albumin, hemoglobin in g/dL); optional BMPC % at diagnosis.'],
            ['Outputs', 'Every 3 months from diagnosis: a calibrated risk score, a 2-year progression probability, and a low, intermediate or high zone.'],
            ['Version', MODEL_VERSION],
            ['Preprint', <a href={PREPRINT_URL} className="text-link">medRxiv 2026, doi:{PREPRINT_DOI}</a>],
            ['License', "Code and the website's model files under AGPL-3.0; the Python weights will be released on publication."],
          ] as [string, ReactNode][]).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="border-t border-rule pt-3 font-bold sm:pb-3">{k}</dt>
              <dd className="pb-3 leading-[1.6] text-ink/85 sm:border-t sm:border-rule sm:pt-3">{v}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
