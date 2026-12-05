"use client";

import { createElement, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { bindPet, createPetState } from "./behavior.js";
import { bindPetMenu } from "./menu.js";
import { createPet } from "./mount.js";

export function usePet({ appearances, storageKey, behavior, phase = "idle", suspended = false }) {
  const [pet] = useState(() => createPetState(appearances, behavior));
  const shellRef = useRef(null);
  const appliedBehavior = useRef(behavior);
  const state = useSyncExternalStore(pet.subscribe, pet.getSnapshot, pet.getServerSnapshot);
  useEffect(() => {
    pet.setAppearances(appearances);
  }, [pet, appearances]);
  useEffect(() => {
    if (appliedBehavior.current === behavior) return;
    pet.setBehavior(behavior ?? {});
    appliedBehavior.current = behavior;
  }, [pet, behavior]);
  useEffect(() => {
    pet.start();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (saved && typeof saved === "object") {
        pet.setPaused(saved.paused === true);
        pet.setAuto(saved.auto !== false);
        pet.setHidden(saved.hidden === true);
        if (saved.side === "left" || saved.side === "right") pet.dock(saved.side);
        if (typeof saved.appearance === "string") pet.setAppearance(saved.appearance);
      }
    } catch {
      /* Broken or blocked storage does not block chat. */
    }
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motion = () => pet.setReducedMotion(media.matches);
    motion();
    media.addEventListener("change", motion);
    let last = "";
    const unsubscribe = pet.subscribe(() => {
      const { paused, hidden, side, appearance, auto } = pet.getSnapshot();
      const saved = JSON.stringify({ paused, hidden, side, appearance, auto });
      if (last === saved) return;
      last = saved;
      try {
        localStorage.setItem(storageKey, saved);
      } catch {
        /* Keep in-memory preferences. */
      }
    });
    return () => {
      unsubscribe();
      media.removeEventListener("change", motion);
      pet.stop();
    };
  }, [pet, storageKey]);
  useEffect(() => {
    pet.setPhase(phase);
  }, [pet, phase]);
  useEffect(() => {
    const visibility = () => pet.suspend(suspended || document.hidden);
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [pet, suspended]);
  useEffect(() => {
    const shell = shellRef.current;
    const handle = shell?.querySelector("[data-pet-handle]");
    const art = shell?.querySelector("[data-pet-art]");
    if (!shell || !handle || !art || suspended || state.hidden) return;
    const unbind = bindPet(shell, handle, art, pet);
    const unbindMenu = bindPetMenu(handle, pet, {
      trigger: shell.querySelector("[data-pet-menu]") || undefined,
      actions: pet.getActions,
    });
    return () => {
      unbind();
      unbindMenu();
    };
  }, [pet, suspended, state.hidden]);
  return { pet, state, shellRef };
}

/** Render the same browser pet in a React app. */
export function Pet({ skin, behavior, side, onReady, onOpen, className }) {
  const host = useRef(null);
  const controller = useRef(null);
  const applied = useRef(null);
  const props = useRef({ skin, behavior, side, onReady, onOpen });
  props.current = { skin, behavior, side, onReady, onOpen };
  useEffect(() => {
    const options = props.current;
    const pet = createPet(host.current, {
      ...options,
      onOpen: () => props.current.onOpen?.(),
    });
    controller.current = pet;
    applied.current = options;
    options.onReady?.(pet);
    return () => {
      controller.current = null;
      pet.destroy();
    };
  }, []);
  useEffect(() => {
    if (
      !controller.current ||
      (applied.current?.skin === skin && applied.current?.behavior === behavior)
    )
      return;
    controller.current.setSkin(skin, behavior);
    applied.current = { skin, behavior };
  }, [skin, behavior]);
  useEffect(() => {
    if (side) controller.current?.dock(side);
  }, [side]);
  return createElement("div", { ref: host, className });
}
