'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');
// SQLite embutido no Node (>= 22.5 / estável no 24). Sem compilação nativa.
const { DatabaseSync } = require('node:sqlite');

// IMPORTANTE: o projeto vive dentro do OneDrive, que costuma corromper
// arquivos SQLite (por causa dos arquivos de lock -wal/-shm).
// Por isso o banco é guardado FORA do OneDrive, em %LOCALAPPDATA%.
// Pode ser sobrescrito com a variável de ambiente DB_PATH.
function resolveDbPath() {
  if (process.env.DB_PATH) return process.env.DB_PATH;

  const baseDir =
    process.env.LOCALAPPDATA ||
    path.join(os.homedir(), 'AppData', 'Local');

  const dir = path.join(baseDir, 'site-evolucao');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'data.db');
}

const dbPath = resolveDbPath();
const db = new DatabaseSync(dbPath);

// WAL melhora concorrência; foreign_keys garante integridade referencial.
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS goals (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    category   TEXT    NOT NULL CHECK (category IN ('fisico','programacao','ingles')),
    period     TEXT    NOT NULL CHECK (period IN ('daily','weekly','monthly')),
    metric     TEXT    NOT NULL CHECK (metric IN ('days','hours')),
    target     REAL    NOT NULL CHECK (target > 0),
    label      TEXT,
    active     INTEGER NOT NULL DEFAULT 1,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS entries (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    date        TEXT    NOT NULL,          -- YYYY-MM-DD
    category    TEXT    NOT NULL CHECK (category IN ('fisico','programacao','ingles')),
    description TEXT    NOT NULL DEFAULT '',
    duration    INTEGER NOT NULL DEFAULT 0, -- em minutos
    goal_id     INTEGER,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_entries_cat_date ON entries(category, date);
  CREATE INDEX IF NOT EXISTS idx_entries_date     ON entries(date);

  -- ---- Páginas por tema (Cronograma, Matérias e Metas) ----
  -- "tema" reaproveita as mesmas categorias do resto do sistema.

  -- Itens do cronograma semanal do tema.
  CREATE TABLE IF NOT EXISTS cronograma_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    tema       TEXT    NOT NULL CHECK (tema IN ('fisico','programacao','ingles')),
    weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),   -- 0 = segunda ... 6 = domingo
    time       TEXT    NOT NULL DEFAULT '',                        -- HH:MM (opcional)
    activity   TEXT    NOT NULL DEFAULT '',
    status     TEXT    NOT NULL DEFAULT 'pendente'
                 CHECK (status IN ('pendente','feito','nao_feito')),
    recurring  INTEGER NOT NULL DEFAULT 1,                         -- 1 = repete toda semana
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- Matérias / conteúdos de estudo ou treino dentro do tema.
  CREATE TABLE IF NOT EXISTS materias (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    tema       TEXT    NOT NULL CHECK (tema IN ('fisico','programacao','ingles')),
    name       TEXT    NOT NULL,
    notes      TEXT    NOT NULL DEFAULT '',   -- anotações livres
    links      TEXT    NOT NULL DEFAULT '',   -- links de referência (um por linha)
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- Subtópicos / checklist de cada matéria.
  CREATE TABLE IF NOT EXISTS subtopicos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    materia_id INTEGER NOT NULL,
    title      TEXT    NOT NULL,
    done       INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (materia_id) REFERENCES materias(id) ON DELETE CASCADE
  );

  -- Metas / objetivos específicos do tema (separadas das "goals" de progresso).
  CREATE TABLE IF NOT EXISTS metas (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    tema        TEXT    NOT NULL CHECK (tema IN ('fisico','programacao','ingles')),
    description TEXT    NOT NULL,
    horizon     TEXT    NOT NULL DEFAULT 'curto'
                  CHECK (horizon IN ('curto','medio','longo')),  -- curto/médio/longo prazo
    deadline    TEXT,                                            -- YYYY-MM-DD (opcional)
    metric      TEXT    NOT NULL DEFAULT '',                     -- ex.: "correr 5km", "nível B2"
    progress    INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
    done        INTEGER NOT NULL DEFAULT 0,
    materia_id  INTEGER,                                         -- vínculo opcional com matéria
    created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (materia_id) REFERENCES materias(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_cronograma_tema ON cronograma_items(tema, weekday);
  CREATE INDEX IF NOT EXISTS idx_materias_tema   ON materias(tema);
  CREATE INDEX IF NOT EXISTS idx_subtopicos_mat  ON subtopicos(materia_id);
  CREATE INDEX IF NOT EXISTS idx_metas_tema      ON metas(tema);
`);

// Helper de transação (node:sqlite não tem db.transaction()).
function transaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

console.log(`[db] SQLite em: ${dbPath}`);

module.exports = { db, dbPath, transaction };