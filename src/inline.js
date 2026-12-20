"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPetState } from "./behavior.js";
import { readBehavior } from "./settings.js";

const defaults = ["default"];

export function useInlinePet({
  appearances = defaults,
  behavior,
  phase = "idle",
  suspended = false,
} = {}) {
  const [pet] = useState(() => createPetState(appearances, behavior));
  // A fresh object with the same rules must not reset the pet on every render.
  const rules = useMemo(() => JSON.stringify(readBehavior(behavior)), [behavior]);
  const appliedBehavior = useRef(rules);
  const state = useSyncExternalStore(pet.subscribe, pet.getSnapshot, pet.getServerSnapshot);
  useEffect(() => {
    pet.setAppearances(appearances);
  }, [pet, appearances]);
  useEffect(() => {
    if (appliedBehavior.current === rules) return;
    pet.setBehavior(behavior ?? {});
    appliedBehavior.current = rules;
  }, [pet, behavior, rules]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motion = () => pet.setReducedMotion(media.matches);
    motion();
    media.addEventListener("change", motion);
    pet.start();
    return () => {
      media.removeEventListener("change", motion);
      pet.stop();
    };
  }, [pet]);
  useEffect(() => {
    pet.setPhase(phase);
  }, [pet, phase]);
  useEffect(() => {
    const visibility = () => pet.suspend(suspended || document.hidden);
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [pet, suspended]);
  return { pet, state };
}
