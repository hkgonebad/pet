import type { PetPlace, PetRect } from "../core/types.js";

export function readPlaces(places: PetPlace[]): PetPlace[] {
  if (!Array.isArray(places)) return [];
  return places
    .slice(0, 16)
    .filter(
      (place) =>
        place &&
        typeof place.id === "string" &&
        place.id.length <= 80 &&
        typeof place.message === "string" &&
        place.message.length <= 160 &&
        (place.reaction === "wave" || place.reaction === "inspect") &&
        place.rect &&
        Object.values(place.rect).length === 4 &&
        [place.rect.x, place.rect.y, place.rect.width, place.rect.height].every(Number.isFinite) &&
        place.rect.width > 0 &&
        place.rect.height > 0,
    )
    .map((place) => ({ ...place, rect: { ...place.rect } }));
}

export function placeNearDrop(rect: PetRect, places: PetPlace[]): PetPlace | undefined {
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  return places
    .map((place) => ({
      place,
      distance: Math.hypot(
        Math.max(place.rect.x - x, 0, x - place.rect.x - place.rect.width),
        Math.max(place.rect.y - y, 0, y - place.rect.y - place.rect.height),
      ),
    }))
    .filter(({ distance }) => distance <= 72)
    .sort(
      (a, b) =>
        a.place.rect.width * a.place.rect.height - b.place.rect.width * b.place.rect.height ||
        a.distance - b.distance,
    )[0]?.place;
}
