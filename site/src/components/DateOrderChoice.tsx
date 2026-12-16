import { longDate, parseDate, type DateOrder } from '../lib/dates';

/** Two buttons that spell out both readings of an ambiguous date, e.g.
 *  "Month first: 03/04/2020 = March 4, 2020". */
export default function DateOrderChoice({ example, value, onChange }: {
  example: string; value: DateOrder | null; onChange: (o: DateOrder) => void;
}) {
  const options: { o: DateOrder; label: string }[] = [
    { o: 'mdy', label: 'Month first' },
    { o: 'dmy', label: 'Day first' },
  ];
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Date order">
      {options.map(({ o, label }) => (
        <button key={o} type="button" onClick={() => onChange(o)} aria-pressed={value === o}
          className={`rounded-[3px] border px-2.5 py-1 text-[13px] transition-colors ${value === o
            ? 'border-accent bg-accent-soft font-bold text-accent'
            : 'border-[#CFCFCB] bg-white text-ink hover:border-ink/40'}`}>
          {label}: {example} = {longDate(parseDate(example, o))}
        </button>
      ))}
    </div>
  );
}
