import { createAssistantProviders } from "@r5industries/assistant-core";

import { ASSISTANT_PROVIDERS } from "./assistant-model";

/** Wire formats come from `@r5industries/assistant-core`; this binds them to SpoolSync's table. */

export {
  ASSISTANT_MAX_OUTPUT_TOKENS,
  ASSISTANT_OLLAMA_NUM_CTX,
  AssistantHttpError,
  buildAssistantRequestBody,
  parseAssistantResponse,
  type AssistantRequestInput,
} from "@r5industries/assistant-core";

export const assistantProviders = createAssistantProviders(ASSISTANT_PROVIDERS, {
  // The app calls Anthropic straight from the browser with the user's own key.
  anthropicBrowserAccess: true,
});

export const {
  wireFormatFor: assistantWireFormatFor,
  endpointUrl: assistantEndpointUrl,
  requestHeaders: assistantRequestHeaders,
} = assistantProviders;
