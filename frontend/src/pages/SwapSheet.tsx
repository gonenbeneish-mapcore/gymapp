import type { Exercise } from "../data/types";
import { exerciseMeta } from "../domain/exerciseSearch";
import { Button } from "../ui/Button";
import { ExerciseThumb } from "../ui/ExerciseThumb";
import { SearchIcon } from "../ui/icons";
import { GroupedList, ListRow } from "../ui/list";
import { Sheet } from "../ui/Sheet";

/** Swap the current exercise for one that trains the same muscles, or any other. */
export function SwapSheet({
  open,
  current,
  exercises,
  inWorkout,
  doneSets,
  onClose,
  onPick,
  onBrowse,
  onRemove,
}: {
  open: boolean;
  current: Exercise;
  exercises: Map<string, Exercise>;
  inWorkout: Set<string>;
  doneSets: number;
  onClose: () => void;
  onPick: (e: Exercise) => void;
  onBrowse: () => void;
  /** Missing when it can't be removed (sets done, or it's the only exercise). */
  onRemove?: () => void;
}) {
  const alternatives = current.alternatives
    .map((id) => exercises.get(id))
    .filter((e): e is Exercise => !!e && !inWorkout.has(e.id));

  return (
    <Sheet open={open} onClose={onClose} title={`Swap ${current.name}`}>
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Swap {current.name}</h2>
          <p className="mt-1 text-sm text-ink-2">
            Only for this workout; your plan stays the same.
            {doneSets ? ` The ${doneSets === 1 ? "set" : `${doneSets} sets`} you already did will be kept.` : ""}
          </p>
        </div>
        {alternatives.length ? (
          <GroupedList>
            {alternatives.map((e) => (
              <ListRow
                key={e.id}
                leading={<ExerciseThumb exercise={e} />}
                title={e.name}
                subtitle={exerciseMeta(e)}
                onClick={() => onPick(e)}
              />
            ))}
          </GroupedList>
        ) : null}
        <Button size="lg" block variant="secondary" icon={<SearchIcon size={18} />} onClick={onBrowse}>
          All exercises
        </Button>
        {onRemove ? (
          <button type="button" onClick={onRemove} className="h-11 text-sm font-semibold text-danger">
            Leave it out of this workout
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
