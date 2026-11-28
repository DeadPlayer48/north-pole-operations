// North Pole Operations Engine - Frontend Controller

const state = {
  packages: [],
  activeTab: 'dashboard',
};

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok && !data.sql_log) {
    throw new Error(data.error || data.message || `HTTP ${res.status}`);
  }
  return { status: res.status, data };
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------------------------------------------------------------------------
// NAVIGATION TABS
// ---------------------------------------------------------------------------
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    state.activeTab = target;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `tab-${target}`);
    });
  });
});

// ---------------------------------------------------------------------------
// HEALTH & DASHBOARD
// ---------------------------------------------------------------------------
async function checkHealth() {
  const dot = document.getElementById('db-status-dot');
  const text = document.getElementById('db-status-text');
  const banner = document.getElementById('db-error-banner');
  const detail = document.getElementById('db-error-detail');

  try {
    const { data } = await apiFetch('/api/health');
    dot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400';
    text.textContent = `Conectado: ${data.mysql.db} (MySQL ${data.mysql.version})`;
    banner.classList.add('hidden');
    return true;
  } catch (err) {
    dot.className = 'w-2.5 h-2.5 rounded-full bg-red-500';
    text.textContent = 'Sin conexión a MySQL';
    detail.textContent = err.message;
    banner.classList.remove('hidden');
    return false;
  }
}

async function loadDashboard() {
  try {
    const { data } = await apiFetch('/api/dashboard');
    const k = data.kpis;
    document.getElementById('kpi-ninos').textContent = Number(k.total_ninos).toLocaleString();
    document.getElementById('kpi-ninos-sub').textContent =
      `${k.total_nice} Nice · ${k.total_naughty} Naughty · ${k.sin_chimenea} sin chimenea`;

    document.getElementById('kpi-stock').textContent = Number(k.stock_total).toLocaleString();
    document.getElementById('kpi-stock-sub').textContent =
      `${k.total_modelos_regalo} modelos · ${k.total_talleres} talleres · ${k.total_duendes} duendes`;

    document.getElementById('kpi-exitosas').textContent = Number(k.exitosas).toLocaleString();
    document.getElementById('kpi-fallidas').textContent = `${k.fallidas} / ${k.pendientes}`;
    document.getElementById('kpi-pendientes-sub').textContent =
      `${k.fallidas} fallidas · ${k.pendientes} pendientes en ruta`;

    // Barras de estado
    const totalEntregas = Math.max(Number(k.total_entregas), 1);
    const colors = {
      'Entregado en Chimenea': 'bg-emerald-500',
      'Cargado en Trineo': 'bg-sky-500',
      'En Taller': 'bg-indigo-500',
      'Fallido por Alarma o Mascota': 'bg-rose-500',
      Reintento: 'bg-amber-500',
    };
    document.getElementById('estado-bars').innerHTML = data.porEstado
      .map((row) => {
        const pct = ((row.cantidad / totalEntregas) * 100).toFixed(1);
        const color = colors[row.estado_paquete] || 'bg-slate-500';
        return `
          <div>
            <div class="flex justify-between text-xs mb-1">
              <span class="text-slate-200">${escapeHtml(row.estado_paquete)}</span>
              <span class="text-slate-400 font-mono">${row.cantidad} (${pct}%)</span>
            </div>
            <div class="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
              <div class="h-full ${color} rounded-full" style="width: ${pct}%"></div>
            </div>
          </div>`;
      })
      .join('');

    // Tabla de sectores
    document.getElementById('sector-table-body').innerHTML = data.porSector
      .map((s) => {
        const badge =
          s.clasificacion === 'Requiere Impulso de Rudolf'
            ? 'bg-red-500/20 text-red-300 border-red-500/30'
            : s.clasificacion === 'Carga Pesada'
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
        return `
          <tr>
            <td class="py-2.5 pr-3 text-slate-200 font-medium">${escapeHtml(s.sector_trineo)}</td>
            <td class="py-2.5 px-3 font-mono text-slate-300">${s.paquetes}</td>
            <td class="py-2.5 px-3 font-mono text-slate-300">${s.peso_kg}</td>
            <td class="py-2.5 pl-3">
              <span class="px-2 py-0.5 rounded-full border text-[11px] ${badge}">${escapeHtml(s.clasificacion)}</span>
            </td>
          </tr>`;
      })
      .join('');
  } catch (err) {
    console.error('Dashboard error:', err);
  }
}

