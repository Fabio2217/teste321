# 📈 Evolução — Acompanhamento de Desenvolvimento Pessoal

Site para registrar diariamente o que você fez em três áreas — **Físico**,
**Programação** e **Inglês** — com metas, barras de progresso animadas, streaks,
histórico e gráfico de evolução.

Cada área também tem sua **página de tema** dedicada (`/tema/programacao`,
`/tema/fisico`, `/tema/ingles`), acessada clicando no card da categoria no
dashboard. A página de tema reúne quatro seções: **cronograma semanal**,
**matérias/conteúdos** (com checklist de subtópicos, notas e links),
**metas do tema** (curto/médio/longo prazo) e o **histórico** daquele tema.

## Stack

- **Front-end:** HTML/CSS/JS puro + [Chart.js](https://www.chartjs.org/) (via CDN)
- **Back-end:** Node.js + Express (API REST)
- **Banco:** SQLite embutido do Node (`node:sqlite`) — sem compilação nativa

> Requer **Node.js 22.5+** (testado no 24). O módulo `node:sqlite` é nativo do
> runtime, então não há dependência que precise de Python/build tools.

> ⚠️ **OneDrive + SQLite:** como o projeto está dentro do OneDrive (que corrompe
> bancos SQLite por causa dos arquivos de lock), o `data.db` é gravado **fora**
> do OneDrive, em `%LOCALAPPDATA%\site-evolucao\data.db`. Para usar outro caminho,
> defina a variável de ambiente `DB_PATH`.

## Estrutura

```
site-evolução/
├── backend/
│   ├── server.js       # Express + rotas REST
│   ├── db.js           # conexão SQLite + schema
│   ├── temas.js        # rotas das páginas de tema (cronograma/matérias/metas)
│   ├── progress.js     # cálculo de progresso, streaks e resumo
│   └── package.json
├── frontend/
│   ├── index.html      # dashboard
│   ├── tema.html       # página de tema (cronograma/matérias/metas/histórico)
│   ├── css/styles.css
│   └── js/{api.js, app.js, tema.js}
└── README.md
```

## Como rodar

Pré-requisito: **Node.js 22.5+** (usa o SQLite embutido `node:sqlite`).

```bash
cd backend
npm install
npm start
```

Depois abra **http://localhost:3000** no navegador (o Express serve o front-end).

Para desenvolvimento com reload automático:

```bash
npm run dev
```

## Modelo de dados

**goals**

| campo    | tipo    | descrição                                   |
|----------|---------|---------------------------------------------|
| id       | INTEGER | PK                                          |
| category | TEXT    | `fisico` \| `programacao` \| `ingles`       |
| period   | TEXT    | `daily` \| `weekly` \| `monthly`            |
| metric   | TEXT    | `days` (dias cumpridos) \| `hours` (horas)  |
| target   | REAL    | alvo numérico (> 0)                         |
| label    | TEXT    | rótulo opcional (ex.: "treinar 5x/semana")  |
| active   | INTEGER | 1 = meta vigente da categoria               |

**entries**

| campo       | tipo    | descrição                          |
|-------------|---------|------------------------------------|
| id          | INTEGER | PK                                 |
| date        | TEXT    | `YYYY-MM-DD`                       |
| category    | TEXT    | categoria                          |
| description | TEXT    | o que foi feito                    |
| duration    | INTEGER | duração em **minutos**             |
| goal_id     | INTEGER | meta associada (opcional, FK)      |

### Entidades das páginas de tema

Todas usam a coluna `tema` (mesmas categorias: `fisico` \| `programacao` \| `ingles`).

**cronograma_items** — grade semanal do tema

| campo     | tipo    | descrição                                            |
|-----------|---------|------------------------------------------------------|
| id        | INTEGER | PK                                                   |
| tema      | TEXT    | categoria                                            |
| weekday   | INTEGER | `0` = segunda … `6` = domingo                        |
| time      | TEXT    | `HH:MM` (opcional)                                   |
| activity  | TEXT    | atividade planejada                                  |
| status    | TEXT    | `pendente` \| `feito` \| `nao_feito`                 |
| recurring | INTEGER | 1 = repete toda semana                               |

**materias** — matérias/conteúdos do tema (`id`, `tema`, `name`, `notes`,
`links`). O **progresso (%)** de cada matéria é calculado a partir dos
subtópicos concluídos.

**subtopicos** — checklist de cada matéria (`id`, `materia_id` FK CASCADE,
`title`, `done`).

**metas** — objetivos do tema (separados de `goals`)

| campo       | tipo    | descrição                                         |
|-------------|---------|---------------------------------------------------|
| id          | INTEGER | PK                                                |
| tema        | TEXT    | categoria                                         |
| description | TEXT    | descrição da meta                                 |
| horizon     | TEXT    | `curto` \| `medio` \| `longo` (prazo)             |
| deadline    | TEXT    | `YYYY-MM-DD` (opcional)                            |
| metric      | TEXT    | métrica de conclusão (ex.: "nível B2")            |
| progress    | INTEGER | 0–100 (`done` força 100)                          |
| done        | INTEGER | concluída                                         |
| materia_id  | INTEGER | vínculo opcional com uma matéria (FK)             |

## API REST

| Método | Rota             | Descrição                                         |
|--------|------------------|---------------------------------------------------|
| POST   | `/entries`       | criar registro                                    |
| GET    | `/entries`       | listar (filtros: `category`, `from`, `to`)        |
| PUT    | `/entries/:id`   | editar registro                                   |
| DELETE | `/entries/:id`   | excluir registro                                  |
| GET    | `/goals`         | listar metas (filtro: `category`)                 |
| POST   | `/goals`         | criar meta (desativa a anterior da categoria)     |
| DELETE | `/goals/:id`     | excluir meta                                      |
| GET    | `/progress`      | progresso por categoria + geral (média das três)  |
| GET    | `/summary`       | resumo do dia e da semana                         |

### Páginas de tema

`:tema` = `fisico` \| `programacao` \| `ingles`.

| Método            | Rota                                              |
|-------------------|---------------------------------------------------|
| GET               | `/tema/:tema`                                     (página HTML) |
| GET               | `/temas/:tema/progress`                           |
| GET/POST          | `/temas/:tema/cronograma`                         |
| PUT/DELETE        | `/temas/:tema/cronograma/:id`                     |
| GET/POST          | `/temas/:tema/materias`                           |
| PUT/DELETE        | `/temas/:tema/materias/:id`                       |
| POST              | `/temas/:tema/materias/:mid/subtopicos`           |
| PUT/DELETE        | `/temas/:tema/materias/:mid/subtopicos/:id`       |
| GET/POST          | `/temas/:tema/metas`                              |
| PUT/DELETE        | `/temas/:tema/metas/:id`                          |

O progresso do tema (`/temas/:tema/progress`) combina a média das matérias
(via subtópicos) com a média das metas, e reaproveita o streak da área.

### Como o progresso é calculado

- Cada categoria usa a **meta ativa** mais recente.
- `metric = days` → conta **dias distintos com registro** no período da meta.
- `metric = hours` → soma as **horas** registradas no período.
- `percent = min(100, valor / alvo × 100)`.
- **Geral** = média dos percentuais das três categorias.
- **Streak** = dias consecutivos com registro terminando hoje (ou ontem, se
  ainda não houver registro hoje).
- Períodos: *diária* = hoje; *semanal* = semana atual (segunda→domingo);
  *mensal* = mês corrente.

## Exemplo rápido (curl)

```bash
# criar meta: 5 dias de físico por semana
curl -X POST http://localhost:3000/goals -H "Content-Type: application/json" \
  -d '{"category":"fisico","period":"weekly","metric":"days","target":5,"label":"treinar 5x/semana"}'

# registrar treino de hoje
curl -X POST http://localhost:3000/entries -H "Content-Type: application/json" \
  -d '{"date":"2026-07-24","category":"fisico","description":"corrida 5km","duration":40}'

# ver progresso
curl http://localhost:3000/progress
```
