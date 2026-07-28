'use strict';

const path = require('path');
const express = require('express');
const cors = require('cors');

const { db, transaction } = require('./db');
const {
  CATEGORIES,
  overallProgress,
  summary,
} = require('./progress');
const { router: temasRouter } = require('./temas');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve o front-end estático (../frontend).
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
app.use(express.static(FRONTEND_DIR));

// Rota "bonita" das páginas de tema: /tema/programacao, /tema/fisico, /tema/ingles.
// Serve o mesmo HTML; o front-end lê o tema a partir do path.
app.get('/tema/:nome', (req, res) => {
  if (!CATEGORIES.includes(req.params.nome)) {
    return res.status(404).sendFile(path.join(FRONTEND_DIR, 'index.html'));
  }
  res.sendFile(path.join(FRONTEND_DIR, 'tema.html'));
});

// ---------- Validação ----------

function isValidCategory(c) {
  return CATEGORIES.includes(c);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validateEntry(body) {
  const errors = [];
  if (!body.date || !DATE_RE.test(body.date)) {
    errors.push('date deve estar no formato YYYY-MM-DD');
  }
  if (!isValidCategory(body.category)) {
    errors.push(`category deve ser uma de: ${CATEGORIES.join(', ')}`);
  }
  const duration = Number(body.duration);
  if (!Number.isFinite(duration) || duration < 0) {
    errors.push('duration deve ser um número >= 0 (minutos)');
  }
  return errors;
}

function validateGoal(body) {
  const errors = [];
  if (!isValidCategory(body.category)) {
    errors.push(`category deve ser uma de: ${CATEGORIES.join(', ')}`);
  }
  if (!['daily', 'weekly', 'monthly'].includes(body.period)) {
    errors.push('period deve ser daily, weekly ou monthly');
  }
  if (!['days', 'hours'].includes(body.metric)) {
    errors.push('metric deve ser days ou hours');
  }
  const target = Number(body.target);
  if (!Number.isFinite(target) || target <= 0) {
    errors.push('target deve ser um número > 0');
  }
  return errors;
}

// ---------- Rotas: ENTRIES ----------

// GET /entries?category=&from=&to=
app.get('/entries', (req, res) => {
  const { category, from, to } = req.query;
  const clauses = [];
  const params = [];

  if (category) {
    if (!isValidCategory(category)) {
      return res.status(400).json({ error: 'category inválida' });
    }
    clauses.push('category = ?');
    params.push(category);
  }
  if (from) {
    clauses.push('date >= ?');
    params.push(from);
  }
  if (to) {
    clauses.push('date <= ?');
    params.push(to);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM entries ${where} ORDER BY date DESC, id DESC`)
    .all(...params);
  res.json(rows);
});

// POST /entries
app.post('/entries', (req, res) => {
  const errors = validateEntry(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const { date, category, description = '', duration = 0, goal_id = null } =
    req.body;

  const info = db
    .prepare(
      `INSERT INTO entries (date, category, description, duration, goal_id)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(date, category, description, Math.round(Number(duration)), goal_id);

  const created = db
    .prepare('SELECT * FROM entries WHERE id = ?')
    .get(info.lastInsertRowid);
  res.status(201).json(created);
});

// PUT /entries/:id
app.put('/entries/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM entries WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'registro não encontrado' });

  const merged = { ...existing, ...req.body };
  const errors = validateEntry(merged);
  if (errors.length) return res.status(400).json({ errors });

  db.prepare(
    `UPDATE entries
     SET date = ?, category = ?, description = ?, duration = ?, goal_id = ?
     WHERE id = ?`
  ).run(
    merged.date,
    merged.category,
    merged.description || '',
    Math.round(Number(merged.duration)),
    merged.goal_id ?? null,
    id
  );

  res.json(db.prepare('SELECT * FROM entries WHERE id = ?').get(id));
});

// DELETE /entries/:id
app.delete('/entries/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM entries WHERE id = ?').run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'registro não encontrado' });
  }
  res.status(204).end();
});

// ---------- Rotas: GOALS ----------

// GET /goals?category=
app.get('/goals', (req, res) => {
  const { category } = req.query;
  if (category) {
    if (!isValidCategory(category)) {
      return res.status(400).json({ error: 'category inválida' });
    }
    return res.json(
      db
        .prepare('SELECT * FROM goals WHERE category = ? ORDER BY created_at DESC')
        .all(category)
    );
  }
  res.json(db.prepare('SELECT * FROM goals ORDER BY created_at DESC').all());
});

// POST /goals  — cria e desativa metas anteriores da mesma categoria.
app.post('/goals', (req, res) => {
  const errors = validateGoal(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const { category, period, metric, target, label = null } = req.body;

  const id = transaction(() => {
    db.prepare('UPDATE goals SET active = 0 WHERE category = ?').run(category);
    const info = db
      .prepare(
        `INSERT INTO goals (category, period, metric, target, label, active)
         VALUES (?, ?, ?, ?, ?, 1)`
      )
      .run(category, period, metric, Number(target), label);
    return info.lastInsertRowid;
  });
  res.status(201).json(db.prepare('SELECT * FROM goals WHERE id = ?').get(id));
});

// DELETE /goals/:id
app.delete('/goals/:id', (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM goals WHERE id = ?').run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'meta não encontrada' });
  }
  res.status(204).end();
});

// ---------- Rotas: TEMAS (cronograma, matérias, metas) ----------

app.use('/temas', temasRouter);

// ---------- Rotas: PROGRESS / SUMMARY ----------

app.get('/progress', (_req, res) => {
  res.json(overallProgress());
});

app.get('/summary', (_req, res) => {
  res.json(summary());
});

app.get('/health', (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`[server] rodando em http://localhost:${PORT}`);
});
