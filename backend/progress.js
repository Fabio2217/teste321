'use strict';

const { db } = require('./db');

const CATEGORIES = ['fisico', 'programacao', 'ingles'];

// ---- Helpers de data (todas em horário local, formato YYYY-MM-DD) ----

function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayISO() {
  return toISODate(new Date());
}

// Início da semana (segunda-feira) como base.
function startOfWeek(d) {
  const copy = new Date(d);
  const day = (copy.getDay() + 6) % 7; // 0 = segunda
  copy.setDate(copy.getDate() - day);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function startOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

// Retorna [inicioISO, fimISO] inclusivo para o período informado, com base em hoje.
function periodRange(period) {
  const now = new Date();
  const end = todayISO();
  let start;
  if (period === 'daily') {
    start = end;
  } else if (period === 'weekly') {
    start = toISODate(startOfWeek(now));
  } else if (period === 'monthly') {
    start = toISODate(startOfMonth(now));
  } else {
    start = end;
  }
  return { start, end };
}

// ---- Cálculo de progresso ----

// Soma de horas e nº de dias distintos com registro numa categoria/período.
function aggregate(category, start, end) {
  const row = db
    .prepare(
      `SELECT
         COALESCE(SUM(duration), 0)       AS totalMinutes,
         COUNT(DISTINCT date)             AS distinctDays
       FROM entries
       WHERE category = ? AND date >= ? AND date <= ?`
    )
    .get(category, start, end);
  return {
    hours: row.totalMinutes / 60,
    days: row.distinctDays,
  };
}

// Streak = nº de dias consecutivos (terminando hoje ou ontem) com registro.
function computeStreak(category) {
  const rows = db
    .prepare(
      `SELECT DISTINCT date FROM entries
       WHERE category = ? ORDER BY date DESC`
    )
    .all(category);
  const dates = new Set(rows.map((r) => r.date));

  let streak = 0;
  const cursor = new Date();
  // Se ainda não registrou hoje, o streak pode terminar ontem.
  if (!dates.has(toISODate(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (dates.has(toISODate(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function progressForCategory(category) {
  const goal = db
    .prepare(
      `SELECT * FROM goals
       WHERE category = ? AND active = 1
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(category);

  const streak = computeStreak(category);

  if (!goal) {
    return {
      category,
      goal: null,
      value: 0,
      target: 0,
      percent: 0,
      streak,
    };
  }

  const { start, end } = periodRange(goal.period);
  const agg = aggregate(category, start, end);
  const value = goal.metric === 'hours' ? agg.hours : agg.days;
  const percent = goal.target > 0
    ? Math.min(100, Math.round((value / goal.target) * 100))
    : 0;

  return {
    category,
    goal: {
      id: goal.id,
      period: goal.period,
      metric: goal.metric,
      target: goal.target,
      label: goal.label,
    },
    value: Math.round(value * 100) / 100,
    target: goal.target,
    percent,
    streak,
    range: { start, end },
  };
}

// Progresso de todas as categorias + geral (média das três).
function overallProgress() {
  const byCategory = CATEGORIES.map(progressForCategory);
  const overall = Math.round(
    byCategory.reduce((sum, c) => sum + c.percent, 0) / byCategory.length
  );
  return { overall, categories: byCategory };
}

// Resumo do dia e da semana (para o dashboard).
function summary() {
  const day = periodRange('daily');
  const week = periodRange('weekly');

  const build = (range) =>
    CATEGORIES.reduce((acc, cat) => {
      const agg = aggregate(cat, range.start, range.end);
      acc[cat] = { hours: Math.round(agg.hours * 100) / 100, days: agg.days };
      return acc;
    }, {});

  return {
    today: { date: day.end, byCategory: build(day) },
    week: { start: week.start, end: week.end, byCategory: build(week) },
  };
}

module.exports = {
  CATEGORIES,
  todayISO,
  overallProgress,
  progressForCategory,
  summary,
};
