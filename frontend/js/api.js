// Camada de acesso à API REST. Mesma origem do servidor Express.
const API = (() => {
  const base = '';

  async function req(method, url, body) {
    const opts = { method, headers: {} };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(base + url, opts);
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.error || (data.errors && data.errors.join('; ')) || `Erro ${res.status}`;
      throw new Error(msg);
    }
    return data;
  }

  return {
    // Entries
    listEntries: (params = {}) => {
      const q = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v)
      ).toString();
      return req('GET', `/entries${q ? '?' + q : ''}`);
    },
    createEntry: (e) => req('POST', '/entries', e),
    updateEntry: (id, e) => req('PUT', `/entries/${id}`, e),
    deleteEntry: (id) => req('DELETE', `/entries/${id}`),

    // Goals
    listGoals: () => req('GET', '/goals'),
    createGoal: (g) => req('POST', '/goals', g),
    deleteGoal: (id) => req('DELETE', `/goals/${id}`),

    // Dashboard
    progress: () => req('GET', '/progress'),
    summary: () => req('GET', '/summary'),

    // ---- Páginas por tema ----
    temaProgress: (tema) => req('GET', `/temas/${tema}/progress`),

    // Cronograma
    listCronograma: (tema) => req('GET', `/temas/${tema}/cronograma`),
    createCronograma: (tema, item) => req('POST', `/temas/${tema}/cronograma`, item),
    updateCronograma: (tema, id, item) => req('PUT', `/temas/${tema}/cronograma/${id}`, item),
    deleteCronograma: (tema, id) => req('DELETE', `/temas/${tema}/cronograma/${id}`),

    // Matérias + subtópicos
    listMaterias: (tema) => req('GET', `/temas/${tema}/materias`),
    createMateria: (tema, m) => req('POST', `/temas/${tema}/materias`, m),
    updateMateria: (tema, id, m) => req('PUT', `/temas/${tema}/materias/${id}`, m),
    deleteMateria: (tema, id) => req('DELETE', `/temas/${tema}/materias/${id}`),
    createSubtopico: (tema, mid, s) => req('POST', `/temas/${tema}/materias/${mid}/subtopicos`, s),
    updateSubtopico: (tema, mid, id, s) => req('PUT', `/temas/${tema}/materias/${mid}/subtopicos/${id}`, s),
    deleteSubtopico: (tema, mid, id) => req('DELETE', `/temas/${tema}/materias/${mid}/subtopicos/${id}`),

    // Metas do tema
    listMetas: (tema) => req('GET', `/temas/${tema}/metas`),
    createMeta: (tema, m) => req('POST', `/temas/${tema}/metas`, m),
    updateMeta: (tema, id, m) => req('PUT', `/temas/${tema}/metas/${id}`, m),
    deleteMeta: (tema, id) => req('DELETE', `/temas/${tema}/metas/${id}`),
  };
})();
