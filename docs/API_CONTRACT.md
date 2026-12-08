# Contrato de API — Frontend Electron ↔ Backend em Go (RLUT)

Este documento define o contrato HTTP/JSON entre o **RLUT Launcher (Frontend Electron)** e o **Backend em Go** para migrar gradualmente o consumo local (SQLite) para o servidor Go.

- **Base URL configurável:** variável de ambiente `RLUT_API_URL` (ex.: `http://localhost:8080` em dev ou URL de produção) + modo `RLUT_BACKEND_MODE=local|hybrid|remote`.
- **Autenticação:** header `Authorization: Bearer <token>` em todos os endpoints autenticados.
- **Idempotência:** endpoints transacionais (compra/abertura de pacotes, compra no mercado) enviam header `Idempotency-Key: <uuid>`.
- **Cliente implementado no Frontend:** [`app/src/main/apiClient.js`](../app/src/main/apiClient.js).

---

## 0. Autenticação & Conta Online (JWT)

### `POST /api/v1/auth/register`
Cria uma nova conta online + clube inicial do jogador.

**Request:**
```json
{
  "displayName": "Joao",
  "email": "joao@email.com",
  "password": "minha-senha-segura",
  "clubName": "RLUT FC",
  "shortTag": "RLU"
}
```
**Response `201 Created` (ou `200 OK`):**
```json
{
  "accessToken": "<jwt-access>",
  "refreshToken": "<jwt-refresh>",
  "user": {
    "id": "usr_1",
    "email": "joao@email.com",
    "displayName": "Joao",
    "clubName": "RLUT FC"
  }
}
```

### `POST /api/v1/auth/login`
**Request:** `{ "email": "joao@email.com", "password": "minha-senha-segura" }`
**Response `200 OK`:** mesmo formato do `register` (`accessToken`, `refreshToken`, `user`).

### `POST /api/v1/auth/refresh`
Chamado automaticamente pelo launcher quando qualquer endpoint autenticado retorna `401 Unauthorized`.
**Request:** `{ "refreshToken": "<jwt-refresh>" }`
**Response `200 OK`:** `{ "accessToken": "<novo-jwt>", "refreshToken": "<novo-refresh>", "user": { ... } }`

### `GET /api/v1/auth/me`
Header: `Authorization: Bearer <accessToken>`
**Response `200 OK`:** `{ "user": { "id": "usr_1", "email": "...", "displayName": "...", "clubName": "..." } }`

### `POST /api/v1/auth/logout`
Revoga o `refreshToken` atual.
**Request:** `{ "refreshToken": "<jwt-refresh>" }`
**Response `200 OK`:** `{ "ok": true }`

---

## 1. Health Check

### `GET /api/v1/health`
Usado pelo launcher para verificar disponibilidade e latência do backend Go.

**Response `200 OK`:**
```json
{
  "ok": true,
  "service": "rlut-backend-go",
  "version": "1.0.0"
}
```

---

## 2. Clube, Carteira e Inventário

### `GET /api/v1/club/bootstrap`
Retorna o perfil ativo do usuário, clube, saldo (`coins`, `points`), inventário de cartas e pacotes fechados.

**Response `200 OK`:**
```json
{
  "user": { "id": "usr_1", "displayName": "Treinador" },
  "club": {
    "id": "club_1",
    "name": "RLUT FC",
    "shortTag": "RLU",
    "level": 3,
    "xp": 1450,
    "crestStyle": "team:furia",
    "primaryColor": "#2fe0d2",
    "secondaryColor": "#142444"
  },
  "wallet": { "coins": 25000, "points": 500 },
  "inventory": [
    {
      "botCardId": "plr-furia-yanxnz",
      "overall": 92,
      "baseOverall": 92,
      "isFavorite": true,
      "statsSource": "base"
    }
  ],
  "unopenedPacks": [
    { "id": "invpack_101", "packId": "pack-ouro", "acquiredAt": 1796300000000 }
  ]
}
```

---

## 3. Catálogo de Jogadores

### `GET /api/v1/catalog/players?region=SAM&q=&page=1&limit=100`
Regras de negócio obrigatórias:
- Overall mínimo de qualquer jogador jogável: **`55`**.
- Sempre retornar `baseOverall` e `baseStats` separados dos stats evoluídos do clube.

---

## 4. Loja e Pacotes (Lootbox)

### `GET /api/v1/store/packs`
Lista todos os pacotes disponíveis com preço (`coinsPrice`, `pointsPrice`), `cardCount`, `guaranteedMinRarity` e `rarityWeights`.

### `POST /api/v1/store/packs/:packId/buy`
Header obrigatório: `Idempotency-Key`.
- **Body:** `{ "currency": "coins" | "points" }`
- **Response `200 OK`:** `{ "inventoryPackId": "invpack_102", "wallet": { "coins": 15000, "points": 500 } }`

### `POST /api/v1/store/packs/:inventoryPackId/open`
Header obrigatório: `Idempotency-Key`.
- Sorteio 100% server-side em Go (transacional), respeitando garantia mínima e convertendo duplicatas em moedas.
- **Response `200 OK`:** `{ "cards": [...], "duplicateCoins": 1200, "wallet": { ... } }`

---

## 5. Mercado de Transferências

### `GET /api/v1/market/listings?q=&region=&minOvr=55&maxOvr=99`
Regras obrigatórias:
- **Nunca** retornar cartas que o clube já possui (a menos que explicitamente anunciadas por outro jogador).
- **Sempre** exibir `baseOverall`, `baseStats` e `baseRarityId` (nunca vazar evoluções de um clube para o mercado).

### `POST /api/v1/market/buy`
Header obrigatório: `Idempotency-Key`.
- **Body:** `{ "playerId": "plr-sam-darkzera" }`
- **Response `200 OK`:** `{ "acquired": true, "wallet": { ... } }`

---

## 6. Elencos e Táticas

### `GET /api/v1/squads`
Retorna todos os elencos do clube (formação, titulares, banco, tática ativa dos bots).

### `PUT /api/v1/squads/:squadId/slots`
- **Body:** `{ "slotIndex": 0, "botCardId": "plr-furia-yanxnz" }`

---

## 7. Evoluções (Regras FC 26)

### `POST /api/v1/evolutions/apply`
- **Body:** `{ "botCardId": "plr-sam-darkzera", "evoId": "fab1", "statDeltas": { "atk": 2, "ctl": 2 }, "overallDelta": 2, "maxOverall": 86 }`
- Validação obrigatória no servidor Go:
  - Respeitar `maxOverall` (teto máximo rígido, nunca pular para 99).
  - Limitar cada evolução a **1 uso por clube**.
  - Atualizar apenas a instância da carta no inventário do clube (nunca alterar o catálogo global/mercado).

---

## 8. Registro de Partidas (Offline RLBot v5 → Backend)

### `POST /api/v1/matches/result`
- **Body:** `{ "mode": "aimatch", "series": "MD3", "blueScore": 3, "orangeScore": 1, "won": true, "blueTactic": "ataque", "durationSec": 310 }`
- **Response `200 OK`:** `{ "coinsAwarded": 1250, "xpAwarded": 180, "wallet": { ... } }`