// ---------------------------------------------------------------------------
// CRUD EN CALIENTE (NIÑOS & REGALOS)
// ---------------------------------------------------------------------------
function showCrudFeedback(msg, isError = false) {
  const el = document.getElementById('crud-feedback');
  el.textContent = msg;
  el.className = `mt-3 p-3 rounded-xl text-xs border ${
    isError
      ? 'bg-red-950/60 border-red-500/40 text-red-200'
      : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
  }`;
  el.classList.remove('hidden');
}

async function loadNinos() {
  const search = document.getElementById('nino-search').value;
  const comp = document.getElementById('nino-filter-comp').value;
  try {
    const { data } = await apiFetch(
      `/api/ninos?search=${encodeURIComponent(search)}&comportamiento=${encodeURIComponent(comp)}&limit=40`
    );
    document.getElementById('ninos-table-body').innerHTML = data.data
      .map((n) => {
        const compBadge =
          n.comportamiento === 'Nice'
            ? 'bg-emerald-500/20 text-emerald-300'
            : 'bg-rose-500/20 text-rose-300';
        return `
          <tr class="hover:bg-slate-800/40">
            <td class="py-2 pr-2 font-mono text-slate-400">#${n.nino_id}</td>
            <td class="py-2 px-2">
              <div class="text-white font-medium">${escapeHtml(n.nombre_limpio)}</div>
              <div class="text-[10px] text-slate-500 font-mono">raw: "${escapeHtml(n.nombre_completo)}"</div>
            </td>
            <td class="py-2 px-2 text-slate-300">${escapeHtml(n.ciudad)}, ${escapeHtml(n.pais)}</td>
            <td class="py-2 px-2 font-mono text-[11px] text-slate-400">
              ${n.coordenadas_gps ? escapeHtml(n.coordenadas_gps) : '<span class="text-amber-300">Entrega por Ventana</span>'}
            </td>
            <td class="py-2 px-2">
              <span class="px-2 py-0.5 rounded-full text-[11px] ${compBadge}">${escapeHtml(n.comportamiento)} (${n.prioridad_comportamiento})</span>
            </td>
            <td class="py-2 pl-2 text-right space-x-1 whitespace-nowrap">
              <button onclick='editNino(${JSON.stringify(n).replace(/'/g, "&#39;")})' class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300">Editar</button>
              <button onclick="deleteNino(${n.nino_id})" class="px-2 py-1 rounded bg-slate-800 hover:bg-red-900/70 text-rose-300">Eliminar</button>
            </td>
          </tr>`;
      })
      .join('');
  } catch (err) {
    console.error(err);
  }
}

window.editNino = function (n) {
  document.getElementById('nino-id').value = n.nino_id;
  document.getElementById('nino-nombre').value = n.nombre_completo;
  document.getElementById('nino-pais').value = n.pais;
  document.getElementById('nino-ciudad').value = n.ciudad;
  document.getElementById('nino-tz').value = n.zona_horaria;
  document.getElementById('nino-gps').value = n.coordenadas_gps || '';
  document.getElementById('nino-comp').value = n.comportamiento;
  document.getElementById('nino-prio').value = n.prioridad_comportamiento;
  document.getElementById('nino-form-title').textContent = `Editando Niño #${n.nino_id}`;
};

window.deleteNino = async function (id) {
  try {
    await apiFetch(`/api/ninos/${id}`, { method: 'DELETE' });
    showCrudFeedback(`Niño #${id} eliminado correctamente.`);
    loadNinos();
    loadDashboard();
  } catch (err) {
    showCrudFeedback(err.message, true);
  }
};

document.getElementById('btn-nino-reset').addEventListener('click', () => {
  document.getElementById('nino-form').reset();
  document.getElementById('nino-id').value = '';
  document.getElementById('nino-form-title').textContent = 'Registrar / Editar Niño';
});

document.getElementById('nino-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('nino-id').value;
  const payload = {
    nombre_completo: document.getElementById('nino-nombre').value,
    pais: document.getElementById('nino-pais').value,
    ciudad: document.getElementById('nino-ciudad').value,
    zona_horaria: document.getElementById('nino-tz').value,
    coordenadas_gps: document.getElementById('nino-gps').value,
    comportamiento: document.getElementById('nino-comp').value,
    prioridad_comportamiento: Number(document.getElementById('nino-prio').value),
  };

  try {
    if (id) {
      await apiFetch(`/api/ninos/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      showCrudFeedback(`Niño #${id} actualizado en MySQL.`);
    } else {
      const { data } = await apiFetch('/api/ninos', { method: 'POST', body: JSON.stringify(payload) });
      showCrudFeedback(`Nuevo niño creado con nino_id=${data.nino_id}.`);
    }
    document.getElementById('btn-nino-reset').click();
    loadNinos();
    loadDashboard();
  } catch (err) {
    showCrudFeedback(err.message, true);
  }
});

