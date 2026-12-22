import type { Advice, Target } from "./coach";
import { weight } from "./format";

export type AdviceText = {
  title: string;
  body: string;
  /** A weight the user can apply with one tap. */
  useKg?: number;
  /** "go": a step forward; "steady": keep at it; "careful": back off or hold. */
  tone: "go" | "steady" | "careful";
};

export type TextOptions = {
  /** The exercise is done for time (reps hold seconds). */
  timed?: boolean;
  plateLoaded?: boolean;
  oneHorn?: boolean;
  target?: Target | null;
};

/** "2–3" reps left, or "2". */
export function rirLabel(t: { min: number; max: number }): string {
  return t.max > t.min ? `${t.min}–${t.max}` : String(t.min);
}

function dateLabel(ms: number) {
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Plain-English wording for a piece of advice. */
export function adviceText(a: Advice, o: TextOptions = {}): AdviceText {
  const unit = o.timed ? "s" : "reps";
  switch (a.kind) {
    case "settle": {
      const t = o.target;
      const left = t?.rirMin !== undefined ? `${rirLabel({ min: t.rirMin, max: t.rirMax ?? t.rirMin })} reps left` : "a couple of reps left";
      return {
        title: "Settle the effort",
        body: `${weight(a.kg)} is the weight you found. Do every set and stop with ${left}. If it's clearly too light or too heavy, change it.`,
        tone: "steady",
      };
    }
    case "add-weight": {
      const how =
        a.next.how === "add-on"
          ? " Turn on the small extra-weight switch."
          : a.next.how === "plate"
            ? o.plateLoaded
              ? o.oneHorn
                ? " Add one small plate."
                : " Add a small plate to each arm."
              : a.next.switchOff
                ? " Move the pin one plate down and turn the small switch off."
                : " Move the pin one plate down."
            : "";
      return {
        title: "Time to go heavier",
        body: `Last time every set reached ${a.topReps} ${unit} at ${weight(a.lastKg)}.${how} Expect fewer reps at first.`,
        useKg: a.next.kg,
        tone: "go",
      };
    }
    case "top":
      return {
        title: "Top of the stack",
        body: `Every set reached ${a.topReps} ${unit} at ${weight(a.lastKg)}. This machine can't go heavier, so add reps or slow the lowering down.`,
        tone: "steady",
      };
    case "bodyweight-top":
      return {
        title: "Top of the range",
        body: o.timed
          ? `Every set reached ${a.topReps} s. Hold longer, or make it harder (feet wider apart, or lift one foot).`
          : `Every set reached ${a.topReps} reps. Make it harder: a harder version, or lower more slowly.`,
        tone: "go",
      };
    case "add-reps": {
      const done = a.kg > 0 ? `${a.reps.join(", ")} at ${weight(a.kg)}` : `${a.reps.join(", ")} ${unit}`;
      const more = o.timed ? "hold a few seconds longer" : "add 1 or 2 reps somewhere";
      const todo = a.kg > 0 ? `Keep ${weight(a.kg)} and ${more}` : more.charAt(0).toUpperCase() + more.slice(1);
      return {
        title: o.timed ? "Hold a bit longer" : "Add a rep or two",
        body: `Last time: ${done}. ${todo}, at the same effort. The goal is ${a.topReps}${o.timed ? " s" : ""} on every set.`,
        tone: "steady",
      };
    }
    case "go-back":
      return {
        title: "Step back a little",
        body: `At ${weight(a.triedKg)} your first set fell below ${a.lo} ${unit}. Go back to ${weight(a.kg)} and build reps for a week or two.`,
        useKg: a.kg,
        tone: "careful",
      };
    case "hold":
      return {
        title: `Stay at ${weight(a.kg)}`,
        body: `Last time you had ${a.rir} ${a.rir === 1 ? "rep" : "reps"} left, harder than the ${rirLabel(a.target)} aimed for. Repeat this weight until it feels right.`,
        tone: "careful",
      };
    case "stalled":
      return {
        title: "Stuck for 2 weeks",
        body: `No new rep or weight since ${dateLabel(a.since)}. Check sleep, food and stress first. Then drop about 10% to ${weight(a.lighterKg)} and build back up.`,
        useKg: a.lighterKg,
        tone: "careful",
      };
  }
}
