/** Preferences survive a visit. Drag coordinates belong to this tab only. */
export function rememberPet(pet, key) {
  if (!key) return () => {};
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && typeof saved === "object") {
      if (typeof saved.paused === "boolean") pet.setPaused(saved.paused);
      if (typeof saved.auto === "boolean") pet.setAuto(saved.auto);
      if (typeof saved.hidden === "boolean") pet.setHidden(saved.hidden);
      if (["left", "right"].includes(saved.side)) pet.dock(saved.side);
      if (typeof saved.appearance === "string") pet.setAppearance(saved.appearance, false);
    }
  } catch {
    // A previous skin may have different outfits or storage may be blocked.
  }
  const positionKey = key + ":position";
  try {
    const p = JSON.parse(sessionStorage.getItem(positionKey));
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.y >= 0)
      pet.place({ x: p.x, y: p.y });
  } catch {
    // Use the dock when no valid position is available.
  }
  let last, point;
  return pet.subscribe(() => {
    const { paused, hidden, side, appearance, auto, position, dragging } = pet.getSnapshot();
    const saved = JSON.stringify({ paused, hidden, side, appearance, auto });
    if (last !== saved) {
      last = saved;
      try {
        localStorage.setItem(key, saved);
      } catch {
        /* In-memory only. */
      }
    }
    if (!dragging && point !== position) {
      point = position;
      try {
        if (position) sessionStorage.setItem(positionKey, JSON.stringify(position));
        else sessionStorage.removeItem(positionKey);
      } catch {
        /* In-memory only. */
      }
    }
  });
}
