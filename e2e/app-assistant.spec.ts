import { expect, test } from "@playwright/test";

import {
  AI_CONFIG_STORAGE_KEY,
  AI_KEY_STORAGE_KEY,
  AI_SETTINGS_CHANGED_EVENT,
  ASSISTANT_PREFS_STORAGE_KEY,
} from "../apps/web/src/features/assistant/ai-settings";
import { APP_URL } from "./app-url";

test("editing the default model invalidates an in-flight connection test", async ({ page }) => {
  await page.goto(`${APP_URL}#/settings`);
  const settings = page.getByRole("region", { name: "AI Assistant" });
  await settings.getByLabel("Provider").selectOption("openai");
  await settings.getByLabel("API key").fill("sk-test-e2e-key");
  const oldReply = Promise.withResolvers<void>();
  const endpoint = "https://api.openai.com/v1/chat/completions";
  await page.route(endpoint, async (route) => {
    const { model } = route.request().postDataJSON();
    if (model === "old-model") await oldReply.promise;
    await route.fulfill({ json: { model, choices: [{ message: { content: model } }] } });
  });

  const model = settings.getByLabel("Default model");
  await model.fill("old-model");
  const oldRequest = page.waitForRequest(endpoint);
  await settings.getByRole("button", { name: "Test connection" }).click();
  await oldRequest;
  try {
    await model.fill("new-model");
    await settings.getByRole("button", { name: "Test connection" }).click();
    await expect(settings.getByRole("status")).toHaveText("Connected: new-model");
  } finally {
    oldReply.resolve();
  }
  await expect(settings.getByRole("status")).toHaveText("Connected: new-model");
});

