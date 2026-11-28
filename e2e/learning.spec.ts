import { expect, test } from "@playwright/test";

test("sidebar plegable, invitado, lección y cuenta", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/");
  await expect(page.locator(".sidebar .brand")).toHaveText("junxef");
  await expect(page.getByPlaceholder("¿Qué quieres aprender hoy?…")).toBeVisible();

  // Sidebar collapses and reopens.
  await page.getByRole("button", { name: "Cerrar menú" }).click();
  await expect(page.locator(".sidebar-open")).toBeVisible();
  await page.getByRole("button", { name: "Abrir menú" }).click();
  await expect(page.locator(".sidebar .brand")).toBeVisible();

  await page
    .getByPlaceholder("¿Qué quieres aprender hoy?…")
    .fill("Enseñame a regatear como Messi, en cámara lenta");
  await page.getByRole("button", { name: "Enviar" }).click();

  await expect(page.locator(".space-caption")).toContainText(
    /Vamos a ver|cámara lenta/,
    { timeout: 30_000 },
  );
  await expect(page.locator(".lesson-list button").first()).toBeVisible();

  // The lesson is a real scene driven by one clock, with playback controls.
  await expect(page.locator(".lesson-player")).toBeVisible();
  expect(await page.locator(".canvas-stage svg [data-entity]").count()).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Pausar lección" }).click();
  await expect(page.getByRole("button", { name: "Reproducir lección" })).toBeVisible();
  await page.getByRole("button", { name: "Reproducir lección" }).click();

  // Scene entities are selectable and can be sent back to the agent for explanation.
  await page.locator(".canvas-stage svg [data-entity]").first().click({ force: true });
  await expect(page.locator(".selection-bar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Explicar" })).toBeVisible();
  await page.getByRole("button", { name: "Deseleccionar" }).click();
  await expect(page.locator(".selection-bar")).toHaveCount(0);

  await page.locator(".sidebar-foot button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await dialog.locator("#auth-email").fill(email);
  await dialog.locator("#auth-password").fill("password-segura-123");
  await dialog.locator('button[type="submit"]').click();

  await expect(page.locator(".account-name")).toContainText(email);
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await expect(page.locator(".account-name")).toContainText(email);

  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page.locator(".sidebar-foot button")).toHaveText("Entrar");
});
