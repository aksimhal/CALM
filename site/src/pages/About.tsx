import {
  AUTHORS, PREPRINT_BIBTEX, PREPRINT_CITATION, PREPRINT_TITLE, PREPRINT_URL,
} from '../content/about';

export default function About() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">About</h1>
      <p className="mt-2 text-sm text-neutral-600">
        CALM is described in the preprint{' '}
        <a className="text-accent underline underline-offset-2" href={PREPRINT_URL}>
          <em>{PREPRINT_TITLE}</em>
        </a>{' '}
        (medRxiv, 2026).
      </p>

      <h2 className="mt-8 text-lg font-semibold">Authors</h2>
      <ol className="mt-3 space-y-1 text-[15px] text-neutral-800">
        {AUTHORS.map(a => (
          <li key={a.name}>
            {a.name}{a.equal && <span className="text-accent">*</span>}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-neutral-500">*Equal contributions.</p>

      <h2 className="mt-8 text-lg font-semibold">How to cite</h2>
      <p className="mt-2 text-sm text-neutral-700">{PREPRINT_CITATION}</p>
      <pre className="mt-3 whitespace-pre-wrap break-words rounded-md border border-neutral-200 bg-white p-3 text-xs leading-relaxed text-neutral-700">
        {PREPRINT_BIBTEX}
      </pre>

      <h2 className="mt-8 text-lg font-semibold">Privacy</h2>
      <p className="mt-2 text-sm text-neutral-600">
        This site counts visits with GoatCounter, which uses no cookies and
        collects no personal information. Values entered in the calculator
        never leave your browser.
      </p>
    </div>
  );
}
