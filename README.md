# RLUT Launcher — Rocket League Ultimate Team (Frontend Electron)

Launcher desktop estilo **EA SPORTS FC 26 Ultimate Team** integrado ao Rocket League offline (`RLBot v5`), com ambiente de desenvolvimento isolado em tempo real, esteira CI/CD no GitHub Actions e contrato pronto para integração com o Backend em Go.

---

## 1. Ambiente de Desenvolvimento (Tempo Real + Banco Isolado)

Para desenvolver e testar UI em tempo real (como animações de **Lootbox / Pacotes**, menus, cartas e táticas) **sem esperar a pipeline** e **sem mexer no seu clube de produção**:

```powershell
# Duplo clique em dev.bat ou rode:
node scripts/dev-launcher.js
```

O modo DEV inclui automaticamente:
- **Banco SQLite e perfil 100% isolados** em `%APPDATA%\RLUT Launcher DEV` (seu clube real nunca é afetado; use `--prod-data` se quiser testar com os dados reais).
- **Hot-swap de CSS em ~150ms** (edita `app/web/styles.css` e vê o resultado na hora sem perder a tela aberta).
- **Live-reload de HTML/JS** + reinício automático ao alterar `app/main.js` ou `app/src/main/*`.
- **Barra Flutuante DEV Sandbox** (somente em `RLUT_DEV_MODE=1`):
  - `Lootbox` — abre direto a Loja/Pacotes sem o loading de 3s.
  - `+100k` — injeta `+100.000 moedas` e `+5.000 pts` no banco DEV isolado para testar aberturas infinitas.
  - `Reload` e `DevTools` (`Ctrl+Shift+I`).
- **Conexão com Backend Go local:** crie `.env.development` a partir de [`.env.development.example`](./.env.development.example) ou passe `--api=http://localhost:8080`.

---

## 2. Pipeline Local (Testes + `dist/` + Build Executável)

Antes de gerar build de distribuição, tudo passa pela esteira bloqueante de **27 testes automatizados** (`stage2`, `stage3`, `stage4`, `stage5_frontend_ci`) + sintaxe JS/Python:

```powershell
# Duplo clique em pipeline-build.bat ou rode:
node scripts/ci-local.js --build --package --deploy
```

Saídas geradas quando a esteira fica **100% verde**:
- `dist/app.asar` + `dist/app.asar.sha256` + `dist/build-manifest.json`
- `dist/build/RLUT Launcher.exe` (build executável completo pronto para rodar/compartilhar)
- Sincronização local verificada por SHA256 em `runtime/` e no app instalado.

---

## 3. Fluxo de Trabalho em Equipe, Branches e Pull Requests

Consulte todas as regras de colaboração em [`AGENTS.md`](./AGENTS.md):
- **`feat/*` / `fix/*` → Pull Request:** toda mudança abre uma PR que dispara automaticamente [`ci-frontend.yml`](./.github/workflows/ci-frontend.yml).
- **`develop` (Ambiente de Desenvolvimento):** gera prévia automática em [`deploy-dev.yml`](./.github/workflows/deploy-dev.yml).
- **`main` (Produção):** após merge (ou disparo manual via *Run workflow*), executa [`build-dist.yml`](./.github/workflows/build-dist.yml), valida toda a esteira e publica `dist/app.asar`.

---

## 4. Integração com o Backend em Go

- Contrato HTTP/JSON oficial: [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md)
- Cliente HTTP no launcher: [`app/src/main/apiClient.js`](./app/src/main/apiClient.js) (modos `local`, `hybrid` e `remote`).
