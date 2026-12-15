import { SOURCE_IDS } from "@spoolsync/core/core/model";
import { listServices } from "@spoolsync/core/core/services";

export function cliCapabilities() {
  return listServices(SOURCE_IDS).map(({ id, info }) => ({
    id,
    name: info.name,
    fullName: info.fullName,
    fileInput: {
      flag: info.cliFlag,
      aliases: info.cliAliases ?? [],
      formats: info.readFormats,
    },
    apiInput:
      info.cliApiFlag && info.apiClients.includes("cli")
        ? { flag: info.cliApiFlag, label: info.apiLabel ?? "API" }
        : null,
    fileOutputFormats: info.writeFormats,
    capabilities: info.capabilities,
    writable: info.capabilities.includes("file-import") || info.capabilities.includes("api-import"),
  }));
}
