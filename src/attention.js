const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

export function bodyZone(id = "") {
  if (/eye|face|head|ear|hair|nose|muzzle|brow/.test(id)) return "head";
  if (/hand|palm|finger|arm|sleeve|claw/.test(id)) return "hands";
  if (/foot|feet|shoe|leg|boot/.test(id)) return "feet";
  if (/tail|wing|cape/.test(id)) return "tail";
  return "body";
}

export function gazeBone(skin) {
  return skin.bodyRoles?.head ?? skin.bones.find(({ id }) => id === "head" || id === "face")?.id;
}

export function blinkParts(skin) {
  return (
    skin.bodyRoles?.eyes ??
    skin.parts
      .filter((part) => part.shape === "ellipse" && /^(left|right)-eye$/.test(part.id))
      .map((part) => part.id)
  );
}

export function partZone(skin, part) {
  const roles = skin.bodyRoles;
  if (roles?.eyes?.includes(part.id)) return "head";
  if (roles) {
    let joint = skin.bones.find((bone) => bone.id === part.bone);
    while (joint) {
      if (joint.id === roles.head) return "head";
      for (const name of ["hands", "feet", "tail"])
        if (roles[name]?.includes(joint.id)) return name;
      if (joint.id === roles.torso) break;
      joint = skin.bones.find((bone) => bone.id === joint.parent);
    }
  }
  let zone = bodyZone(part.id),
    bone = skin.bones.find((b) => b.id === part.bone);
  while (zone === "body" && bone) {
    zone = bodyZone(bone.id);
    bone = skin.bones.find((b) => b.id === bone.parent);
  }
  return zone;
}

// Coordinates are local to the head, so resized and rotated pets still look at the pointer.
export function attentionPose(
  skin,
  { x = 0, y = 0, near = 0, bone = "", zone = "", mood = skin.nature?.mood || "curious" } = {},
) {
  const pose = { bones: {}, parts: {} };
  if (![x, y, near].every(Number.isFinite)) return pose;
  const weight = clamp(near, 0, 1),
    dx = clamp(x / 80, -1, 1),
    dy = clamp(y / 80, -1, 1);
  const guarded = ["angry", "rude", "proud"].includes(mood);
  const shy = ["anxious", "sleepy"].includes(mood);
  const turn = (id, angle, lift = 0) => {
    const b = skin.bones.find((item) => item.id === id);
    if (b)
      pose.bones[id] = {
        rotate: clamp(angle * weight, b.min, b.max),
        y: clamp(lift * weight, -(b.travel || 0), b.travel || 0),
      };
  };
  const head = gazeBone(skin);
  if (head) turn(head, dx * (guarded ? 4 : 10), zone === "head" ? (shy ? 3 : -2) : 0);
  if (zone === "head" && bone.includes("ear")) turn(bone, bone.includes("left") ? -12 : 12);
  if (zone === "body")
    turn(skin.bodyRoles?.root ?? skin.bones[0].id, dx * (guarded || shy ? -5 : 5));
  if (bone && zone === "hands") turn(bone, (bone.includes("left") ? 1 : -1) * (guarded ? -18 : 28));
  if (bone && zone === "feet") turn(bone, (bone.includes("left") ? -1 : 1) * 16, -3);
  if (bone && zone === "tail") turn(bone, dx * 18);
  const eyes = skin.bodyRoles?.eyes;
  for (const p of skin.parts) {
    if (
      p.shape !== "ellipse" ||
      !(eyes ? eyes.includes(p.id) : /eye|pupil|shine/.test(p.id)) ||
      (p.attrs.opacity === 0 && !skin.bodyRoles?.eyes?.includes(p.id))
    )
      continue;
    pose.parts[p.id] = {
      cx: (p.attrs.cx || 0) + dx * weight * 3,
      cy: (p.attrs.cy || 0) + dy * weight * 2,
    };
    if (p.attrs.opacity === 0 && skin.bodyRoles?.eyes?.includes(p.id))
      pose.parts[p.id].opacity = weight;
    if (zone === "head" && guarded && (eyes || /eye/.test(p.id)))
      pose.parts[p.id].ry = Math.max(1, (p.attrs.ry || 3) * 0.65);
  }
  return pose;
}
