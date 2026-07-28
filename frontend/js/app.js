// ---------- Constantes / helpers ----------
const CAT_LABEL = { fisico: 'Físico', programacao: 'Programação', ingles: 'Inglês' };
const PERIOD_LABEL = { daily: 'diária', weekly: 'semanal', monthly: 'mensal' };
const METRIC_LABEL = { days: 'dias', hours: 'h' };

let editingId = null;   // id do registro em edição
let chart = null;
let chartRange = 14;

function $(sel) { return document.querySelector(sel); }

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtDuration(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

function toast(msg, isError = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2600);
}

// ---------- Dashboard: progresso + cards ----------
async function renderDashboard() {
  const [prog, sum] = await Promise.all([API.progress(), API.summary()]);

  // Barra geral
  $('#overall-pct').textContent = `${prog.overall}%`;
  $('#overall-bar').style.width = `${prog.overall}%`;

  // Cards por categoria
  const container = $('#cards-categorias');
  container.innerHTML = prog.categories.map((c) => {
    const st = sum.today.byCategory[c.category];
    const goalTxt = c.goal
      ? `Meta ${PERIOD_LABEL[c.goal.period]}: ${c.value}/${c.target} ${METRIC_LABEL[c.goal.metric]}`
      : 'Sem meta definida';
    return `
      <a class="cat-card" href="/tema/${c.category}" data-cat="${c.category}">
        <div class="cat-top">
          <span class="cat-name">${CAT_LABEL[c.category]} <span class="cat-arrow">→</span></span>
          <span class="cat-pct">${c.percent}%</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${c.percent}%"></div>
        </div>
        <div class="cat-meta">${goalTxt}</div>
        <div class="streak">🔥 Streak: <b>${c.streak}</b> dia(s) · hoje: ${st.hours}h</div>
      </a>`;
  }).join('');
}

// ---------- Metas ----------
async function renderGoals() {
  const goals = await API.listGoals();

  // Lista de metas
  const active = goals.filter((g) => g.active);
  $('#lista-metas').innerHTML = active.length
    ? active.map((g) => `
        <li>
          <span>
            <span class="pill ${g.category}">${CAT_LABEL[g.category]}</span>
            ${g.label ? g.label + ' — ' : ''}${g.target} ${METRIC_LABEL[g.metric]} / ${PERIOD_LABEL[g.period]}
          </span>
          <button class="btn link" data-del-goal="${g.id}">excluir</button>
        </li>`).join('')
    : '<li style="justify-content:center;color:var(--muted)">Nenhuma meta ativa</li>';

  // Preenche o select de meta associada no form de registro
  const sel = $('#form-entry select[name="goal_id"]');
  const current = sel.value;
  sel.innerHTML = '<option value="">— nenhuma —</option>' +
    active.map((g) =>
      `<option value="${g.id}">${CAT_LABEL[g.category]}: ${g.label || (g.target + ' ' + METRIC_LABEL[g.metric])}</option>`
    ).join('');
  sel.value = current;
}

// ---------- Histórico ----------
async function renderHistory() {
  const category = $('#filtro-categoria').value;
  const entries = await API.listEntries(category ? { category } : {});
  const body = $('#hist-body');

  if (!entries.length) {
    body.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--muted)">Nenhum registro ainda</td></tr>';
    return;
  }

  body.innerHTML = entries.map((e) => `
    <tr>
      <td>${e.date.split('-').reverse().join('/')}</td>
      <td><span class="pill ${e.category}">${CAT_LABEL[e.category]}</span></td>
      <td>${e.description || '—'}</td>
      <td>${fmtDuration(e.duration)}</td>
      <td class="hist-actions">
        <button class="btn link" style="color:var(--primary)" data-edit="${e.id}">editar</button>
        <button class="btn link" data-del="${e.id}">excluir</button>
      </td>
    </tr>`).join('');
}

