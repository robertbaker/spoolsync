import { pairKey } from "@spoolsync/core/core/match";
import { SERVICE_IDS } from "@spoolsync/core/core/services";

const SOURCE_RECORD = new RegExp(`^(${SERVICE_IDS.join("|")}):.+$`, "s");
/** Where the second record starts: a comma followed by a source name and colon. */
const SECOND_RECORD = new RegExp(`,(?=(?:${SERVICE_IDS.join("|")}):)`, "g");

export function formatPairArg(pair: readonly [string, string]): string {
  const text = pair.join(",");
  return !/[\r\n]/.test(text) && [...text.matchAll(SECOND_RECORD)].length === 1
    ? text
    : JSON.stringify(pair);
}

/**
 * Parses `source:id,source:id` into the saved pair key. Record IDs may contain `,` and `|` (the key
 * escapes `|`); the pair splits at the one comma that is followed by another `source:`.
 */
export function pairArg(value: string): string {
  let records: unknown;
  if (value.startsWith("[")) {
    try {
      records = JSON.parse(value);
    } catch {
      // Report malformed JSON the same way as any other invalid argument.
    }
  } else {
    const [separator, ...others] = [...value.matchAll(SECOND_RECORD)].map((match) => match.index);
    if (separator !== undefined && others.length === 0)
      records = [value.slice(0, separator), value.slice(separator + 1)];
  }
  if (
    !Array.isArray(records) ||
    records.length !== 2 ||
    records.some((record) => typeof record !== "string" || !SOURCE_RECORD.test(record))
  ) {
    throw new Error(`Invalid pair "${value}". Use source:id,source:id.`);
  }
  if (records[0]!.split(":")[0] === records[1]!.split(":")[0])
    throw new Error("Match pairs must refer to different inventory sources.");
  return pairKey(records[0]!, records[1]!);
}
