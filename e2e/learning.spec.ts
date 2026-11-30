import { expect, test } from "@playwright/test";

test("sidebar plegable, invitado, lección y cuenta", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/");
  await expect(page.getByTestId("brand")).toHaveText("junxef");
  await expect(page.getByPlaceholder("¿Qué quieres aprender hoy?…")).toBeVisible();

  // Sidebar collapses and reopens.
  await page.getByRole("button", { name: "Cerrar menú" }).click();
  await expect(page.getByTestId("open-sidebar")).toBeVisible();
  await page.getByRole("button", { name: "Abrir menú" }).click();
  await expect(page.getByTestId("brand")).toBeVisible();

  await page
    .getByPlaceholder("¿Qué quieres aprender hoy?…")
    .fill("Enseñame a regatear como Messi, en cámara lenta");
  await page.getByRole("button", { name: "Enviar" }).click();

  await expect(page.getByTestId("caption")).toContainText(
    /Vamos a ver|cámara lenta/,
    { timeout: 30_000 },
  );
  await expect(page.getByTestId("lesson-list").locator("button").first()).toBeVisible();

  // The lesson is a real scene driven by one clock, with playback controls.
  await expect(page.getByTestId("lesson-player")).toBeVisible();
  expect(await page.getByTestId("canvas-stage").locator("svg [data-entity]").count()).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Pausar lección" }).click();
  await expect(page.getByRole("button", { name: "Reproducir lección" })).toBeVisible();
  await page.getByRole("button", { name: "Reproducir lección" }).click();

  // Text explanation is driven by the narration clock, plus repeat, local
  // voice and ChatGPT-style session actions.
  await expect(page.getByTestId("explanation-panel")).toBeVisible();
  await expect(page.getByTestId("explanation-segment").first()).toBeVisible();
  await page.getByRole("button", { name: "Repetir la explicación desde aquí" }).click();
  await page.getByRole("button", { name: "Activar voz local Piper" }).click();
  await expect(page.getByRole("button", { name: "Desactivar voz local Piper" })).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept("Lección renombrada"));
  await page.getByRole("button", { name: "Renombrar lección" }).first().click();
  await expect(page.getByTestId("lesson-list")).toContainText("Lección renombrada");
  await page.getByRole("button", { name: "Archivar lección" }).first().click();
  await expect(page.getByTestId("lesson-list")).not.toContainText("Lección renombrada");

  // Scene entities are selectable and can be sent back to the agent for explanation.
  await page.getByTestId("canvas-stage").locator("svg [data-entity]").first().click({ force: true });
  await expect(page.getByTestId("selection-bar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Explicar" })).toBeVisible();
  // Rename/archive toasts float above the selection bar; dispatch the click
  // on the element so the test does not race their auto-dismiss animation.
  await page.getByTestId("selection-bar").locator('button[aria-label="Deseleccionar"]').evaluate((button) => (button as HTMLElement).click());
  await expect(page.getByTestId("selection-bar")).toHaveCount(0);

  await page.getByTestId("sidebar-foot").locator("button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await dialog.locator("#auth-email").fill(email);
  await dialog.locator("#auth-password").fill("password-segura-123");
  await dialog.locator('button[type="submit"]').click();

  await expect(page.getByTestId("account-name")).toContainText(email);
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("account-name")).toContainText(email);

  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page.getByTestId("sidebar-foot").locator("button")).toHaveText("Entrar");
});