// ---------- Gráfico ----------
async function renderChart() {
  const from = new Date();
  from.setDate(from.getDate() - (chartRange - 1));
  const fromISO = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;

  const entries = await API.listEntries({ from: fromISO });

  // Eixo de datas
  const labels = [];
  const dayKeys = [];
  for (let i = 0; i < chartRange; i++) {
    const d = new Date();
    d.setDate(d.getDate() - (chartRange - 1 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    dayKeys.push(key);
    labels.push(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const cats = ['fisico', 'programacao', 'ingles'];
  const colors = { fisico: '#ff6b6b', programacao: '#4f8cff', ingles: '#34d399' };

  const datasets = cats.map((cat) => {
    const perDay = Object.fromEntries(dayKeys.map((k) => [k, 0]));
    entries.filter((e) => e.category === cat).forEach((e) => {
      if (e.date in perDay) perDay[e.date] += e.duration / 60;
    });
    return {
      label: CAT_LABEL[cat],
      data: dayKeys.map((k) => Math.round(perDay[k] * 100) / 100),
      borderColor: colors[cat],
      backgroundColor: colors[cat] + '33',
      tension: 0.3,
      fill: false,
      pointRadius: 2,
    };
  });

  const ctx = $('#chart-evolucao').getContext('2d');
  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { color: '#e6ebf5' } },
        tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${c.parsed.y}h` } },
      },
      scales: {
        x: { ticks: { color: '#8a97ad' }, grid: { color: '#2c364855' } },
        y: {
          beginAtZero: true,
          title: { display: true, text: 'horas', color: '#8a97ad' },
          ticks: { color: '#8a97ad' },
          grid: { color: '#2c364855' },
        },
      },
    },
  });
}

// ---------- Refresh geral ----------
async function refreshAll() {
  try {
    await Promise.all([renderDashboard(), renderGoals(), renderHistory(), renderChart()]);
  } catch (err) {
    toast(err.message, true);
  }
}

// ---------- Eventos ----------
function initEvents() {
  // Formulário de registro (criar / editar)
  $('#form-entry').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const payload = {
      date: fd.get('date'),
      category: fd.get('category'),
      description: fd.get('description'),
      duration: Number(fd.get('duration')),
      goal_id: fd.get('goal_id') ? Number(fd.get('goal_id')) : null,
    };
    try {
      if (editingId) {
        await API.updateEntry(editingId, payload);
        toast('Registro atualizado');
      } else {
        await API.createEntry(payload);
        toast('Registro adicionado');
      }
      resetEntryForm();
      await refreshAll();
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#entry-cancel').addEventListener('click', resetEntryForm);

  // Formulário de meta
  $('#form-goal').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    try {
      await API.createGoal({
        category: fd.get('category'),
        period: fd.get('period'),
        metric: fd.get('metric'),
        target: Number(fd.get('target')),
        label: fd.get('label') || null,
      });
      toast('Meta salva');
      await refreshAll();
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Filtro de histórico
  $('#filtro-categoria').addEventListener('change', renderHistory);

  // Toggle do gráfico
  document.querySelectorAll('.chart-toggle .btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.chart-toggle .btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      chartRange = Number(btn.dataset.range);
      renderChart();
    });
  });

  // Delegação: editar / excluir registros e metas
  document.body.addEventListener('click', async (ev) => {
    const t = ev.target;
    if (t.dataset.del) {
      if (!confirm('Excluir este registro?')) return;
      try { await API.deleteEntry(t.dataset.del); toast('Registro excluído'); await refreshAll(); }
      catch (err) { toast(err.message, true); }
    } else if (t.dataset.edit) {
      await startEdit(Number(t.dataset.edit));
    } else if (t.dataset.delGoal) {
      if (!confirm('Excluir esta meta?')) return;
      try { await API.deleteGoal(t.dataset.delGoal); toast('Meta excluída'); await refreshAll(); }
      catch (err) { toast(err.message, true); }
    }
  });
}

async function startEdit(id) {
  const entries = await API.listEntries();
  const e = entries.find((x) => x.id === id);
  if (!e) return;
  const form = $('#form-entry');
  form.date.value = e.date;
  form.category.value = e.category;
  form.duration.value = e.duration;
  form.description.value = e.description || '';
  form.goal_id.value = e.goal_id || '';
  editingId = id;
  $('#entry-submit').textContent = 'Salvar alterações';
  $('#entry-cancel').hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function resetEntryForm() {
  const form = $('#form-entry');
  form.reset();
  form.date.value = todayISO();
  editingId = null;
  $('#entry-submit').textContent = 'Adicionar';
  $('#entry-cancel').hidden = true;
}

// ---------- Início ----------
document.addEventListener('DOMContentLoaded', () => {
  $('#form-entry').date.value = todayISO();
  initEvents();
  refreshAll();
});
