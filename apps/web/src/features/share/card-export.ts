/** Browser side of sharing a card: rasterize it, then download, copy, or hand it to the system. */

import { tr } from "../../i18n";
import type { CardSvg } from "./card-svg";

export const svgDataUrl = (svg: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** PNG at twice the card's size, so it stays sharp on high-density screens. */
export async function cardPng(card: CardSvg, scale = 2): Promise<Blob> {
  const image = new Image();
  image.src = svgDataUrl(card.svg);
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = card.width * scale;
  canvas.height = card.height * scale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error(tr("app.share.noDraw"));
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(tr("app.share.noImage")))),
      "image/png",
    ),
  );
}

export const canCopyImage = (): boolean =>
  typeof ClipboardItem === "function" && typeof navigator.clipboard?.write === "function";

/** The pending PNG goes in unresolved, so Safari still sees the click that asked for the copy. */
export const copyImage = (card: CardSvg): Promise<void> =>
  navigator.clipboard.write([new ClipboardItem({ "image/png": cardPng(card) })]);

export const canShareImage = (): boolean =>
  navigator.canShare?.({ files: [new File([], "card.png", { type: "image/png" })] }) ?? false;

/** `false` when the visitor closes the share sheet without sharing. */
export async function shareImage(card: CardSvg, filename: string): Promise<boolean> {
  const file = new File([await cardPng(card)], filename, { type: "image/png" });
  try {
    await navigator.share({ files: [file], title: filename.replace(/\.png$/, "") });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return false;
    throw error;
  }
}