document.getElementById('btn-nino-search').addEventListener('click', loadNinos);

async function loadRegalos() {
  const search = document.getElementById('regalo-search').value;
  try {
    const { data } = await apiFetch(`/api/regalos?search=${encodeURIComponent(search)}&limit=35`);
    document.getElementById('regalos-table-body').innerHTML = data.data
      .map(
        (r) => `
        <tr class="hover:bg-slate-800/40">
          <td class="py-2 pr-2 font-mono text-slate-400">#${r.regalo_id}</td>
          <td class="py-2 px-2 text-white font-medium">${escapeHtml(r.nombre_juguete)}</td>
          <td class="py-2 px-2 text-slate-300">${escapeHtml(r.categoria)}</td>
          <td class="py-2 px-2 text-slate-400">${escapeHtml(r.nombre_taller)}</td>
          <td class="py-2 px-2">
            <input id="stock-${r.regalo_id}" type="number" min="0" value="${r.stock_disponible}" class="w-20 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300 font-mono" />
          </td>
          <td class="py-2 px-2">
            <select id="empaque-${r.regalo_id}" class="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white">
              <option ${r.estado_empaque === 'Pendiente' ? 'selected' : ''}>Pendiente</option>
              <option ${r.estado_empaque === 'Empacado' ? 'selected' : ''}>Empacado</option>
              <option ${r.estado_empaque === 'Controlado' ? 'selected' : ''}>Controlado</option>
            </select>
          </td>
          <td class="py-2 pl-2 text-right">
            <button onclick="saveRegalo(${r.regalo_id})" class="px-2.5 py-1 rounded bg-emerald-700/70 hover:bg-emerald-600 text-white">Guardar</button>
          </td>
        </tr>`
      )
      .join('');
  } catch (err) {
    console.error(err);
  }
}

