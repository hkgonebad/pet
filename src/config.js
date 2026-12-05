const phases = ["idle", "greeting", "thinking", "talking"];

export function readConfig(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Pet settings must be an object.");
  // The public config is allow-listed so a server config cannot leak through.
  for (const key of Object.keys(value)) {
    if (!["name", "side", "avatar"].includes(key))
      throw new TypeError("Unknown public pet setting.");
  }
  if (typeof value.name !== "string" || !value.name.trim() || value.name.length > 80)
    throw new TypeError("Pet name must have 1 to 80 characters.");
  const side = value.side ?? "right";
  if (!["left", "right"].includes(side)) throw new TypeError("Pet side must be left or right.");
  const avatar = value.avatar;
  if (!avatar || typeof avatar !== "object") throw new TypeError("An avatar is required.");
  if (
    typeof avatar.src !== "string" ||
    avatar.src.length > 2048 ||
    !/^(\/(?!\/)|https?:\/\/)/.test(avatar.src)
  )
    throw new TypeError("Avatar must use a root path or HTTP URL.");
  for (const key of ["columns", "frameWidth", "frameHeight"]) {
    if (!Number.isInteger(avatar[key]) || avatar[key] < 1 || avatar[key] > 4096)
      throw new TypeError("Invalid avatar size.");
  }
  if (avatar.columns > 64) throw new TypeError("At most 64 frames are supported.");
  const frames = {};
  for (const phase of phases) {
    const frame = avatar.frames?.[phase];
    if (!Number.isInteger(frame) || frame < 0 || frame >= avatar.columns)
      throw new TypeError("Every pose needs a valid frame.");
    frames[phase] = frame;
  }
  return {
    name: value.name.trim(),
    side,
    avatar: {
      src: avatar.src,
      columns: avatar.columns,
      frameWidth: avatar.frameWidth,
      frameHeight: avatar.frameHeight,
      frames,
    },
  };
}
