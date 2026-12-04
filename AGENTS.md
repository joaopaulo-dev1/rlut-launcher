# AGENTS.md — Guia de Engenharia e Colaboração em Equipe (RLUT Launcher)

Este documento define as regras obrigatórias para **qualquer agente de IA ou desenvolvedor** trabalhando neste repositório (**RLUT Launcher — Frontend / Desktop Client**).

---

## 1. Regra de Ouro: Trabalho em Equipe (Você NÃO está trabalhando sozinho)

- **Há várias pessoas da equipe trabalhando neste projeto**, inclusive colegas que podem atuar usando a **mesma conta do GitHub**.
- **NUNCA** assuma que alterações não esperadas no `git status`, commits novos ou arquivos modificados são erros ou "lixo" — eles podem ter sido feitos por outro membro da equipe!
- **NUNCA** use `git reset --hard`, `git checkout -- .`, `git clean -fd` ou `git push --force` sem confirmação explícita do usuário.
- Antes de iniciar qualquer tarefa:
  1. Rode `git status` e `git fetch origin` (se houver remote configurado).
  2. Verifique se há trabalho de outros membros na branch atual ou em `origin/main`.
  3. **Sempre crie uma branch dedicada** para a sua tarefa (ex.: `feat/lootbox-anim`, `fix/market-filter`, `chore/ci-update`).

---

## 2. Divisão de Responsabilidades (Front Electron × Back Go)

- **Este repositório (`rlut-launcher`):** Frontend / Desktop Launcher em Electron (UI estilo EA SPORTS FC 26, abertura de pacotes/lootbox, elencos, mercado, evoluções, integração local com Rocket League e RLBot v5).
- **Backend em Go (repositório separado — responsabilidade do colega de backend):** persistência remota de clube, carteira, inventário, loja/pacotes, mercado de transferências, evoluções e histórico.
- A comunicação entre o Frontend e o Backend em Go segue estritamente o contrato documentado em [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md) e implementado em [`app/src/main/apiClient.js`](./app/src/main/apiClient.js).
- O launcher suporta 3 modos (`local`, `hybrid`, `remote`) via variável `RLUT_API_URL` ou configuração do launcher, permitindo desenvolver o frontend mesmo quando o backend Go estiver offline.

---

## 3. Fluxo Obrigatório de Trabalho para IA (Branch → Testes → Pull Request)

Ao receber qualquer tarefa de código:

1. **Ambiente de Desenvolvimento em Tempo Real (sem esperar pipeline):**
   - Para iterar rápido em UI (ex.: animações de lootbox, menus, telas), use o modo dev com live-reload:
     ```bash
     node scripts/dev-launcher.js
     ```
   - Alterações em `app/web/` (HTML/CSS/JS) recarregam automaticamente em tempo real sem precisar empacotar `app.asar`.
2. **Esteira Local Obrigatória antes do Commit/PR:**
   - Antes de concluir qualquer tarefa, rode a esteira completa localmente:
     ```bash
     node scripts/ci-local.js
     ```
   - Só avance se **100% dos checks e testes passarem verdes** (sintaxe JS/Python, integridade do catálogo/presets/overalls >= 55, testes `stage2`, `stage3`, `stage4`, `stage5_frontend_ci`).
3. **Pull Request Obrigatório ao Finalizar uma Tarefa:**
   - **NUNCA** faça push direto na `main`.
   - Ao terminar a tarefa, faça commit na sua branch, faça `git push -u origin <sua-branch>` e abra um **Pull Request** (`gh pr create`) descrevendo o que mudou, os testes executados e (se houver mudança visual) capturas/evidências.
4. **Build de Distribuição (`dist`):**
   - O empacotamento para distribuição (`dist/app.asar` + SHA256) **só é considerado válido após passar 100% verde pela esteira de CI**.
   - A pipeline de build (`.github/workflows/build-dist.yml`) pode ser disparada automaticamente após o merge na `main` **ou manualmente** via *Run workflow* (`workflow_dispatch`) ou localmente via `node scripts/ci-local.js --build`.

---

## 4. Convenções Técnicas do Frontend

- **Sem etapa de bundler pesada:** `app/web/` usa HTML/CSS/JS direto (carregamento instantâneo no modo dev).
- **Catálogo e Regras de Negócio:**
  - Overall mínimo de qualquer jogador jogável: **`55`** (nunca inferior).
  - Evoluções respeitam teto estilo FC 26 (nunca pular diretamente para 99).
  - Mercado de Transferências nunca exibe cartas já possuídas no clube nem vaza stats evoluídos.
  - Todos os jogadores usam presets autênticos de RLCS/pro (`app/src/main/proPresetsService.js`), sem itens de recompensa de rank (Platina/Diamante/etc.), sem chapéus e sem antenas.
- **Deploy local (máquina de desenvolvimento):** ao empacotar `dist/app.asar` localmente com `--deploy`, sincronize `dist/app.asar` para `runtime/resources/app.asar` e para o diretório instalado do usuário, conferindo o hash SHA256 idêntico nos 3 locais.
