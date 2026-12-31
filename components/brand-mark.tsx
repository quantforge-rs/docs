/** The mark of quantforge.rs, as its `components/brand-mark.tsx` draws it. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="1.25 3.75 43.25 43.25" aria-hidden="true" className={className}>
      <path
        d="M26.806 33.74A14 14 0 1 1 34.981 20.267"
        fill="none"
        stroke="currentColor"
        strokeWidth={6.5}
      />
      <line
        x1={36}
        y1={23.75}
        x2={36}
        y2={45.25}
        strokeWidth={3.5}
        strokeLinecap="round"
        className="stroke-brand"
      />
      <rect x={30} y={27.5} width={12} height={15} rx={2.5} className="fill-brand" />
    </svg>
  );
}
