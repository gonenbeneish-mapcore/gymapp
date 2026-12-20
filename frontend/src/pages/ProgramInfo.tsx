import type { ReactNode } from "react";
import { Button } from "../ui/Button";

/** How the 3-day beginner program works, in short. Shown from the Train tab. */
export function ProgramInfo({ onDone }: { onDone: () => void }) {
  return (
    <div className="flex flex-col gap-4 text-[15px] leading-relaxed text-ink-2">
      <div>
        <h2 className="font-display text-[28px] font-semibold tracking-[-0.02em] text-ink">3-day beginner</h2>
        <p className="mt-1">
          Three full-body workouts, A, B and C, once each a week with a rest day between (for example Sunday, Tuesday
          and Thursday). Each takes about an hour with the warm-up.
        </p>
      </div>
      <Part title="Week 1: find your weights">
        Every exercise starts light. Do the bottom of the rep range, tick the set and say how many more reps you had
        left. The app goes up until a set leaves about 3–4, then saves that weight to your plan.
      </Part>
      <Part title="Week 2: settle the effort">
        Do every set at those weights and stop with the reps left shown under the exercise. If a weight is clearly off,
        change it.
      </Part>
      <Part title="From week 3: reps, then weight">
        A card on each exercise says what to do, based on last time:
        <ul className="mt-1.5 list-disc pl-5">
          <li>not every set at the top of the range yet: same weight, add 1–2 reps</li>
          <li>every set at the top, at the right effort: add the smallest step</li>
          <li>the first set fell below the range after a step up: go back</li>
          <li>it felt harder than the aim: stay at that weight</li>
          <li>no new rep or weight for 2 weeks: check sleep, food and stress, then drop about 10%</li>
        </ul>
      </Part>
      <Part title="Reps left in the tank">
        How many more good reps you could have done when you stopped. The big lifts stop with 2–3 left; the small moves
        at the end go closer, to 0–2. After each exercise the app asks, so it can tell when to go up.
      </Part>
      <Part title="Lighter weeks">
        Every 6 to 8 weeks, or sooner if lifts go backwards, joints ache or sleep is poor: same workouts, about half the
        sets, 4 or more reps left, same weight or about 10% less. Then back to normal.
      </Part>
      <Part title="Adding sets later">
        Only after weeks 6–8, and only if your sets hit the effort, you're still progressing and soreness is gone before
        the next session. Add 1 set to one or two exercises at a time, and stop when performance drops.
      </Part>
      <Part title="Staying safe">
        Warm up with 5–10 minutes of easy cardio and 1–3 light sets of the first exercise. Never add weight if the form
        slipped. Go close to failure on machines and small dumbbell moves, not on squats or presses. Muscle burn is
        normal; sharp or joint pain is not, so stop that exercise.
      </Part>
      <Part title="Fitted to your gym">
        The plan uses your gym's machines where they fit: seated leg curl, the lateral raise machine in A, the triceps
        extension, shoulder press, seated row and biceps curl machines, and the plate-loaded seated calf raise. The squat
        starts as a goblet squat while you learn it.
      </Part>
      <Button size="lg" block onClick={onDone}>
        Got it
      </Button>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="font-bold text-ink">{title}</h3>
      <div className="mt-0.5">{children}</div>
    </section>
  );
}