window.saveRegalo = async function (id) {
  const stock = document.getElementById(`stock-${id}`).value;
  const empaque = document.getElementById(`empaque-${id}`).value;
  try {
    await apiFetch(`/api/regalos/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ stock_disponible: Number(stock), estado_empaque: empaque }),
    });
    showCrudFeedback(`Stock y empaque del regalo #${id} actualizados.`);
    loadDashboard();
    loadPackages();
  } catch (err) {
    showCrudFeedback(err.message, true);
  }
};

document.getElementById('btn-regalo-search').addEventListener('click', loadRegalos);

// ---------------------------------------------------------------------------
// SIMULADOR DE ENTREGAS ACID
// ---------------------------------------------------------------------------
async function loadPackages(keepSelectedId = null) {
  try {
    const { data } = await apiFetch('/api/simulator/packages');
    state.packages = data.data;
    const select = document.getElementById('sim-package-select');
    const prev = keepSelectedId || select.value;

    select.innerHTML = state.packages
      .map(
        (p) =>
          `<option value="${p.carga_id}">[Carga #${p.carga_id}] ${escapeHtml(p.estado_paquete)} · ${escapeHtml(p.nombre_nino)} (${escapeHtml(p.ciudad)}) — ${escapeHtml(p.nombre_juguete)} [Stock: ${p.stock_disponible}]</option>`
      )
      .join('');

    if (prev && state.packages.some((p) => String(p.carga_id) === String(prev))) {
      select.value = prev;
    }
    renderSelectedPackageCard();
  } catch (err) {
    console.error(err);
  }
}

function renderSelectedPackageCard() {
  const id = Number(document.getElementById('sim-package-select').value);
  const pkg = state.packages.find((p) => p.carga_id === id);
  const card = document.getElementById('sim-package-card');
  if (!pkg) {
    card.innerHTML = '<div class="text-slate-400">No hay paquetes disponibles.</div>';
    return;
  }
  const badge =
    pkg.estado_paquete === 'Entregado en Chimenea'
      ? 'text-emerald-300'
      : pkg.estado_paquete === 'Fallido por Alarma o Mascota'
      ? 'text-rose-300'
      : 'text-sky-300';

  card.innerHTML = `
    <div class="flex justify-between">
      <span class="text-slate-400">Niño / Destino:</span>
      <span class="text-white font-medium">${escapeHtml(pkg.nombre_nino)} (${escapeHtml(pkg.ciudad)}, ${escapeHtml(pkg.pais)})</span>
    </div>
    <div class="flex justify-between">
      <span class="text-slate-400">Regalo (#${pkg.regalo_id}):</span>
      <span class="text-amber-300 font-medium">${escapeHtml(pkg.nombre_juguete)}</span>
    </div>
    <div class="flex justify-between">
      <span class="text-slate-400">Stock Actual en Bodega:</span>
      <span class="font-mono text-white font-bold">${pkg.stock_disponible} unidades</span>
    </div>
    <div class="flex justify-between">
      <span class="text-slate-400">Estado Actual:</span>
      <span class="font-semibold ${badge}">${escapeHtml(pkg.estado_paquete)}</span>
    </div>
    <div class="text-[11px] text-slate-400 pt-1 border-t border-slate-800">
      Obs: ${escapeHtml(pkg.observaciones || 'Ninguna (NULL)')}
    </div>
  `;
}

document.getElementById('sim-package-select').addEventListener('change', renderSelectedPackageCard);

document.getElementById('btn-run-acid').addEventListener('click', async () => {
  const cargaId = Number(document.getElementById('sim-package-select').value);
  const despertoMascota = document.getElementById('sim-mascota-toggle').checked;
  const banner = document.getElementById('sim-result-banner');
  const logBox = document.getElementById('sim-sql-log');

  try {
    const { data } = await apiFetch('/api/simulator/deliver', {
      method: 'POST',
      body: JSON.stringify({ carga_id: cargaId, desperto_mascota: despertoMascota }),
    });

    if (data.outcome === 'COMMITTED') {
      banner.className = 'p-3.5 rounded-xl text-xs bg-emerald-950/60 border border-emerald-500/40 text-emerald-200';
    } else if (data.outcome === 'ROLLED_BACK_TO_SAVEPOINT') {
      banner.className = 'p-3.5 rounded-xl text-xs bg-amber-950/60 border border-amber-500/40 text-amber-200';
    } else {
      banner.className = 'p-3.5 rounded-xl text-xs bg-red-950/70 border border-red-500/40 text-red-200';
    }
    banner.textContent = data.message;
    banner.classList.remove('hidden');

    const statusColors = {
      info: 'border-sky-500/40 text-sky-200',
      warning: 'border-amber-500/40 text-amber-200',
      success: 'border-emerald-500/40 text-emerald-200',
      error: 'border-red-500/50 text-red-200',
    };

    logBox.innerHTML = (data.sql_log || [])
      .map(
        (entry) => `
        <div class="p-2.5 rounded-lg bg-slate-900/90 border-l-4 ${statusColors[entry.status] || statusColors.info}">
          <div class="flex justify-between text-[10px] text-slate-400 mb-1">
            <span>PASO #${entry.step}</span>
            <span>${entry.timestamp}</span>
          </div>
          <div class="font-mono text-[11px] text-white break-all">${escapeHtml(entry.sql)}</div>
          <div class="text-[11px] opacity-85 mt-1">${escapeHtml(entry.detail)}</div>
        </div>`
      )
      .join('');

    await loadPackages(cargaId);
    loadDashboard();
    loadRegalos();
  } catch (err) {
    banner.className = 'p-3.5 rounded-xl text-xs bg-red-950/70 border border-red-500/40 text-red-200';
    banner.textContent = err.message;
    banner.classList.remove('hidden');
  }
});

document.getElementById('btn-requeue-acid').addEventListener('click', async () => {
  const cargaId = Number(document.getElementById('sim-package-select').value);
  const banner = document.getElementById('sim-result-banner');
  try {
    await apiFetch('/api/simulator/requeue', {
      method: 'POST',
      body: JSON.stringify({ carga_id: cargaId }),
    });
    banner.className = 'p-3.5 rounded-xl text-xs bg-sky-950/60 border border-sky-500/40 text-sky-200';
    banner.textContent = `Paquete #${cargaId} pasado a estado 'Reintento' para nueva ejecución.`;
    banner.classList.remove('hidden');
    await loadPackages(cargaId);
    loadDashboard();
  } catch (err) {
    banner.className = 'p-3.5 rounded-xl text-xs bg-red-950/70 border border-red-500/40 text-red-200';
    banner.textContent = err.message;
    banner.classList.remove('hidden');
  }
});

// ---------------------------------------------------------------------------
// ALERTA DE EMERGENCIA DE SANTA
// ---------------------------------------------------------------------------
async function loadEmergencyFilters() {
  try {
    const { data } = await apiFetch('/api/emergency/filters');
    const zonaSel = document.getElementById('emg-zona');
    const paisSel = document.getElementById('emg-pais');

    zonaSel.innerHTML =
      '<option value="">Todas las zonas</option>' +
      data.zonas_horarias.map((z) => `<option value="${escapeHtml(z)}">${escapeHtml(z)}</option>`).join('');

    paisSel.innerHTML =
      '<option value="">Todos los países</option>' +
      data.paises.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('');
  } catch (err) {
    console.error(err);
  }
}

document.getElementById('emg-prio').addEventListener('input', (e) => {
  document.getElementById('emg-prio-val').textContent = e.target.value;
});

async function runEmergencyAlert() {
  const zona = document.getElementById('emg-zona').value;
  const pais = document.getElementById('emg-pais').value;
  const prio = document.getElementById('emg-prio').value;

  try {
    const { data } = await apiFetch(
      `/api/emergency/alert?zona_horaria=${encodeURIComponent(zona)}&pais=${encodeURIComponent(pais)}&min_prioridad=${encodeURIComponent(prio)}`
    );

    document.getElementById('emg-top-cities').innerHTML =
      data.top_cities.length === 0
        ? '<div class="col-span-full text-xs text-slate-400">No hay entregas pendientes para los filtros seleccionados.</div>'
        : data.top_cities
            .map(
              (c, idx) => `
          <div class="glass-card rounded-2xl p-4 border-t-2 border-red-500">
            <div class="text-[11px] text-amber-300 font-semibold">TOP #${idx + 1}</div>
            <div class="text-base font-bold text-white mt-0.5">${escapeHtml(c.ciudad)}</div>
            <div class="text-xs text-slate-400">${escapeHtml(c.pais)}</div>
            <div class="mt-2 flex items-baseline justify-between">
              <span class="text-2xl font-bold text-rose-400">${c.total_pendientes_ciudad}</span>
              <span class="text-[11px] text-slate-400">Máx. Prio: ${c.max_prioridad_ciudad}</span>
            </div>
          </div>`
            )
            .join('');

    document.getElementById('emg-table-body').innerHTML = data.rows
      .map(
        (r) => `
        <tr class="hover:bg-slate-800/40">
          <td class="py-2 pr-2 font-medium text-white">${escapeHtml(r.ciudad)} <span class="text-slate-400">(${escapeHtml(r.pais)})</span></td>
          <td class="py-2 px-2 font-mono text-amber-300">${r.prioridad_comportamiento}</td>
          <td class="py-2 px-2 text-slate-200">${escapeHtml(r.nombre_regalo)}</td>
          <td class="py-2 px-2 text-sky-300">${escapeHtml(r.taller_origen)}</td>
          <td class="py-2 pl-2 text-emerald-300">${escapeHtml(r.observaciones)}</td>
        </tr>`
      )
      .join('');

    document.getElementById('emg-sql-box').textContent = data.sql_executed;
  } catch (err) {
    console.error(err);
  }
}

document.getElementById('btn-run-emergency').addEventListener('click', runEmergencyAlert);

// ---------------------------------------------------------------------------
// CONSULTAS DE SANTA (03_queries_santa.sql)
// ---------------------------------------------------------------------------
document.querySelectorAll('.q-btn').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const key = btn.dataset.q;
    try {
      const { data } = await apiFetch(`/api/queries/${key}`);
      document.getElementById('q-title').textContent = data.title;
      const sqlEl = document.getElementById('q-sql');
      sqlEl.textContent = data.sql;
      sqlEl.classList.remove('hidden');

      const table = document.getElementById('q-table');
      if (!data.rows || data.rows.length === 0) {
        table.innerHTML = '<tr><td class="py-4 text-slate-400">Sin resultados.</td></tr>';
        return;
      }
      const cols = Object.keys(data.rows[0]);
      table.innerHTML = `
        <thead class="text-slate-400 border-b border-slate-700 sticky top-0 bg-[#101b2d]">
          <tr>${cols.map((c) => `<th class="py-2 px-2">${escapeHtml(c)}</th>`).join('')}</tr>
        </thead>
        <tbody class="divide-y divide-slate-800">
          ${data.rows
            .map(
              (row) =>
                `<tr class="hover:bg-slate-800/40">${cols
                  .map((c) => `<td class="py-2 px-2 text-slate-200">${escapeHtml(row[c])}</td>`)
                  .join('')}</tr>`
            )
            .join('')}
        </tbody>`;
    } catch (err) {
      document.getElementById('q-title').textContent = `Error: ${err.message}`;
    }
  });
});

// ---------------------------------------------------------------------------
// INIT
// ---------------------------------------------------------------------------
async function init() {
  const connected = await checkHealth();
  if (connected) {
    await Promise.all([
      loadDashboard(),
      loadNinos(),
      loadRegalos(),
      loadPackages(),
      loadEmergencyFilters(),
    ]);
    await runEmergencyAlert();
  }
}

document.getElementById('btn-refresh-all').addEventListener('click', init);
init();
