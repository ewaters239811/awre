export const STILLNESS_DURATION_SECONDS = 300;
export const STILLNESS_AUDIO_SRC = "/audio/stillness.mp3";

export type StillnessState = {
  status: "idle" | "loading" | "playing" | "paused" | "complete" | "error";
  elapsed: number;
};
export type StillnessEvent =
  | { type: "begin"; restart: boolean }
  | { type: "play" | "pause" | "complete" | "fail" | "reset" }
  | { type: "time"; seconds: number };

export const initialStillnessState: StillnessState = { status: "idle", elapsed: 0 };

export function stillnessReducer(state: StillnessState, event: StillnessEvent): StillnessState {
  switch (event.type) {
    case "begin": return { status: "loading", elapsed: event.restart ? 0 : state.elapsed };
    case "play": return state.status === "loading" || state.status === "paused" ? { ...state, status: "playing" } : state;
    case "pause": return state.status === "playing" || state.status === "loading" ? { ...state, status: "paused" } : state;
    case "time": {
      if (!["playing", "paused"].includes(state.status) || !Number.isFinite(event.seconds)) return state;
      return { ...state, elapsed: Math.min(STILLNESS_DURATION_SECONDS, Math.max(state.elapsed, event.seconds)) };
    }
    case "complete": return { status: "complete", elapsed: STILLNESS_DURATION_SECONDS };
    case "fail": return { ...state, status: "error" };
    case "reset": return initialStillnessState;
  }
}

export function stillnessRemaining(elapsed: number) {
  return Math.max(0, Math.ceil(STILLNESS_DURATION_SECONDS - Math.max(0, elapsed)));
}

export function formatStillnessTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function hasFinishedStillness(audio: { currentTime: number; duration: number }) {
  return Number.isFinite(audio.currentTime) && Number.isFinite(audio.duration) &&
    audio.currentTime >= STILLNESS_DURATION_SECONDS - 0.1 && audio.duration >= STILLNESS_DURATION_SECONDS - 0.1;
}
