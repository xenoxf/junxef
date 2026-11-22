import { expect, test } from "@playwright/test";

test("landing → registro → lección animada → logout", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /aprende cualquier cosa/i })).toBeVisible();
  await page.getByRole("link", { name: "Empezar a aprender" }).click();

  await expect(page).toHaveURL(/\/register$/);
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill("password-segura-123");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText("Mis lecciones")).toBeVisible();
  await expect(page.locator(".user-chip")).toContainText(email);

  // Direct reload of a protected route must keep the session.
  await page.reload();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator(".user-chip")).toContainText(email);

  await page
    .getByPlaceholder("Ej: quiero aprender a regatear como Messi…")
    .fill("Quiero aprender a regatear como Messi");
  await page.getByRole("button", { name: "Enviar" }).click();

  await expect(page.locator(".agent-step").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".agent-step").first()).toContainText("plan.write");
  await expect(page.locator(".captions")).toContainText(/Vamos a ver|cámara lenta/, { timeout: 30_000 });
  await expect(page.locator(".conversation-list button").first()).toBeVisible();

  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: /aprende cualquier cosa/i })).toBeVisible();
});