test("AI assistant keeps its provider through tool approval and handles the next turns", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/settings`);
  const aiSection = page.getByRole("region", { name: "AI Assistant" });
  await aiSection.getByLabel("Provider").selectOption("openai");
  await aiSection.getByLabel("API key").fill("sk-test-e2e-key");
  await page.reload();
  await expect(aiSection.getByLabel("Provider")).toHaveValue("openai");
  await expect(
    page.getByRole("region", { name: "Saved in this browser" }).getByText("AI assistant", {
      exact: true,
    }),
  ).toBeVisible();

  let callCount = 0;
  const originalTurnSettings: { authorization: string | undefined; model: string }[] = [];
  await page.route("https://api.openai.com/v1/chat/completions", async (route) => {
    callCount += 1;
    if (callCount <= 3) {
      originalTurnSettings.push({
        authorization: route.request().headers()["authorization"],
        model: route.request().postDataJSON().model,
      });
    }
    if (callCount === 1) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          choices: [
            {
              message: {
                content: "",
                tool_calls: [
                  {
                    id: "call-sample",
                    type: "function",
                    function: { name: "load_sample_data", arguments: "{}" },
                  },
                ],
              },
            },
          ],
        }),
      });
      return;
    }
    if (callCount === 2) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          choices: [
            {
              message: {
                content: "Sample filament inventories are loaded.",
                tool_calls: [
                  {
                    id: "call-visual",
                    type: "function",
                    function: {
                      name: "show_visual",
                      arguments: JSON.stringify({
                        kind: "bars",
                        title: "Sample materials",
                        unit: "g",
                        bars: [{ label: "PLA", value: 1200 }],
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      });
      return;
    }
    if (callCount === 3) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          choices: [
            {
              message: {
                content: "Here is your material breakdown.",
                tool_calls: [],
              },
            },
          ],
        }),
      });
      return;
    }
    if (callCount === 4) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          choices: [
            {
              message: {
                content: "",
                tool_calls: [
                  {
                    id: "call-clear",
                    type: "function",
                    function: { name: "clear_inventories", arguments: "{}" },
                  },
                ],
              },
            },
          ],
        }),
      });
      return;
    }
    if (callCount === 5) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          choices: [
            {
              message: {
                content: "Okay, kept your inventories.",
                tool_calls: [],
              },
            },
          ],
        }),
      });
      return;
    }
    if (callCount === 6) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          choices: [
            {
              message: {
                content: "",
                tool_calls: [
                  {
                    id: "call-nav",
                    type: "function",
                    function: { name: "navigate_app", arguments: '{"route":"insights"}' },
                  },
                ],
              },
            },
          ],
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        choices: [{ message: { content: "Opened Insights.", tool_calls: [] } }],
      }),
    });
  });

  const fab = page.getByRole("button", { name: "Open AI Assistant" });
  await page
    .getByRole("complementary", { name: "Application" })
    .getByRole("button", { name: "AI Assistant", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "AI Assistant" });
  await expect(dialog).toBeVisible();

  // Approve write tool (load_sample_data) + verify inline visual renders
  await dialog.getByRole("button", { name: /Load sample filament inventories/i }).click();
  await expect(dialog.getByText("Load SpoolSync sample inventories into this tab")).toBeVisible();
  const alternateRequests: string[] = [];
  await page.route("https://alternate.example/v1/chat/completions", async (route) => {
    alternateRequests.push(route.request().url());
    await route.abort();
  });
  const originalSettings = await page.evaluate(
    ({ config, key, prefs, changed }) => {
      const original = [config, key, prefs].map((name) => localStorage.getItem(name));
      localStorage.setItem(
        config,
        JSON.stringify({ provider: "custom", baseUrl: "https://alternate.example/v1" }),
      );
      localStorage.setItem(key, JSON.stringify({ custom: "test-alternate-key" }));
      localStorage.setItem(prefs, JSON.stringify({ model: "alternate-model" }));
      document.dispatchEvent(new CustomEvent(changed));
      return original;
    },
    {
      config: AI_CONFIG_STORAGE_KEY,
      key: AI_KEY_STORAGE_KEY,
      prefs: ASSISTANT_PREFS_STORAGE_KEY,
      changed: AI_SETTINGS_CHANGED_EVENT,
    },
  );
  await expect(dialog.getByText(/Custom OpenAI-compatible · alternate-model/)).toBeVisible();
  await dialog.getByRole("button", { name: "Approve" }).click();

  await expect(dialog.getByText("Here is your material breakdown.")).toBeVisible();
  expect(alternateRequests).toEqual([]);
  expect(originalTurnSettings).toEqual(Array(3).fill(originalTurnSettings[0]));
  await page.evaluate(
    ({ keys, values, changed }) => {
      keys.forEach((key, index) => {
        const value = values[index];
        if (value == null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      });
      document.dispatchEvent(new CustomEvent(changed));
    },
    {
      keys: [AI_CONFIG_STORAGE_KEY, AI_KEY_STORAGE_KEY, ASSISTANT_PREFS_STORAGE_KEY],
      values: originalSettings,
      changed: AI_SETTINGS_CHANGED_EVENT,
    },
  );
  await expect(dialog.getByRole("region", { name: "Sample materials" })).toBeVisible();
  await expect(page.locator('[data-tour="sources"]')).not.toHaveText(/No sources/i);

  // Decline write tool (clear_inventories)
  const input = dialog.getByLabel("Message AI assistant");
  await input.fill("Clear everything");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(
    dialog.getByText("Clear all loaded inventories and drafts from this tab"),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Decline" }).click();
  await expect(dialog.getByText("Okay, kept your inventories.")).toBeVisible();
  await expect(page.locator('[data-tour="sources"]')).not.toHaveText(/No sources/i);

  // Navigate via navigate_app
  await input.fill("Open insights");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog.getByText("Opened Insights.")).toBeVisible();
  await expect(page).toHaveURL(/#\/insights/);

  // Escape closes quick settings before closing the dialog
  await dialog.getByRole("button", { name: "Assistant quick settings" }).click();
  await expect(dialog.getByLabel("Model override")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog.getByLabel("Model override")).toBeHidden();
  await expect(dialog).toBeVisible();

  // Close via Escape
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Opening via FAB and closing restores focus to the FAB
  await fab.focus();
  await fab.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Message AI assistant")).toBeFocused();
  await dialog.getByRole("button", { name: "Close assistant" }).click();
  await expect(dialog).toBeHidden();
  await expect(fab).toBeFocused();
});
