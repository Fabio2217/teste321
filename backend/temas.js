'use strict';

// Rotas das páginas por tema: Cronograma, Matérias/Subtópicos e Metas.
// Cada "tema" é uma das categorias já existentes (fisico, programacao, ingles).

const express = require('express');
const { db } = require('./db');
const { CATEGORIES, progressForCategory } = require('./progress');

const router = express.Router();

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const STATUSES = ['pendente', 'feito', 'nao_feito'];
const HORIZONS = ['curto', 'medio', 'longo'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Valida o :tema da rota em todas as sub-rotas.
router.param('tema', (req, res, next, tema) => {
  if (!CATEGORIES.includes(tema)) {
    return res.status(400).json({ error: 'tema inválido' });
  }
  req.tema = tema;
  next();
});

function clampPercent(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, v));
}

// ---------- Progresso da matéria (a partir dos subtópicos) ----------

function materiaProgress(materiaId) {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(done), 0) AS done
       FROM subtopicos WHERE materia_id = ?`
    )
    .get(materiaId);
  if (!row.total) return 0;
  return Math.round((row.done / row.total) * 100);
}

function loadMateria(id, tema) {
  const materia = db
    .prepare('SELECT * FROM materias WHERE id = ? AND tema = ?')
    .get(id, tema);
  if (!materia) return null;
  const subtopicos = db
    .prepare('SELECT * FROM subtopicos WHERE materia_id = ? ORDER BY id')
    .all(id);
  return { ...materia, subtopicos, progress: materiaProgress(id) };
}

// ---------- CRONOGRAMA ----------

router.get('/:tema/cronograma', (req, res) => {
  const rows = db
    .prepare(
      `SELECT * FROM cronograma_items WHERE tema = ?
       ORDER BY weekday, time, id`
    )
    .all(req.tema);
  res.json(rows);
});

router.post('/:tema/cronograma', (req, res) => {
  const { weekday, time = '', activity = '', status = 'pendente', recurring = 1 } =
    req.body;
  if (!WEEKDAYS.includes(Number(weekday))) {
    return res.status(400).json({ error: 'weekday deve ser 0..6 (0 = segunda)' });
  }
  if (!STATUSES.includes(status)) {
    return res.status(400).json({ error: `status deve ser: ${STATUSES.join(', ')}` });
  }
  const info = db
    .prepare(
      `INSERT INTO cronograma_items (tema, weekday, time, activity, status, recurring)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(req.tema, Number(weekday), time, activity, status, recurring ? 1 : 0);
  res.status(201).json(
    db.prepare('SELECT * FROM cronograma_items WHERE id = ?').get(info.lastInsertRowid)
  );
});

router.put('/:tema/cronograma/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM cronograma_items WHERE id = ? AND tema = ?')
    .get(id, req.tema);
  if (!existing) return res.status(404).json({ error: 'item não encontrado' });

  const m = { ...existing, ...req.body };
  if (!WEEKDAYS.includes(Number(m.weekday))) {
    return res.status(400).json({ error: 'weekday deve ser 0..6' });
  }
  if (!STATUSES.includes(m.status)) {
    return res.status(400).json({ error: `status deve ser: ${STATUSES.join(', ')}` });
  }
  db.prepare(
    `UPDATE cronograma_items
     SET weekday = ?, time = ?, activity = ?, status = ?, recurring = ?
     WHERE id = ?`
  ).run(
    Number(m.weekday),
    m.time || '',
    m.activity || '',
    m.status,
    m.recurring ? 1 : 0,
    id
  );
  res.json(db.prepare('SELECT * FROM cronograma_items WHERE id = ?').get(id));
});

router.delete('/:tema/cronograma/:id', (req, res) => {
  const info = db
    .prepare('DELETE FROM cronograma_items WHERE id = ? AND tema = ?')
    .run(Number(req.params.id), req.tema);
  if (!info.changes) return res.status(404).json({ error: 'item não encontrado' });
  res.status(204).end();
});

// ---------- MATÉRIAS ----------

