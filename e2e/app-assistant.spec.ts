import { expect, test } from "@playwright/test";

import { APP_URL } from "./app-url";

test("AI assistant configures provider, confirms/declines write tools, renders visuals, and navigates", async ({
  page,
}) => {
  await page.goto(`${APP_URL}#/settings`);
  await expect(page.locator("#settings-title")).toBeVisible();

  const aiSection = page.getByRole("region", { name: "AI Assistant" });
  await aiSection.getByLabel("Provider").selectOption("openai");
  await aiSection.getByLabel("API key").fill("sk-test-e2e-key");
  await page.reload();
  await expect(aiSection.getByLabel("Provider")).toHaveValue("openai");

  let callCount = 0;
  await page.route("https://api.openai.com/v1/chat/completions", async (route) => {
    callCount += 1;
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

  // Open via Alt+A shortcut
  await page.keyboard.press("Alt+a");
  const dialog = page.getByRole("dialog", { name: "AI Assistant" });
  await expect(dialog).toBeVisible();

  // Approve write tool (load_sample_data) + verify inline visual renders
  await dialog.getByRole("button", { name: /Load sample filament inventories/i }).click();
  await expect(dialog.getByText("Load SpoolSync sample inventories into this tab")).toBeVisible();
  await dialog.getByRole("button", { name: "Approve" }).click();

  await expect(dialog.getByText("Here is your material breakdown.")).toBeVisible();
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
  const fab = page.getByRole("button", { name: "Open AI Assistant" });
  await fab.focus();
  await fab.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Message AI assistant")).toBeFocused();
  await dialog.getByRole("button", { name: "Close assistant" }).click();
  await expect(dialog).toBeHidden();
  await expect(fab).toBeFocused();
});
