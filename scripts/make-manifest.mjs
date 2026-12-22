// Writes editor-web/manifest.json in the format the desktop's addon-web server verifies:
// { files: { "<path>": { bytes, sha256 } } }. Run after copying the built studio into editor-web/.
import { createHash } from "node:crypto";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

export async function buildManifest(root) {
  const files = {};
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) { await walk(full); continue; }
      const relative = path.relative(root, full).split(path.sep).join("/");
      if (relative === "manifest.json" || /\.(map|br)$/u.test(relative)) continue;
      const bytes = await readFile(full);
      files[relative] = { bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
    }
  }
  await walk(root);
  return { files };
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const root = path.resolve(process.argv[2] ?? "editor-web");
  if (!(await stat(root)).isDirectory()) throw new Error("not a directory");
  const manifest = await buildManifest(root);
  await writeFile(path.join(root, "manifest.json"), JSON.stringify(manifest));
  console.log(`manifest: ${Object.keys(manifest.files).length} files`);
}
