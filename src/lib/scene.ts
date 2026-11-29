/**
 * The twelve conversation scenes of the elder's screen. A scene is a pure function of what REALLY happened (the spoken-setup step the
 * assistant is now asking, an emergency, a My Day question, a low-mood utterance, an acknowledged alert); nothing here is a timer.
 * Shared by the server (which decides) and the client (which draws).
 */
export const SCENES = ["welcome", "name", "age", "world", "medicines", "family", "privacy", "companion", "day", "listening", "help", "connected"] as const;
export type Scene = (typeof SCENES)[number];

export const SCENE_TITLES: Record<Scene, string> = {
  welcome: "Welcome",
  name: "Name",
  age: "Age",
  world: "Your world",
  medicines: "Your medicines",
  family: "Family connection",
  privacy: "Your privacy",
  companion: "Meet your companion",
  day: "My day",
  listening: "A listening ear",
  help: "Getting help",
  connected: "Connected care",
};

/** The scene for the spoken-setup question being asked now. */
export function sceneForStep(step: string | null | undefined): Scene {
  switch (step) {
    case undefined:
    case null:
    case "language":
      return "welcome";
    case "name":
    case "name_confirm":
    case "address":
    case "voice":
      return "name";
    case "age":
      return "age";
    case "people":
    case "people_confirm":
    case "interest":
    case "interest_confirm":
    case "routine":
    case "routine_confirm":
      return "world";
    case "meds":
    case "meds_slot":
    case "meds_more":
      return "medicines";
    case "family":
      return "family";
    case "sharing":
      return "privacy";
    default:
      return "name";
  }
}

export type SceneInput = {
  emergency?: boolean;
  /** Set while spoken setup is the thing being answered: the step now being asked, or null when setup has just finished. */
  onboarding?: { next: string | null } | null;
  myDay?: boolean;
  low?: boolean;
};

export function sceneForTurn(i: SceneInput): Scene {
  if (i.emergency) return "help";
  if (i.onboarding) return i.onboarding.next ? sceneForStep(i.onboarding.next) : "companion";
  if (i.myDay) return "day";
  if (i.low) return "listening";
  return "day";
}

/** The scene a screen starts in when it opens (before any turn): the step setup is waiting on, or the day view once set up. */
export function initialScene(state: { onboarded: boolean; step?: string | null }): Scene {
  return state.onboarded ? "day" : sceneForStep(state.step);
}

export const isScene = (v: unknown): v is Scene => typeof v === "string" && (SCENES as readonly string[]).includes(v);
