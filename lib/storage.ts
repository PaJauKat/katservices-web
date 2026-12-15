import { del, get, list, put } from "@vercel/blob";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Almacenamiento privado de la app.
 *
 * En produccion usa Vercel Blob (store privado, BLOB_READ_WRITE_TOKEN).
 * En desarrollo local, si no hay token, guarda en `.data/blobs/` para poder
 * probar todo el flujo sin depender de la nube.
 */

const LOCAL_ROOT = path.join(process.cwd(), ".data", "blobs");

function hasCloudBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function localPath(pathname: string): string {
  const normalized = pathname.replace(/\\/g, "/").replace(/^\/+/, "");
  const target = path.resolve(LOCAL_ROOT, normalized);
  const root = path.resolve(LOCAL_ROOT);
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new Error("Invalid storage path");
  }
  return target;
}

export async function readJson<T>(pathname: string): Promise<T | null> {
  try {
    if (hasCloudBlob()) {
      const result = await get(pathname, { access: "private", useCache: false });
      if (!result || result.statusCode !== 200) return null;
      const text = await new Response(result.stream).text();
      return JSON.parse(text) as T;
    }
    const text = await fs.readFile(localPath(pathname), "utf8");
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function writeJson(pathname: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value, null, 2);
  if (hasCloudBlob()) {
    await put(pathname, body, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 60,
    });
    return;
  }
  const target = localPath(pathname);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, body, "utf8");
}

export interface JsonListEntry<T> {
  pathname: string;
  value: T;
}

export async function listJson<T>(prefix: string): Promise<JsonListEntry<T>[]> {
  if (hasCloudBlob()) {
    const entries: JsonListEntry<T>[] = [];
    let cursor: string | undefined;
    do {
      const result = await list({ prefix, cursor, limit: 1000 });
      for (const blob of result.blobs) {
        if (!blob.pathname.endsWith(".json")) continue;
        const value = await readJson<T>(blob.pathname);
        if (value != null) entries.push({ pathname: blob.pathname, value });
      }
      cursor = result.hasMore ? result.cursor : undefined;
    } while (cursor);
    return entries;
  }

  const dir = localPath(prefix);
  const entries: JsonListEntry<T>[] = [];
  let names: string[] = [];
  try {
    names = await fs.readdir(dir, { recursive: true });
  } catch {
    return entries;
  }
  for (const name of names) {
    const file = String(name).replace(/\\/g, "/");
    if (!file.endsWith(".json")) continue;
    const pathname = `${prefix.replace(/\/+$/, "")}/${file}`;
    const value = await readJson<T>(pathname);
    if (value != null) entries.push({ pathname, value });
  }
  return entries;
}

export async function putFile(
  pathname: string,
  body: Uint8Array,
  contentType: string
): Promise<void> {
  if (hasCloudBlob()) {
    await put(pathname, Buffer.from(body), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
      cacheControlMaxAge: 60 * 60 * 24 * 30,
    });
    return;
  }
  const target = localPath(pathname);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, Buffer.from(body));
}

export interface StoredFile {
  body: ReadableStream<Uint8Array> | Uint8Array;
  contentType: string;
  size: number;
}

export async function getFile(pathname: string): Promise<StoredFile | null> {
  try {
    if (hasCloudBlob()) {
      const result = await get(pathname, { access: "private" });
      if (
        !result ||
        result.statusCode !== 200 ||
        !result.stream ||
        !result.blob.contentType ||
        result.blob.size == null
      ) {
        return null;
      }
      return {
        body: result.stream,
        contentType: result.blob.contentType,
        size: result.blob.size,
      };
    }
    const data = await fs.readFile(localPath(pathname));
    return {
      body: new Uint8Array(data),
      contentType: contentTypeFromPath(pathname),
      size: data.byteLength,
    };
  } catch {
    return null;
  }
}

export async function deleteFile(pathname: string): Promise<void> {
  try {
    if (hasCloudBlob()) {
      await del(pathname);
      return;
    }
    await fs.unlink(localPath(pathname));
  } catch {
    /* borrar es best-effort */
  }
}

function contentTypeFromPath(pathname: string): string {
  const ext = path.extname(pathname).toLowerCase();
  switch (ext) {
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".jpg":
    case ".jpeg":
    default:
      return "image/jpeg";
  }
}
