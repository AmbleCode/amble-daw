import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
// @ts-expect-error plain ESM script
import { buildManifest } from "./make-manifest.mjs";

it("lists files with size and sha256, skipping maps and the manifest", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "daw-manifest-"));
  await mkdir(path.join(root, "assets"));
  await writeFile(path.join(root, "index.html"), "<html></html>");
  await writeFile(path.join(root, "assets", "a.wasm"), "wasm");
  await writeFile(path.join(root, "a.js.map"), "map");
  const { files } = await buildManifest(root);
  expect(Object.keys(files).sort()).toEqual(["assets/a.wasm", "index.html"]);
  expect(files["index.html"]).toEqual({ bytes: 13, sha256: createHash("sha256").update("<html></html>").digest("hex") });
});
