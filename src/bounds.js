// Bounds describe the top-left corner of the pet, including room for the whole body.
export function bounds(box, view, margin = 0) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = view.insets ?? {};
  for (const n of [top, right, bottom, left, margin])
    if (!Number.isFinite(n) || n < 0) throw new TypeError("Use non-negative screen insets.");
  const maxX = Math.max(0, view.width - box.width - margin - right);
  const maxY = Math.max(0, view.height - box.height - margin - bottom);
  return {
    left: Math.min(maxX, margin + left),
    top: Math.min(maxY, margin + top),
    right: maxX,
    bottom: maxY,
  };
}

export function fit(point, limits) {
  return {
    x: Math.min(limits.right, Math.max(limits.left, point.x)),
    y: Math.min(limits.bottom, Math.max(limits.top, point.y)),
  };
}
