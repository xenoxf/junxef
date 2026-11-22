import { expect, test } from "@playwright/test";

test("app-first invitado → lección → cuenta → recarga → salir", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Aprende viendo" })).toBeVisible();
  await expect(page.getByPlaceholder("¿Qué quieres aprender hoy?…")).toBeVisible();
  await expect(page.locator(".rail-foot button")).toHaveText("Entrar");

  await page
    .getByPlaceholder("¿Qué quieres aprender hoy?…")
    .fill("Enseñame a regatear como Messi, en cámara lenta");
  await page.getByRole("button", { name: "Explicar" }).click();

  await expect(page.locator(".beat").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".beat-tool").first()).toHaveText("plan.write");
  await expect(page.locator(".caption")).toContainText(/Vamos a ver|cámara lenta/, { timeout: 30_000 });

  await page.locator(".rail-foot button").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await dialog.locator("#auth-email").fill(email);
  await dialog.locator("#auth-password").fill("password-segura-123");
  await dialog.locator('button[type="submit"]').click();

  await expect(page.locator(".account-name")).toContainText(email);
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Aprende viendo" })).toBeVisible();
  await expect(page.locator(".account-name")).toContainText(email);

  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page.locator(".rail-foot button")).toHaveText("Entrar");
});
