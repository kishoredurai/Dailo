/** Photos are cropped to a square and scaled down to this many pixels across in the browser before upload. */
export const AVATAR_SIZE = 256;

/** A 256px photo is well under this; anything bigger wasn't made by the profile form. */
export const MAX_AVATAR_BYTES = 512 * 1024;

export type AvatarType = "image/png" | "image/jpeg" | "image/webp";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

/** The image format from the file's first bytes, never from its name or the type the browser claims. */
export function imageType(bytes: Uint8Array): AvatarType | null {
  if (bytes.length >= PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Changes with every upload, so browsers can cache each photo for good. */
export function avatarPath(userId: string, updatedAt: Date): string {
  return `/api/avatars/${userId}?v=${updatedAt.getTime()}`;
}
