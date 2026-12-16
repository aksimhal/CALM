/** The three labs that moved one assessment's score the most, with direction
 *  and size in cohort-SD units (shared by the example pages and Try CALM). */
export default function Contributions({ rows, values }: {
  rows: string[]; values: number[];
}) {
  const top = rows.map((r, i) => ({ r, v: values[i] }))
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 3);
  return (
    <ul className="mt-1.5 space-y-1">
      {top.map(d => (
        <li key={d.r} className="flex justify-between gap-2">
          <span>{d.r}</span>
          <span className={d.v >= 0 ? 'text-[#C4443C]' : 'text-[#2F5FA8]'}>
            {d.v >= 0 ? 'raises' : 'lowers'} {Math.abs(d.v).toFixed(1)} SD
          </span>
        </li>
      ))}
    </ul>
  );
}
