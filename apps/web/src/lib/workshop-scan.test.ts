import { expect, test } from "bun:test";

import { makeSpool } from "@spoolsync/core/core/testing";

import {
  NO_DETECTOR_MESSAGE,
  cameraErrorText,
  scanMessage,
  spoolLabel,
  startCamera,
  type CameraEnvironment,
  type CodeDetectorConstructor,
} from "./workshop-scan";

const stream = { getTracks: () => [] } as unknown as MediaStream;

function detector(supported: string[]): { Detector: CodeDetectorConstructor; formats: string[][] } {
  const formats: string[][] = [];
  class Detector {
    constructor(options: { formats: string[] }) {
      formats.push(options.formats);
    }
    static getSupportedFormats = async () => supported;
    async detect() {
      return [];
    }
  }
  return { Detector, formats };
}

const environment = (overrides: Partial<CameraEnvironment>): CameraEnvironment => ({
  Detector: detector(["qr_code"]).Detector,
  secure: true,
  getUserMedia: async () => stream,
  ...overrides,
});

test("the camera needs a detector, a secure page, and a supported format", async () => {
  expect(await startCamera(environment({ Detector: undefined }))).toEqual({
    ok: false,
    message: NO_DETECTOR_MESSAGE,
  });
  expect((await startCamera(environment({ secure: false }))).ok).toBe(false);
  expect((await startCamera(environment({ getUserMedia: undefined }))).ok).toBe(false);
  const none = await startCamera(environment({ Detector: detector(["aztec"]).Detector }));
  expect(none.ok).toBe(false);
});

test("the camera asks only for formats the browser reads", async () => {
  const { Detector, formats } = detector(["qr_code", "ean_13", "aztec"]);
  const started = await startCamera(environment({ Detector }));
  expect(started.ok).toBe(true);
  expect(formats).toEqual([["qr_code", "ean_13"]]);
});

test("camera failures read as plain advice", async () => {
  const denied = await startCamera(
    environment({
      getUserMedia: async () => {
        throw new DOMException("denied", "NotAllowedError");
      },
    }),
  );
  expect(denied).toEqual({
    ok: false,
    message: cameraErrorText(new DOMException("", "NotAllowedError")),
  });
  expect(cameraErrorText(new DOMException("", "NotFoundError"))).toBe(
    "No camera was found on this device.",
  );
  expect(cameraErrorText(new Error("x"))).toContain("Could not start the camera");
});

test("scan messages name the code", () => {
  const spool = makeSpool("spoolman", "3", {
    vendor: "Prusament",
    material: "PETG",
    name: "Orange",
  });
  expect(spoolLabel(spool)).toBe("Prusament PETG Orange");
  expect(spoolLabel(makeSpool("spoolman", "4", { vendor: null, material: null, name: null }))).toBe(
    "Spool 4",
  );
  expect(scanMessage({ kind: "not-loaded", code: "spoolman:9" })).toContain("spoolman:9");
  expect(scanMessage({ kind: "ambiguous", code: "123", spools: [spool, spool] })).toContain(
    "2 loaded",
  );
  expect(scanMessage({ kind: "text" })).toContain("not a SpoolSync label");
});
