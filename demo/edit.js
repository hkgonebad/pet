import { imageSkin, spriteSkin } from "../src/editor.js";
import { readSkin } from "../src/skin.js";

export { addJoint, blankSkin, countFields, removeJoint } from "../src/editor.js";
export function readSvg(text, name = "My SVG") {
  if (text.length > 1048576 || /<!DOCTYPE|<!ENTITY/i.test(text))
    throw new TypeError("Use an SVG under 1 MB without document entities.");
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (root.localName !== "svg" || doc.querySelector("parsererror"))
    throw new TypeError("This is not a valid SVG.");
  const box = (
    root.getAttribute("viewBox") ||
    `0 0 ${parseFloat(root.getAttribute("width"))} ${parseFloat(root.getAttribute("height"))}`
  )
    .split(/[ ,]+/)
    .map(Number);
  if (box.length !== 4 || box.some((n) => !Number.isFinite(n)) || box[2] <= 0 || box[3] <= 0)
    throw new TypeError("The SVG needs a viewBox or width and height.");
  const bones = [
      { id: "body", parent: null, x: -box[0], y: -box[1], min: -30, max: 30, travel: 20 },
    ],
    parts = [];
  const allowed = {
    rect: ["x", "y", "width", "height", "rx"],
    circle: ["cx", "cy", "r"],
    ellipse: ["cx", "cy", "rx", "ry"],
    path: ["d"],
  };
  const paint = ["fill", "stroke", "stroke-width", "opacity"];
  function walk(node, matrix, inherited) {
    if (["title", "desc", "metadata"].includes(node.localName)) return;
    if (!["svg", "g", ...Object.keys(allowed)].includes(node.localName))
      throw new TypeError(
        `SVG ${node.localName} is not supported. Export simple paths or upload a PNG.`,
      );
    for (const a of node.attributes)
      if (
        a.name.startsWith("on") ||
        a.name === "style" ||
        a.name.includes("href") ||
        /url\s*\(/i.test(a.value)
      )
        throw new TypeError(
          "SVG scripts, styles and linked assets are not supported. Use plain shapes.",
        );
    const next = new DOMMatrix(matrix);
    const transform = node.getAttribute("transform") || "";
    const commands = [...transform.matchAll(/(translate|scale|rotate|matrix)\s*\(([^)]+)\)/g)];
    if (transform.replace(/(translate|scale|rotate|matrix)\s*\([^)]+\)/g, "").trim())
      throw new TypeError("Unsupported SVG transform.");
    for (const [, op, args] of commands) {
      const v = args.trim().split(/[ ,]+/).map(Number);
      if (v.some((n) => !Number.isFinite(n))) throw new TypeError("Invalid SVG transform.");
      if (op === "translate" && v.length >= 1 && v.length <= 2) next.translateSelf(v[0], v[1] || 0);
      else if (op === "scale" && v.length >= 1 && v.length <= 2) next.scaleSelf(v[0], v[1] ?? v[0]);
      else if (op === "rotate" && (v.length === 1 || v.length === 3)) {
        next.translateSelf(v[1] || 0, v[2] || 0);
        next.rotateSelf(v[0]);
        next.translateSelf(-(v[1] || 0), -(v[2] || 0));
      } else if (op === "matrix" && v.length === 6) next.multiplySelf(new DOMMatrix(v));
      else throw new TypeError("Invalid SVG transform arguments.");
    }
    const style = { ...inherited };
    for (const key of paint) if (node.hasAttribute(key)) style[key] = node.getAttribute(key);
    if (Object.hasOwn(allowed, node.localName)) {
      const attrs = {};
      for (const key of allowed[node.localName])
        if (node.hasAttribute(key))
          attrs[key] = key === "d" ? node.getAttribute(key) : Number(node.getAttribute(key));
      for (const [key, value] of Object.entries(style))
        attrs[key] = ["opacity", "stroke-width"].includes(key) ? Number(value) : value;
      const sx = Math.hypot(next.a, next.b),
        sy = Math.hypot(next.c, next.d);
      if (
        Math.abs(next.a * next.c + next.b * next.d) > 0.001 ||
        next.a * next.d - next.b * next.c <= 0
      )
        throw new TypeError("Skewed or mirrored SVG groups need a PNG export.");
      const turn = (Math.atan2(next.b, next.a) * 180) / Math.PI;
      if (Math.abs(turn) > 0.01)
        throw new TypeError("Flatten rotated SVG paths before import, or use a PNG.");
      const id = `part-${parts.length + 1}`;
      bones.push({
        id,
        parent: "body",
        x: next.e,
        y: next.f,
        min: -170,
        max: 170,
        travel: 30,
        scaleX: sx,
        scaleY: sy,
      });
      parts.push({ id: `${id}-shape`, bone: id, shape: node.localName, attrs });
    }
    for (const child of node.children) walk(child, next, style);
  }
  walk(root, new DOMMatrix(), { fill: "#222222" });
  return imageSkin(name, box[2], box[3], parts, bones);
}
export async function importFile(file, grid) {
  if (!file || file.size > 8 * 1024 * 1024)
    throw new TypeError("Choose an image under 8 MB or a JSON skin under 1 MB.");
  if (grid && !["image/png", "image/webp"].includes(file.type))
    throw new TypeError("Choose a PNG or WebP sprite sheet.");
  if (file.name.toLowerCase().endsWith(".json")) {
    if (file.size > 1048576) throw new TypeError("Skin JSON must be under 1 MB.");
    return readSkin(JSON.parse(await file.text()));
  }
  if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg"))
    return readSvg(await file.text(), file.name.replace(/\.svg$/i, ""));
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new TypeError("Choose PNG, JPEG, WebP, SVG or skin JSON.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const name = file.name.replace(/\.[^.]+$/, "");
    if (grid) {
      const { columns, rows, pixelated } = grid;
      const width = image.naturalWidth / columns,
        height = image.naturalHeight / rows;
      if (!Number.isInteger(width) || !Number.isInteger(height))
        throw new TypeError("The grid must divide the image into equal whole cells.");
      if (columns * rows > 119)
        throw new TypeError(
          "Use up to 119 cells for one loop. Split larger sheets into moves with spriteSkin.",
        );
      let href = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      if (href.length > 900000) {
        // Re-encode a large photo grid without moving or resizing its cells.
        if (!pixelated && image.naturalWidth * image.naturalHeight <= 16777216) {
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          canvas.getContext("2d").drawImage(image, 0, 0);
          href = canvas.toDataURL("image/webp", 0.78);
        }
        if (href.length > 900000)
          throw new TypeError("Use a smaller sheet for an embedded skin. Try WebP under 659 KB.");
      }
      return spriteSkin({ name, href, width, height, columns, rows, pixelated });
    }
    // Keep transparency and leave room for poses under the skin size limit.
    let href;
    for (const size of [512, 400, 320]) {
      const ratio = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      href = canvas.toDataURL("image/png");
      if (href.length <= 900000) break;
    }
    return imageSkin(name, canvas.width, canvas.height, [
      {
        id: "picture",
        bone: "body",
        shape: "image",
        attrs: {
          href,
          x: 0,
          y: 0,
          width: canvas.width,
          height: canvas.height,
        },
      },
    ]);
  } finally {
    URL.revokeObjectURL(url);
  }
}
