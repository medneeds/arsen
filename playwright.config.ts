import { defineConfig, devices } from "@playwright/test";

/**
 * Testes de tela (fumaca) contra um ambiente no ar. SO LEITURA: nenhum teste
 * grava dado. Padrao: dev-hmdm (banco de teste). Nunca aponte para producao
 * com usuario real.
 *
 *   npx playwright test --trace off                       # so os sem login
 *   E2E_USUARIO=... E2E_SENHA=... npx playwright test --trace off
 *   E2E_BASE_URL=http://localhost:8080 npx playwright test --trace off
 *
 * O config antigo dependia de "lovable-agent-playwright-config", que nao esta
 * instalado: qualquer `playwright test` falhava ao carregar.
 */
const executablePath = process.env.PW_CHROMIUM || undefined;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "https://dev-hmdm.arsen.com.br",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], launchOptions: executablePath ? { executablePath } : {} },
    },
  ],
});
