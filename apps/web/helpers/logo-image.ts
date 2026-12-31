/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Large enough for the project page, small enough to be sent along everywhere */
const SIZES = [512, 256, 128];
export const MAX_LOGO_BYTES = 500 * 1024;

const loadImage = (file: Blob) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.addEventListener("load", () => {
      URL.revokeObjectURL(url);
      resolve(image);
    });
    image.addEventListener("error", () => {
      URL.revokeObjectURL(url);
      reject(new Error("Not a picture"));
    });
    image.src = url;
  });

/** Width and height that fit into a square, never larger than the picture is. */
export const fitInto = (width: number, height: number, size: number) => {
  // Some drawings do not say how large they are
  const from = { width: width || size, height: height || size };
  const scale = Math.min(1, size / Math.max(from.width, from.height));
  return {
    width: Math.max(1, Math.round(from.width * scale)),
    height: Math.max(1, Math.round(from.height * scale)),
  };
};

/** Draws the picture anew as a small PNG. What else was in the file, such as scripts in an SVG, is gone then. */
export const toLogo = async (file: Blob): Promise<Blob> => {
  const image = await loadImage(file);
  for (const size of SIZES) {
    const canvas = document.createElement("canvas");
    Object.assign(canvas, fitInto(image.naturalWidth, image.naturalHeight, size));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    // oxlint-disable-next-line no-await-in-loop -- a smaller one is only needed when this one is too large
    const logo = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/png");
    });
    if (logo && logo.size <= MAX_LOGO_BYTES) return logo;
  }
  throw new Error("The picture is too large");
};
