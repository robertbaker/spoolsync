import type { CommonSpool } from "@spoolsync/core/core/model";
import { spoolName } from "@spoolsync/core/core/spool-name";
import type { ScanResult } from "@spoolsync/core/workflow";

import { tr } from "../../i18n";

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

export const noDetectorMessage = (): string => tr("app.scan.noDetector");

/** Checks support, builds a detector for the formats this browser reads, and asks for a camera. */
export async function startCamera(environment: CameraEnvironment): Promise<CameraStart> {
  const { Detector, getUserMedia } = environment;
  if (!Detector) return { ok: false, message: noDetectorMessage() };
  if (!getUserMedia || !environment.secure)
    return {
      ok: false,
      message: tr("app.scan.insecure"),
    };
  try {
    const supported = Detector.getSupportedFormats
      ? await Detector.getSupportedFormats()
      : [...SCAN_FORMATS];
    const formats = SCAN_FORMATS.filter((format) => supported.includes(format));
    if (!formats.length)
      return {
        ok: false,
        message: tr("app.scan.noFormats"),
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
  if (reason === "NotAllowedError" || reason === "SecurityError") return tr("app.scan.denied");
  if (reason === "NotFoundError") return tr("app.scan.noCamera");
  return tr("app.scan.startFailed");
}

/** A short name for a spool in scan results and pickers. */
export function spoolLabel(spool: CommonSpool): string {
  return spoolName(spool) || tr("app.scan.spool", { id: spool.sourceId });
}

/** Plain words for a scan that did not name exactly one spool. */
export function scanMessage(result: Exclude<ScanResult, { kind: "spool" }>): string {
  if (result.kind === "ambiguous")
    return tr("app.scan.ambiguous", { count: result.spools.length, code: result.code });
  if (result.kind === "not-loaded") return tr("app.scan.notLoaded", { code: result.code });
  return tr("app.scan.unknown");
}
