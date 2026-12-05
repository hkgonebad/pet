import { copyFile, mkdir } from "node:fs/promises";
import { siteFiles } from "./site-files.mjs";

for (const [target, source] of siteFiles) {
  const output = new URL(`../dist/${target}`, import.meta.url);
  await mkdir(new URL(".", output), { recursive: true });
  await copyFile(new URL(`../${source}`, import.meta.url), output);
}
console.log(`Built ${siteFiles.size} public files in dist/`);