router.get('/:tema/materias', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM materias WHERE tema = ? ORDER BY id')
    .all(req.tema);
  res.json(
    rows.map((m) => ({
      ...m,
      progress: materiaProgress(m.id),
      subtopicos: db
        .prepare('SELECT * FROM subtopicos WHERE materia_id = ? ORDER BY id')
        .all(m.id),
    }))
  );
});

router.post('/:tema/materias', (req, res) => {
  const { name, notes = '', links = '' } = req.body;
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'name é obrigatório' });
  }
  const info = db
    .prepare('INSERT INTO materias (tema, name, notes, links) VALUES (?, ?, ?, ?)')
    .run(req.tema, String(name).trim(), notes, links);
  res.status(201).json(loadMateria(info.lastInsertRowid, req.tema));
});

router.put('/:tema/materias/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM materias WHERE id = ? AND tema = ?')
    .get(id, req.tema);
  if (!existing) return res.status(404).json({ error: 'matéria não encontrada' });

  const m = { ...existing, ...req.body };
  if (!m.name || !String(m.name).trim()) {
    return res.status(400).json({ error: 'name é obrigatório' });
  }
  db.prepare('UPDATE materias SET name = ?, notes = ?, links = ? WHERE id = ?').run(
    String(m.name).trim(),
    m.notes || '',
    m.links || '',
    id
  );
  res.json(loadMateria(id, req.tema));
});

router.delete('/:tema/materias/:id', (req, res) => {
  const info = db
    .prepare('DELETE FROM materias WHERE id = ? AND tema = ?')
    .run(Number(req.params.id), req.tema);
  if (!info.changes) return res.status(404).json({ error: 'matéria não encontrada' });
  res.status(204).end();
});

// ---------- SUBTÓPICOS (checklist da matéria) ----------

// Garante que a matéria pertence ao tema informado.
function ensureMateria(req, res) {
  const materia = db
    .prepare('SELECT * FROM materias WHERE id = ? AND tema = ?')
    .get(Number(req.params.mid), req.tema);
  if (!materia) {
    res.status(404).json({ error: 'matéria não encontrada' });
    return null;
  }
  return materia;
}

router.post('/:tema/materias/:mid/subtopicos', (req, res) => {
  if (!ensureMateria(req, res)) return;
  const { title } = req.body;
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'title é obrigatório' });
  }
  const info = db
    .prepare('INSERT INTO subtopicos (materia_id, title, done) VALUES (?, ?, 0)')
    .run(Number(req.params.mid), String(title).trim());
  res.status(201).json(
    db.prepare('SELECT * FROM subtopicos WHERE id = ?').get(info.lastInsertRowid)
  );
});

router.put('/:tema/materias/:mid/subtopicos/:id', (req, res) => {
  if (!ensureMateria(req, res)) return;
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM subtopicos WHERE id = ? AND materia_id = ?')
    .get(id, Number(req.params.mid));
  if (!existing) return res.status(404).json({ error: 'subtópico não encontrado' });

  const m = { ...existing, ...req.body };
  db.prepare('UPDATE subtopicos SET title = ?, done = ? WHERE id = ?').run(
    String(m.title || '').trim() || existing.title,
    m.done ? 1 : 0,
    id
  );
  res.json(db.prepare('SELECT * FROM subtopicos WHERE id = ?').get(id));
});

router.delete('/:tema/materias/:mid/subtopicos/:id', (req, res) => {
  if (!ensureMateria(req, res)) return;
  const info = db
    .prepare('DELETE FROM subtopicos WHERE id = ? AND materia_id = ?')
    .run(Number(req.params.id), Number(req.params.mid));
  if (!info.changes) return res.status(404).json({ error: 'subtópico não encontrado' });
  res.status(204).end();
});

// ---------- METAS (objetivos do tema) ----------

router.get('/:tema/metas', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM metas WHERE tema = ? ORDER BY done, id DESC')
    .all(req.tema);
  res.json(rows);
});

