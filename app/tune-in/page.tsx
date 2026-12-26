"use client";

import { useCallback, useEffect, useId, useReducer, useRef, useState } from "react";
import { Check, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toDateKey } from "@/lib/date-key";
import { markMeditationCompleted } from "@/lib/meditation-storage";
import { enterStillnessImmersion } from "@/lib/stillness-immersion";
import {
  formatStillnessTime, hasFinishedStillness, initialStillnessState,
  STILLNESS_AUDIO_SRC, STILLNESS_DURATION_SECONDS, stillnessReducer, stillnessRemaining,
} from "@/lib/stillness";

export default function StillnessPage() {
  const [state, dispatch] = useReducer(stillnessReducer, initialStillnessState);
  const [muted, setMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const controlRef = useRef<HTMLButtonElement>(null);
  const active = useRef(true);
  const requestId = useRef(0);
  const completed = useRef(false);
  const stopped = useRef(true);
  const timerId = useId();

  const finish = useCallback(() => {
    const audio = audioRef.current;
    if (!active.current || completed.current || !audio || !hasFinishedStillness(audio)) return;
    completed.current = true;
    stopped.current = true;
    audio.pause();
    dispatch({ type: "complete" });
    markMeditationCompleted(toDateKey(new Date()));
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "none";
  }, []);

  const fail = useCallback(() => {
    requestId.current++;
    stopped.current = true;
    audioRef.current?.pause();
    dispatch({ type: "fail" });
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "none";
  }, []);

  const begin = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    const id = ++requestId.current;
    const restart = Boolean(stopped.current || completed.current || audio.ended || audio.error || audio.currentTime >= STILLNESS_DURATION_SECONDS);
    dispatch({ type: "begin", restart });
    try {
      if (restart) {
        if (audio.error) audio.load();
        if (audio.currentTime !== 0) audio.currentTime = 0;
        completed.current = false;
      }
      stopped.current = false;
      // Start in the user gesture; no generated URL or API call blocks iPhone playback.
      await audio.play();
      if (active.current && id === requestId.current) dispatch({ type: "play" });
    } catch {
      if (active.current && id === requestId.current) fail();
    }
  }, [fail]);

  const pause = useCallback(() => {
    requestId.current++;
    audioRef.current?.pause();
    dispatch({ type: "pause" });
  }, []);

  const reset = useCallback(() => {
    requestId.current++;
    stopped.current = true;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      try { audio.currentTime = 0; } catch { audio.load(); }
    }
    completed.current = false;
    dispatch({ type: "reset" });
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "none";
  }, []);

  useEffect(() => {
    active.current = true;
    const audio = audioRef.current;
    if (audio) audio.volume = 0.8;
    return () => {
      active.current = false;
      stopped.current = true;
      audio?.pause();
    };
  }, []);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const media = navigator.mediaSession;
    if (typeof MediaMetadata !== "undefined") media.metadata = new MediaMetadata({ title: "Stillness", artist: "ClearPth" });
    const handlers = { play: () => void begin(), pause, stop: reset };
    for (const [name, handler] of Object.entries(handlers)) {
      try { media.setActionHandler(name as MediaSessionAction, handler); } catch { /* Some browsers support only a subset of media actions. */ }
    }
    return () => {
      for (const name of Object.keys(handlers)) {
        try { media.setActionHandler(name as MediaSessionAction, null); } catch { /* Unsupported media action. */ }
      }
      media.playbackState = "none";
      media.metadata = null;
    };
  }, [begin, pause, reset]);

  const immersive = ["loading", "playing", "paused", "complete"].includes(state.status);
  useEffect(() => {
    if (!immersive) return;
    return enterStillnessImmersion(reset, controlRef.current);
  }, [immersive, reset]);

  const remaining = stillnessRemaining(state.elapsed);
  const playing = state.status === "playing";
  const label = state.status === "loading" ? "Starting" : playing ? "Pause" :
    state.status === "paused" ? "Continue" : state.status === "complete" ? "Begin again" :
      state.status === "error" ? "Try again" : "Begin";
  const circumference = 2 * Math.PI * 116;
  const Icon = playing ? Pause : state.status === "complete" ? Check : Play;

  return (
    <main className={`container flex min-h-[calc(100dvh-12rem)] flex-col items-center justify-center py-10 text-center sm:py-14 md:min-h-[calc(100dvh-8rem)] ${immersive ? "clearpth-stillness-immersive" : ""}`}>
      {immersive && <Button type="button" variant="ghost" size="icon" className="clearpth-stillness-exit h-11 w-11 rounded-full text-muted-foreground" aria-label="End stillness session" title="End session" onClick={reset}><X className="h-5 w-5" aria-hidden /></Button>}
      <section className="w-full max-w-md" aria-labelledby="stillness-title">
        <h1 id="stillness-title" className="font-serif text-4xl font-semibold leading-tight text-foreground sm:text-5xl">Stillness</h1>
        <p className="mt-3 text-base leading-7 text-muted-foreground">Nothing to solve.</p>
        <button
          ref={controlRef}
          type="button"
          className="clearpth-stillness-button mx-auto mt-10 sm:mt-12"
          onClick={() => playing ? pause() : void begin()}
          disabled={state.status === "loading"}
          aria-label={playing ? "Pause stillness" : state.status === "paused" ? "Continue stillness" : "Begin five minutes of stillness"}
          aria-describedby={timerId}
        >
          <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 240 240" fill="none" aria-hidden>
            <circle cx="120" cy="120" r="116" stroke="currentColor" strokeWidth="1" className="text-primary/15" />
            <circle cx="120" cy="120" r="116" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-primary/70" strokeDasharray={circumference} strokeDashoffset={circumference * (state.elapsed / STILLNESS_DURATION_SECONDS)} />
          </svg>
          <span className="relative flex flex-col items-center gap-3">
            <Icon className="h-5 w-5 text-primary" aria-hidden />
            <span id={timerId} role="timer" aria-live="off" className="text-5xl font-normal leading-none tabular-nums text-foreground">{formatStillnessTime(remaining)}</span>
            <span className="text-sm font-medium text-primary">{label}</span>
          </span>
        </button>
        <div className="mx-auto mt-7 flex w-fit items-center justify-center gap-5">
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 rounded-full text-muted-foreground" title={muted ? "Unmute sound" : "Mute sound"} aria-label={muted ? "Unmute sound" : "Mute sound"} aria-pressed={muted} onClick={() => {
            const next = !muted;
            if (audioRef.current) audioRef.current.muted = next;
            setMuted(next);
          }}>{muted ? <VolumeX className="h-5 w-5" aria-hidden /> : <Volume2 className="h-5 w-5" aria-hidden />}</Button>
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 rounded-full text-muted-foreground" title="Reset session" aria-label="Reset session" disabled={state.status === "idle"} onClick={reset}><RotateCcw className="h-5 w-5" aria-hidden /></Button>
        </div>
        <p className="mt-4 min-h-6 text-sm text-muted-foreground" role="status" aria-live="polite">
          {state.status === "complete" ? "Complete." : state.status === "paused" ? "Paused." : ""}
        </p>
        {state.status === "error" && <p className="mt-2 text-sm leading-6 text-muted-foreground" role="alert">The sound couldn&apos;t play. Please try again.</p>}
        <audio ref={audioRef} src={STILLNESS_AUDIO_SRC} preload="none" playsInline
          onPlay={() => {
            if (!active.current || stopped.current) return;
            dispatch({ type: "play" });
            if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
          }}
          onPause={() => {
            if (!active.current) return;
            dispatch({ type: "pause" });
            if ("mediaSession" in navigator) navigator.mediaSession.playbackState = stopped.current ? "none" : "paused";
          }}
          onTimeUpdate={(event) => { dispatch({ type: "time", seconds: event.currentTarget.currentTime }); if (hasFinishedStillness(event.currentTarget)) finish(); }}
          onEnded={(event) => { if (hasFinishedStillness(event.currentTarget)) finish(); else fail(); }}
          onError={fail}
        />
      </section>
    </main>
  );
}
