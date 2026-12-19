import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

export function getStorageRoot(): string {
  return path.resolve(process.env.STORAGE_DIR || path.join(process.cwd(), "storage"));
}

export async function saveUploadedFile(
  folder: string,
  originalName: string,
  buffer: Buffer
): Promise<{ relPath: string; absPath: string; fileName: string }> {
  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "");
  const ext = path.extname(originalName).replace(/[^a-zA-Z0-9.]/g, "") || ".bin";
  const base = path
    .basename(originalName, path.extname(originalName))
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 60);
  const uid = crypto.randomBytes(6).toString("hex");
  const storedName = `${Date.now()}_${uid}_${base}${ext}`;
  const dir = path.join(getStorageRoot(), safeFolder);
  await fs.mkdir(dir, { recursive: true });
  const absPath = path.join(dir, storedName);
  await fs.writeFile(absPath, buffer);
  return {
    relPath: path.posix.join(safeFolder, storedName),
    absPath,
    fileName: originalName,
  };
}

export function resolveStoredPath(relPath: string): string {
  const root = getStorageRoot();
  const abs = path.resolve(root, relPath);
  if (!abs.startsWith(root)) {
    throw new Error("Invalid file path");
  }
  return abs;
}

export async function readStoredFile(relPath: string): Promise<Buffer> {
  return fs.readFile(resolveStoredPath(relPath));
}

export async function deleteStoredFile(relPath: string | null | undefined) {
  if (!relPath) return;
  try {
    await fs.unlink(resolveStoredPath(relPath));
  } catch {
    // ignore if already deleted
  }
}