router.post('/:tema/metas', (req, res) => {
  const {
    description,
    horizon = 'curto',
    deadline = null,
    metric = '',
    progress = 0,
    done = 0,
    materia_id = null,
  } = req.body;

  if (!description || !String(description).trim()) {
    return res.status(400).json({ error: 'description é obrigatória' });
  }
  if (!HORIZONS.includes(horizon)) {
    return res.status(400).json({ error: `horizon deve ser: ${HORIZONS.join(', ')}` });
  }
  if (deadline && !DATE_RE.test(deadline)) {
    return res.status(400).json({ error: 'deadline deve estar em YYYY-MM-DD' });
  }

  const info = db
    .prepare(
      `INSERT INTO metas (tema, description, horizon, deadline, metric, progress, done, materia_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.tema,
      String(description).trim(),
      horizon,
      deadline || null,
      metric || '',
      clampPercent(progress),
      done ? 1 : 0,
      materia_id ? Number(materia_id) : null
    );
  res.status(201).json(db.prepare('SELECT * FROM metas WHERE id = ?').get(info.lastInsertRowid));
});

router.put('/:tema/metas/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM metas WHERE id = ? AND tema = ?')
    .get(id, req.tema);
  if (!existing) return res.status(404).json({ error: 'meta não encontrada' });

  const m = { ...existing, ...req.body };
  if (!m.description || !String(m.description).trim()) {
    return res.status(400).json({ error: 'description é obrigatória' });
  }
  if (!HORIZONS.includes(m.horizon)) {
    return res.status(400).json({ error: `horizon deve ser: ${HORIZONS.join(', ')}` });
  }
  if (m.deadline && !DATE_RE.test(m.deadline)) {
    return res.status(400).json({ error: 'deadline deve estar em YYYY-MM-DD' });
  }
  // Marcar como concluída leva o progresso a 100%.
  const done = m.done ? 1 : 0;
  const progress = done ? 100 : clampPercent(m.progress);

  db.prepare(
    `UPDATE metas
     SET description = ?, horizon = ?, deadline = ?, metric = ?, progress = ?, done = ?, materia_id = ?
     WHERE id = ?`
  ).run(
    String(m.description).trim(),
    m.horizon,
    m.deadline || null,
    m.metric || '',
    progress,
    done,
    m.materia_id ? Number(m.materia_id) : null,
    id
  );
  res.json(db.prepare('SELECT * FROM metas WHERE id = ?').get(id));
});

router.delete('/:tema/metas/:id', (req, res) => {
  const info = db
    .prepare('DELETE FROM metas WHERE id = ? AND tema = ?')
    .run(Number(req.params.id), req.tema);
  if (!info.changes) return res.status(404).json({ error: 'meta não encontrada' });
  res.status(204).end();
});

// ---------- PROGRESSO DO TEMA ----------
// Combina o progresso das matérias (média dos %) com o das metas, e reaproveita
// o streak/goal já calculados pelo módulo de progresso do dashboard.

router.get('/:tema/progress', (req, res) => {
  res.json(temaProgress(req.tema));
});

function temaProgress(tema) {
  const materias = db.prepare('SELECT id FROM materias WHERE tema = ?').all(tema);
  const materiaPcts = materias.map((m) => materiaProgress(m.id));
  const materiasAvg = materiaPcts.length
    ? Math.round(materiaPcts.reduce((a, b) => a + b, 0) / materiaPcts.length)
    : 0;

  const metas = db.prepare('SELECT progress FROM metas WHERE tema = ?').all(tema);
  const metasAvg = metas.length
    ? Math.round(metas.reduce((a, m) => a + m.progress, 0) / metas.length)
    : 0;

  // Progresso do tema: média das dimensões que existem (matérias e/ou metas).
  const parts = [];
  if (materiaPcts.length) parts.push(materiasAvg);
  if (metas.length) parts.push(metasAvg);
  const percent = parts.length
    ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length)
    : 0;

  const base = progressForCategory(tema); // reaproveita streak + meta de dashboard

  return {
    tema,
    percent,
    materiasAvg,
    metasAvg,
    counts: { materias: materias.length, metas: metas.length },
    streak: base.streak,
    goal: base.goal,
    goalPercent: base.percent,
  };
}

module.exports = { router, temaProgress };
