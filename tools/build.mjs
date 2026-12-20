import { copyFile, mkdir, rm } from "node:fs/promises";
import { galleryFiles, localFiles, publicFiles } from "./site-files.mjs";

// Clear only files from previous builds that depend on local files.
for (const name of [...galleryFiles, ...localFiles])
  await rm(new URL("../dist/" + name, import.meta.url), { force: true });
for (const [target, source] of publicFiles) {
  const output = new URL(`../dist/${target}`, import.meta.url);
  await mkdir(new URL(".", output), { recursive: true });
  await copyFile(new URL(`../${source}`, import.meta.url), output);
}
console.log(`Built ${publicFiles.size} public files in dist/`);
