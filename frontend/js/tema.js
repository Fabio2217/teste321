// Lógica da página de tema (/tema/:nome). Reaproveita a API compartilhada.

const CAT_LABEL = { fisico: 'Físico', programacao: 'Programação', ingles: 'Inglês' };
const CAT_ICON = { fisico: '💪', programacao: '💻', ingles: '🗣️' };
const HORIZON_LABEL = { curto: 'Curto prazo', medio: 'Médio prazo', longo: 'Longo prazo' };
const WEEKDAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const STATUS_CYCLE = { pendente: 'feito', feito: 'nao_feito', nao_feito: 'pendente' };
const STATUS_LABEL = { pendente: '⏳ pendente', feito: '✅ feito', nao_feito: '❌ não feito' };

// Tema vem do path /tema/<nome>.
const TEMA = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || 'fisico');

let materiasCache = [];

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

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function toast(msg, isError = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2600);
}

// ---------- Cabeçalho ----------
async function renderHeader() {
  const p = await API.temaProgress(TEMA);
  $('#tema-pct').textContent = `${p.percent}%`;
  $('#tema-bar').style.width = `${p.percent}%`;

  const badges = [
    `🔥 Streak: <b>${p.streak}</b> dia(s)`,
    `📚 ${p.counts.materias} matéria(s) · ${p.materiasAvg}%`,
    `🎯 ${p.counts.metas} meta(s) · ${p.metasAvg}%`,
  ];
  if (p.goal) badges.push(`📊 Meta dashboard: ${p.goalPercent}%`);
  $('#tema-badges').innerHTML = badges.map((b) => `<span class="tema-badge">${b}</span>`).join('');
}

// ---------- Cronograma ----------
async function renderCronograma() {
  const items = await API.listCronograma(TEMA);
  const byDay = Object.fromEntries(WEEKDAYS.map((_, i) => [i, []]));
  items.forEach((it) => byDay[it.weekday].push(it));

  $('#week-grid').innerHTML = WEEKDAYS.map((name, i) => {
    const rows = byDay[i]
      .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
      .map((it) => `
        <li class="crono-item status-${it.status}">
          <div class="crono-info">
            <span class="crono-time">${it.time || '—'}</span>
            <span class="crono-act">${esc(it.activity)}${it.recurring ? '' : ' <span class="crono-once">(uma vez)</span>'}</span>
          </div>
          <div class="crono-actions">
            <button class="btn tiny" data-crono-status="${it.id}" data-status="${it.status}" title="Alternar status">${STATUS_LABEL[it.status]}</button>
            <button class="btn link" data-crono-del="${it.id}">×</button>
          </div>
        </li>`).join('');
    return `
      <div class="week-col">
        <h4>${name}</h4>
        <ul>${rows || '<li class="crono-empty">—</li>'}</ul>
      </div>`;
  }).join('');
}

