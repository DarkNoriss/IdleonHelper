import { isAbsolute, join } from "node:path";

/**
 * Resolves a Target image to an absolute path: relative images live under
 * the assets folder and get ".png" when they have no extension.
 */
export const resolveImagePath = (image: string, assetsDir: string): string => {
  if (isAbsolute(image)) {
    return image;
  }
  const normalized = image.replace(/^[/\\]+|[/\\]+$/g, "");
  const withExtension = normalized.includes(".")
    ? normalized
    : `${normalized}.png`;
  return join(assetsDir, withExtension);
};
