import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const windows = process.platform === "win32";
const secret = process.env.PET_STUDIO_SECRET;
const settingsFile =
  process.env.PET_STUDIO_SETTINGS_FILE ||
  join(
    (windows ? process.env.LOCALAPPDATA : process.env.XDG_CONFIG_HOME) ||
      join(homedir(), ".config"),
    "pet-studio",
    "provider.enc",
  );

export const canRememberProvider = windows || Boolean(secret);

function windowsProtect(bytes, operation) {
  return new Promise((resolve, reject) => {
    const powershell = join(
      process.env.SystemRoot || "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    const child = spawn(
      powershell,
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `$ErrorActionPreference = 'Stop'
          Add-Type -AssemblyName System.Security
          $bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
          $result = [Security.Cryptography.ProtectedData]::${operation}($bytes, $null, 'CurrentUser')
          [Console]::Out.Write([Convert]::ToBase64String($result))`,
      ],
      { windowsHide: true, signal: AbortSignal.timeout(10000), stdio: ["pipe", "pipe", "ignore"] },
    );
    let result = "";
    child.stdout.setEncoding("ascii").on("data", (chunk) => {
      result += chunk;
    });
    child.once("error", reject);
    child.stdin.once("error", reject);
    child.once("close", (code) => {
      if (code === 0 && result) resolve(Buffer.from(result, "base64"));
      else reject(new Error("Windows could not open the protected settings."));
    });
    child.stdin.end(bytes.toString("base64"));
  });
}

function encryptionKey() {
  if (!/^[a-f0-9]{64}$/i.test(secret))
    throw new Error("PET_STUDIO_SECRET must contain 64 hex characters.");
  return Buffer.from(secret, "hex");
}

async function encrypt(bytes) {
  if (!secret) return Buffer.concat([Buffer.from([1]), await windowsProtect(bytes, "Protect")]);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), nonce);
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([Buffer.from([2]), nonce, cipher.getAuthTag(), data]);
}

async function decrypt(bytes) {
  const format = bytes[0];
  if (format === 1 && windows) return windowsProtect(bytes.subarray(1), "Unprotect");
  if (format !== 2 || bytes.length <= 29) throw new Error("Invalid protected settings.");
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), bytes.subarray(1, 13), {
    authTagLength: 16,
  });
  cipher.setAuthTag(bytes.subarray(13, 29));
  return Buffer.concat([cipher.update(bytes.subarray(29)), cipher.final()]);
}

export async function readProvider() {
  if (!canRememberProvider) return;
  const bytes = await readFile(settingsFile).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (bytes) return JSON.parse((await decrypt(bytes)).toString("utf8"));
}

export async function saveProvider(value) {
  const bytes = await encrypt(Buffer.from(JSON.stringify(value)));
  await mkdir(dirname(settingsFile), { recursive: true, mode: 0o700 });
  const temporaryFile = `${settingsFile}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryFile, bytes, { mode: 0o600, flag: "wx" });
    await rename(temporaryFile, settingsFile);
  } finally {
    await rm(temporaryFile, { force: true });
  }
}

export async function removeProvider() {
  if (canRememberProvider) await rm(settingsFile, { force: true });
}
