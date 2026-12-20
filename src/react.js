"use client";

import { createElement, useEffect, useRef } from "react";
import { bindPet } from "./behavior.js";
import { useInlinePet } from "./inline.js";
import { bindPetMenu } from "./menu.js";
import { createPet } from "./mount.js";
import { rememberPet } from "./preferences.js";

export function usePet({ storageKey, ...options }) {
  const { pet, state } = useInlinePet(options);
  const { suspended = false } = options;
  const shellRef = useRef(null);
  useEffect(() => rememberPet(pet, storageKey), [pet, storageKey]);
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
export function Pet({ skin, behavior, side, onReady, onOpen, className, ...options }) {
  const host = useRef(null);
  const controller = useRef(null);
  const applied = useRef(null);
  const props = useRef(null);
  props.current = { ...options, skin, behavior, side, onReady, onOpen };
  useEffect(() => {
    const options = props.current;
    const pet = createPet(host.current, {
      ...options,
      onOpen: () => props.current.onOpen?.(),
      menuItems: () => props.current.menuItems?.() ?? [],
      onMenuChange: (open) => props.current.onMenuChange?.(open),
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
    controller.current.setSkin(skin, behavior ?? {});
    applied.current = { skin, behavior };
  }, [skin, behavior]);
  useEffect(() => {
    if (side && controller.current?.getState().side !== side) controller.current?.dock(side);
  }, [side]);
  return createElement("div", { ref: host, className });
}
