import clsx from "clsx";

/** A grid of values to pick one from with one tap, e.g. rest times. */
export function ChoiceGrid({
  choices,
  value,
  label,
  onPick,
}: {
  choices: number[];
  value: number;
  label: (n: number) => string;
  onPick: (n: number) => void;
}) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {choices.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          onClick={() => onPick(n)}
          className={clsx(
            "h-14 rounded-[14px] font-display text-[17px] font-semibold tabular",
            value === n ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink",
          )}
        >
          {label(n)}
        </button>
      ))}
    </div>
  );
}
