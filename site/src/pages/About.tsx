import {
  AUTHORS, PREPRINT_BIBTEX, PREPRINT_CITATION, PREPRINT_TITLE, PREPRINT_URL,
} from '../content/about';

export default function About() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-10 pb-16 sm:pt-14">
     <div className="max-w-[720px]">
      <h1 className="font-serif text-[38px] font-medium leading-[1.1] sm:text-[48px]">About</h1>
      <p className="mt-4 text-[17px] leading-[1.6] text-ink/90">
        CALM is described in the preprint{' '}
        <a className="text-accent" href={PREPRINT_URL}>
          <em>{PREPRINT_TITLE}</em>
        </a>{' '}
        (medRxiv, 2026).
      </p>

      <h2 className="mt-12 font-serif text-[26px] font-medium">Authors</h2>
      <ol className="mt-3 space-y-1 text-[16px]">
        {AUTHORS.map(a => (
          <li key={a.name}>
            {a.name}{a.equal && <span className="text-accent">*</span>}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[13px] text-muted">*Equal contributions.</p>

      <h2 className="mt-12 font-serif text-[26px] font-medium">How to cite</h2>
      <p className="mt-3 text-[16px] leading-[1.6]">{PREPRINT_CITATION}</p>
      <pre className="mt-4 whitespace-pre-wrap break-words bg-band p-4 text-[12.5px] leading-relaxed text-ink/85">
        {PREPRINT_BIBTEX}
      </pre>

      <h2 className="mt-12 font-serif text-[26px] font-medium">Privacy</h2>
      <p className="mt-3 text-[16px] leading-[1.6]">
        This site counts visits with GoatCounter, which uses no cookies and
        collects no personal information. Values entered in the calculator
        never leave your browser.
      </p>
     </div>
    </div>
  );
}