// ---------- Matérias ----------
async function renderMaterias() {
  materiasCache = await API.listMaterias(TEMA);

  $('#lista-materias').innerHTML = materiasCache.length
    ? materiasCache.map((m) => {
        const subs = m.subtopicos.map((s) => `
          <li class="sub-item ${s.done ? 'done' : ''}">
            <label>
              <input type="checkbox" data-sub-toggle="${s.id}" data-mat="${m.id}" ${s.done ? 'checked' : ''} />
              <span>${esc(s.title)}</span>
            </label>
            <button class="btn link" data-sub-del="${s.id}" data-mat="${m.id}">×</button>
          </li>`).join('');
        const links = (m.links || '').split('\n').map((l) => l.trim()).filter(Boolean);
        const linksHtml = links.length
          ? `<div class="mat-links">${links.map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener">🔗 ${esc(l)}</a>`).join('')}</div>`
          : '';
        return `
          <div class="materia" data-mat-card="${m.id}">
            <div class="mat-top">
              <span class="mat-name">${esc(m.name)}</span>
              <span class="mat-pct">${m.progress}%</span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${m.progress}%"></div></div>
            <ul class="sub-list">${subs || '<li class="sub-empty">Sem subtópicos ainda</li>'}</ul>
            <form class="sub-add" data-sub-form="${m.id}">
              <input type="text" name="title" placeholder="Novo subtópico / checklist…" />
              <button type="submit" class="btn tiny active">+ subtópico</button>
            </form>
            ${m.notes ? `<div class="mat-notes">📝 ${esc(m.notes)}</div>` : ''}
            ${linksHtml}
            <div class="mat-foot">
              <button class="btn link" style="color:var(--primary)" data-mat-edit="${m.id}">editar notas/links</button>
              <button class="btn link" data-mat-del="${m.id}">excluir matéria</button>
            </div>
          </div>`;
      }).join('')
    : '<p class="muted-note">Nenhuma matéria ainda. Adicione a primeira acima.</p>';

  // Atualiza select de vínculo no form de meta.
  const sel = $('#form-meta select[name="materia_id"]');
  const current = sel.value;
  sel.innerHTML = '<option value="">— nenhuma —</option>' +
    materiasCache.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  sel.value = current;
}

// ---------- Metas ----------
async function renderMetas() {
  const metas = await API.listMetas(TEMA);
  const matName = (id) => {
    const m = materiasCache.find((x) => x.id === id);
    return m ? m.name : null;
  };

  $('#lista-metas-tema').innerHTML = metas.length
    ? metas.map((g) => {
        const linked = g.materia_id ? matName(g.materia_id) : null;
        return `
          <div class="meta-item ${g.done ? 'done' : ''}">
            <div class="meta-top">
              <label class="meta-check">
                <input type="checkbox" data-meta-done="${g.id}" ${g.done ? 'checked' : ''} />
                <span class="meta-desc">${esc(g.description)}</span>
              </label>
              <button class="btn link" data-meta-del="${g.id}">×</button>
            </div>
            <div class="meta-tags">
              <span class="tag">${HORIZON_LABEL[g.horizon]}</span>
              ${g.deadline ? `<span class="tag">📅 ${g.deadline.split('-').reverse().join('/')}</span>` : ''}
              ${g.metric ? `<span class="tag">🎯 ${esc(g.metric)}</span>` : ''}
              ${linked ? `<span class="tag">📚 ${esc(linked)}</span>` : ''}
            </div>
            <div class="meta-prog">
              <input type="range" min="0" max="100" value="${g.progress}" data-meta-progress="${g.id}" ${g.done ? 'disabled' : ''} />
              <span class="meta-prog-val">${g.progress}%</span>
            </div>
          </div>`;
      }).join('')
    : '<p class="muted-note">Nenhuma meta definida para este tema.</p>';
}

// ---------- Histórico ----------
async function renderHistorico() {
  const entries = await API.listEntries({ category: TEMA });
  const body = $('#tema-hist-body');
  body.innerHTML = entries.length
    ? entries.map((e) => `
        <tr>
          <td>${e.date.split('-').reverse().join('/')}</td>
          <td>${esc(e.description) || '—'}</td>
          <td>${fmtDuration(e.duration)}</td>
        </tr>`).join('')
    : '<tr><td colspan="3" style="text-align:center;color:var(--muted)">Nenhum registro neste tema ainda</td></tr>';
}

async function refreshAll() {
  try {
    await Promise.all([
      renderHeader(),
      renderCronograma(),
      renderMaterias().then(renderMetas),
      renderHistorico(),
    ]);
  } catch (err) {
    toast(err.message, true);
  }
}

// ---------- Eventos ----------
function initEvents() {
  // Cronograma
  $('#form-cronograma').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    try {
      await API.createCronograma(TEMA, {
        weekday: Number(fd.get('weekday')),
        time: fd.get('time') || '',
        activity: fd.get('activity'),
        recurring: fd.get('recurring') ? 1 : 0,
      });
      ev.target.reset();
      $('#form-cronograma').recurring.checked = true;
      toast('Item adicionado ao cronograma');
      await Promise.all([renderCronograma(), renderHeader()]);
    } catch (err) { toast(err.message, true); }
  });

  // Matéria
  $('#form-materia').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    try {
      await API.createMateria(TEMA, { name: fd.get('name') });
      ev.target.reset();
      toast('Matéria adicionada');
      await Promise.all([renderMaterias().then(renderMetas), renderHeader()]);
    } catch (err) { toast(err.message, true); }
  });

  // Meta
  $('#form-meta').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    try {
      await API.createMeta(TEMA, {
        description: fd.get('description'),
        horizon: fd.get('horizon'),
        deadline: fd.get('deadline') || null,
        metric: fd.get('metric') || '',
        materia_id: fd.get('materia_id') ? Number(fd.get('materia_id')) : null,
      });
      ev.target.reset();
      toast('Meta adicionada');
      await Promise.all([renderMetas(), renderHeader()]);
    } catch (err) { toast(err.message, true); }
  });

  // Submit de subtópico (delegado, pois os forms são dinâmicos).
  document.body.addEventListener('submit', async (ev) => {
    const form = ev.target.closest('[data-sub-form]');
    if (!form) return;
    ev.preventDefault();
    const mid = Number(form.dataset.subForm);
    const title = form.title.value.trim();
    if (!title) return;
    try {
      await API.createSubtopico(TEMA, mid, { title });
      await Promise.all([renderMaterias().then(renderMetas), renderHeader()]);
    } catch (err) { toast(err.message, true); }
  });

  // Cliques delegados (toggles, exclusões, edição).
  document.body.addEventListener('click', onClick);
  // Alterações delegadas (checkboxes de subtópico/meta).
  document.body.addEventListener('change', onChange);
  // Slider de progresso da meta (input contínuo, salva no soltar).
  document.body.addEventListener('input', onSliderInput);
  document.body.addEventListener('change', onSliderCommit);
}

async function onClick(ev) {
  const t = ev.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  try {
    if (d.cronoStatus) {
      const next = STATUS_CYCLE[d.status];
      await API.updateCronograma(TEMA, Number(d.cronoStatus), { status: next });
      await Promise.all([renderCronograma(), renderHeader()]);
    } else if (d.cronoDel) {
      await API.deleteCronograma(TEMA, Number(d.cronoDel));
      await Promise.all([renderCronograma(), renderHeader()]);
    } else if (d.subDel) {
      await API.deleteSubtopico(TEMA, Number(d.mat), Number(d.subDel));
      await Promise.all([renderMaterias().then(renderMetas), renderHeader()]);
    } else if (d.matDel) {
      if (!confirm('Excluir esta matéria e seus subtópicos?')) return;
      await API.deleteMateria(TEMA, Number(d.matDel));
      await Promise.all([renderMaterias().then(renderMetas), renderHeader()]);
    } else if (d.matEdit) {
      await editMateria(Number(d.matEdit));
    } else if (d.metaDel) {
      await API.deleteMeta(TEMA, Number(d.metaDel));
      await Promise.all([renderMetas(), renderHeader()]);
    }
  } catch (err) { toast(err.message, true); }
}

async function onChange(ev) {
  const t = ev.target;
  try {
    if (t.dataset.subToggle) {
      await API.updateSubtopico(TEMA, Number(t.dataset.mat), Number(t.dataset.subToggle), {
        done: t.checked ? 1 : 0,
      });
      await Promise.all([renderMaterias().then(renderMetas), renderHeader()]);
    } else if (t.dataset.metaDone) {
      await API.updateMeta(TEMA, Number(t.dataset.metaDone), { done: t.checked ? 1 : 0 });
      await Promise.all([renderMetas(), renderHeader()]);
    }
  } catch (err) { toast(err.message, true); }
}

// Atualiza o rótulo do slider ao arrastar (sem chamar a API a cada pixel).
function onSliderInput(ev) {
  const t = ev.target;
  if (!t.dataset.metaProgress) return;
  const val = t.parentElement.querySelector('.meta-prog-val');
  if (val) val.textContent = `${t.value}%`;
}

// Persiste o progresso da meta ao soltar o slider.
async function onSliderCommit(ev) {
  const t = ev.target;
  if (!t.dataset.metaProgress) return;
  try {
    await API.updateMeta(TEMA, Number(t.dataset.metaProgress), { progress: Number(t.value) });
    await renderHeader();
  } catch (err) { toast(err.message, true); }
}

async function editMateria(id) {
  const m = materiasCache.find((x) => x.id === id);
  if (!m) return;
  const notes = prompt('Anotações da matéria:', m.notes || '');
  if (notes === null) return;
  const links = prompt('Links de referência (um por linha):', m.links || '');
  if (links === null) return;
  try {
    await API.updateMateria(TEMA, id, { name: m.name, notes, links });
    toast('Matéria atualizada');
    await renderMaterias().then(renderMetas);
  } catch (err) { toast(err.message, true); }
}

// ---------- Início ----------
document.addEventListener('DOMContentLoaded', () => {
  if (!CAT_LABEL[TEMA]) {
    document.body.innerHTML = '<main class="container"><section class="card"><h2>Tema inválido</h2><a href="/" class="btn primary">Voltar ao dashboard</a></section></main>';
    return;
  }
  document.title = `${CAT_LABEL[TEMA]} — Evolução`;
  $('#tema-titulo').textContent = CAT_LABEL[TEMA];
  $('#tema-icone').textContent = CAT_ICON[TEMA];
  $('#tema-header').dataset.cat = TEMA;
  initEvents();
  refreshAll();
});
