/**
 * Fumaca das telas principais. SO LEITURA. Falha se:
 *  - a pagina lanca erro de JavaScript (pageerror);
 *  - aparece a tela do ErrorBoundary ("Esta tela encontrou um erro");
 *  - rota protegida abre sem login.
 * Os testes com login so rodam com E2E_USUARIO e E2E_SENHA (usuario de TESTE).
 */
import { test, expect, type Page } from "@playwright/test";

const USUARIO = process.env.E2E_USUARIO;
const SENHA = process.env.E2E_SENHA;

function vigiarErros(page: Page): string[] {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  return erros;
}

async function semTelaDeErro(page: Page) {
  await expect(page.getByText("Esta tela encontrou um erro")).toHaveCount(0);
}

test("login abre sem erro", async ({ page }) => {
  const erros = vigiarErros(page);
  await page.goto("/auth");
  await expect(page.getByPlaceholder("Usuário, CPF ou e-mail")).toBeVisible();
  await expect(page.getByPlaceholder("Digite sua senha")).toBeVisible();
  await semTelaDeErro(page);
  expect(erros).toEqual([]);
});

test("rota protegida sem login vai para o login", async ({ page }) => {
  await page.goto("/prescricao");
  await expect(page).toHaveURL(/\/auth/);
});

test.describe("com login (usuario de teste)", () => {
  test.skip(!USUARIO || !SENHA, "defina E2E_USUARIO e E2E_SENHA para rodar");

  test.beforeEach(async ({ page }) => {
    await page.goto("/auth");
    await page.getByPlaceholder("Usuário, CPF ou e-mail").fill(USUARIO!);
    await page.getByPlaceholder("Digite sua senha").fill(SENHA!);
    await page.getByRole("button", { name: /entrar/i }).click();
    await expect(page).not.toHaveURL(/\/auth/, { timeout: 30_000 });
  });

  for (const rota of ["/", "/ajuda", "/meu-perfil"]) {
    test(`abre ${rota} sem erro`, async ({ page }) => {
      const erros = vigiarErros(page);
      await page.goto(rota);
      await page.waitForLoadState("networkidle");
      await semTelaDeErro(page);
      expect(erros).toEqual([]);
    });
  }

  test("botao Relatar problema abre o dialogo (sem enviar)", async ({ page }) => {
    await page.getByTitle("Relatar problema ou sugestão").first().click();
    await expect(page.getByRole("dialog")).toContainText("Relatar problema");
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
