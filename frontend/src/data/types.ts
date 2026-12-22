export type Equipment = "machine" | "free" | "cable" | "bodyweight";
export type Muscle =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "adductors"
  | "core";

/** What a body measurement records. Weight is in kg, everything else in cm. */
export type MeasureKind = "weight" | "waist";

/** One weigh-in or tape measurement. */
export type Measurement = {
  id: string;
  kind: MeasureKind;
  value: number;
  /** When it was taken (ms since epoch). */
  at: number;
};

/** About the user; drives BMI, waist-to-height and the goal bar. */
export type Profile = {
  heightCm?: number;
  goalKg?: number;
};

/** Facts about a specific machine model (from the maker's spec page). */
export type MachineSpec = {
  /** Heaviest setting on the weight stack, in kg. */
  stackKg?: number;
  /** Extra weight a lever adds on top of the selected plate, in kg. */
  addOnKg?: number;
  /** Weight of one plate on the stack, in kg, when the maker lists it. */
  plateKg?: number;
  /** Loaded with weight plates on each arm instead of a pin-selected stack. */
  plateLoaded?: boolean;
  /** What each arm weighs with no plates on (from the machine's placard), or the whole lever when there's one horn. */
  emptyKgPerSide?: number;
  /** Plates all go on one horn (e.g. a calf raise), not on two separate arms. */
  oneHorn?: boolean;
  /** The kg printed next to each pin hole on the stack, lightest first (e.g. 5, 9, 14, 18 on a pound stack). */
  weights?: number[];
  /** What can be adjusted before a set; [] = nothing to adjust. */
  adjust?: string[];
};

/** Built-in catalog entry. User-specific notes live in `ExerciseNote`. */
export type Exercise = {
  id: string;
  name: string;
  equipment: Equipment;
  primary: Muscle[];
  secondary: Muscle[];
  description: string;
  steps: string[];
  mistakes: string[];
  alternatives: string[];
  /** Photo URL (e.g. the maker's product photo, cached for offline use); absent = muscle chart. */
  image?: string;
  videoUrl?: string;
  source?: { brand: string; model?: string };
  machine?: MachineSpec;
  /** Done for time, not reps (e.g. a plank): the reps field holds seconds. */
  timed?: boolean;
  builtIn: boolean;
};

/** Things the user records about an exercise; never overwritten by catalog updates. */
export type ExerciseNote = {
  exerciseId: string;
  mySetup?: string;
  /** Weight of one plate on this machine's stack, as measured at the gym. */
  plateKg?: number;
  /** The kg on each pin setting of this machine, as read at the gym; replaces the catalog's list. */
  weights?: number[];
  /** Whether this machine has the small extra-weight switch, when the user says otherwise than the catalog. */
  hasSwitch?: boolean;
};

export type SetType = "normal" | "warmup" | "drop" | "failure";

/** One planned set. With `repsMax`, the target is a range: `reps` to `repsMax` (e.g. 8–12). */
export type PlannedSet = {
  kg: number;
  reps: number;
  repsMax?: number;
  type?: SetType;
  /** When the weight or the reps were last changed on purpose. Newer than the last workout, they win over what was done then. */
  kgAt?: number;
  repsAt?: number;
};

/** Reps in reserve: how many more good reps were left when the set stopped. */
export type RirRange = { min: number; max: number };

export type WorkoutExercise = {
  exerciseId: string;
  restSeconds?: number;
  sets: PlannedSet[];
  /** How close to failure each work set should end, e.g. 1–2 reps left. */
  targetRir?: RirRange;
  /** Smallest weight jump for this exercise (e.g. 2 kg for dumbbells), used to find and raise the weight. */
  stepKg?: number;
  /** The working weight hasn't been found yet: the next workout finds it, starting from the planned kg. */
  needsWeight?: boolean;
};

/** A saved workout plan (template). */
export type Workout = {
  id: string;
  name: string;
  order: number;
  restSeconds: number;
  exercises: WorkoutExercise[];
  createdAt: number;
  /** Set when the workout came from a ready-made program; workouts of one program rotate together. */
  programId?: string;
};

export type SessionSet = {
  kg: number;
  reps: number;
  type: SetType;
  done: boolean;
  doneAt?: number;
  /** What was done in this set position last time, for the "Previous" column. */
  prevKg?: number;
  prevReps?: number;
  /** What the workout plan asked for in this set, kept so History can show planned vs done. */
  targetKg?: number;
  targetReps?: number;
  /** Top of the plan's rep range for this set, when it has one. */
  targetRepsMax?: number;
  /** Reps the user says were left in the tank when the set ended. */
  rir?: number;
};

export type SessionExercise = {
  /** Stable id within the session, so entries can be swapped or reordered without losing track. */
  key: string;
  exerciseId: string;
  restSeconds: number;
  sets: SessionSet[];
  /** Copied from the plan. */
  targetRir?: RirRange;
  stepKg?: number;
  /** Finding the working weight: light sets that go up until one feels right. */
  calibrating?: boolean;
  /** The working weight that was found (and saved to the plan). */
  foundKg?: number;
  /** The user chose not to say how many reps were left. */
  effortSkipped?: boolean;
  /** While finding the weight: how many work sets to do once it's found. */
  plannedSets?: number;
};

/** A workout being done or already done. `endedAt` unset = in progress. */
export type Session = {
  id: string;
  workoutId?: string;
  name: string;
  startedAt: number;
  endedAt?: number;
  currentIndex: number;
  restEndsAt?: number | null;
  restTotalMs?: number;
  feel?: number;
  notes?: string;
  exercises: SessionExercise[];
};
