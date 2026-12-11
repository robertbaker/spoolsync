import type { CommonSpool } from "@spoolsync/core/core/model";

import type { ScanResult } from "~/lib/labels/scan";

export interface DetectedCode {
  rawValue?: string;
}

export interface CodeDetector {
  detect(source: HTMLVideoElement): Promise<DetectedCode[]>;
}

export interface CodeDetectorConstructor {
  new (options: { formats: string[] }): CodeDetector;
  getSupportedFormats?(): Promise<string[]>;
}

/** SpoolSync QR labels and the common product barcodes. */
export const SCAN_FORMATS = ["qr_code", "ean_13", "ean_8", "upc_a", "upc_e"] as const;

/** What the camera needs from the browser; injected so the start-up rules can be tested. */
export interface CameraEnvironment {
  Detector: CodeDetectorConstructor | undefined;
  secure: boolean;
  getUserMedia: ((constraints: MediaStreamConstraints) => Promise<MediaStream>) | undefined;
}

export function browserCameraEnvironment(): CameraEnvironment {
  const Detector = (globalThis as { BarcodeDetector?: CodeDetectorConstructor }).BarcodeDetector;
  const media = globalThis.navigator?.mediaDevices;
  return {
    Detector,
    secure: globalThis.isSecureContext === true,
    getUserMedia: media?.getUserMedia
      ? (constraints) => media.getUserMedia(constraints)
      : undefined,
  };
}

export type CameraStart =
  | { ok: true; detector: CodeDetector; stream: MediaStream }
  | { ok: false; message: string };

export const NO_DETECTOR_MESSAGE =
  "Camera scanning is not available in this browser. Type or paste the label code below instead.";

/** Checks support, builds a detector for the formats this browser reads, and asks for a camera. */
export async function startCamera(environment: CameraEnvironment): Promise<CameraStart> {
  const { Detector, getUserMedia } = environment;
  if (!Detector) return { ok: false, message: NO_DETECTOR_MESSAGE };
  if (!getUserMedia || !environment.secure)
    return {
      ok: false,
      message: "Camera access needs a secure page and a browser that supports camera input.",
    };
  try {
    const supported = Detector.getSupportedFormats
      ? await Detector.getSupportedFormats()
      : [...SCAN_FORMATS];
    const formats = SCAN_FORMATS.filter((format) => supported.includes(format));
    if (!formats.length)
      return {
        ok: false,
        message:
          "This browser cannot read QR labels or common product barcodes. Type the label code below instead.",
      };
    const detector = new Detector({ formats });
    const stream = await getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" } },
    });
    return { ok: true, detector, stream };
  } catch (error) {
    return { ok: false, message: cameraErrorText(error) };
  }
}

export function cameraErrorText(error: unknown): string {
  const reason = error instanceof DOMException ? error.name : "";
  if (reason === "NotAllowedError" || reason === "SecurityError")
    return "Camera permission was denied. Allow camera access in your browser settings, then try again.";
  if (reason === "NotFoundError") return "No camera was found on this device.";
  return "Could not start the camera. Close other apps using it and try again.";
}

/** A short name for a spool in scan results and pickers. */
export function spoolLabel(spool: CommonSpool): string {
  return (
    [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") ||
    `Spool ${spool.sourceId}`
  );
}

/** Plain words for a scan that did not name exactly one spool. */
export function scanMessage(result: Exclude<ScanResult, { kind: "spool" }>): string {
  if (result.kind === "ambiguous")
    return `${result.spools.length} loaded spools share the barcode ${result.code}. Choose one:`;
  if (result.kind === "not-loaded")
    return `No loaded spool has the code ${result.code}. Load that service first.`;
  return "That is not a SpoolSync label code or a product barcode.";
}
