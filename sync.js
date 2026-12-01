
/* Running Coach V9.1: cloud sync plus pending post-run reviews in Cloudflare D1.
   Strava access/refresh tokens and conversations NEVER leave this device.
   No silent first migration; Cloud revisions protect against stale writes. */
(function () {
  'use strict';
  const app = window.__rca;
  if (!app) return;

  const META_KEY = 'rca_cloud_v81';
  const sharedKeys = [
    'v','profile','goal','goals','weights','workouts',
    'extras','unavailable','runs','notes',
    'weeklyDecisions','intervals'
  ];
  const esc = s => String(s ?? '').replace(
    /[&<>"']/g,
    c => ({
      '&':'&amp;',
      '<':'&lt;',
      '>':'&gt;',
      '"':'&quot;',
      "'":'&#39;'
    }[c])
  );
  const clone = o => JSON.parse(JSON.stringify(o));
  const get = () => app.getSharedState();
  const hash = () => JSON.stringify(get());

  let meta;
  try {
    meta = JSON.parse(localStorage.getItem(META_KEY)) || {};
  } catch (_) {
    meta = {};
  }
  meta = {linked:false,revision:0,ack:'',...meta};

  let status = meta.linked ? 'loading' : 'checking';
  let message = '';
  let remote = null;
  let importing = null;
  let busy = false;
  let silent = false;
  let timer = null;

  const BACKUP_KEY = 'rca_conflict_backups_v84';
  const emptyBackups = () => ({
    local:false,
    cloud:false,
    cloudRevision:0,
    localHash:''
  });
  let conflictBackups = emptyBackups();

  try {
    const cached = JSON.parse(
      sessionStorage.getItem(BACKUP_KEY) || 'null'
    );
    if (cached && typeof cached === 'object') {
      conflictBackups = {...emptyBackups(),...cached};
    }
  } catch (_) {}

  function persistBackups() {
    try {
      sessionStorage.setItem(
        BACKUP_KEY,
        JSON.stringify(conflictBackups)
      );
    } catch (_) {}
  }

  function clearBackups() {
    conflictBackups = emptyBackups();
    persistBackups();
  }

  function validateBackups(revision) {
    if (
      conflictBackups.local &&
      conflictBackups.localHash !== hash()
    ) {
      conflictBackups.local = false;
      conflictBackups.localHash = '';
    }

    if (
      conflictBackups.cloud &&
      conflictBackups.cloudRevision !== revision
    ) {
      conflictBackups.cloud = false;
      conflictBackups.cloudRevision = 0;
    }
    persistBackups();
  }

  function persist() {
    try {
      localStorage.setItem(META_KEY,JSON.stringify(meta));
    } catch (_) {}
  }

  function refresh() {
    app.render();
  }

  const isDirty = () =>
    !!meta.linked && meta.ack !== hash();

  function toShared(s) {
    if (
      !s ||
      s.v !== 1 ||
      !s.profile ||
      !s.goal ||
      !Array.isArray(s.runs) ||
      !Array.isArray(s.workouts)
    ) {
      throw new Error(
        'Esta copia no tiene el formato de Running Coach.'
      );
    }

    const o = {};
    for (const k of sharedKeys) {
      if (k === 'v') o[k] = 1;
      else if (s[k] != null) o[k] = clone(s[k]);
    }

    o.goals = Array.isArray(o.goals)
      ? o.goals
      : [clone(o.goal)];
    o.weights = Array.isArray(o.weights)
      ? o.weights
      : [];
    o.extras = Array.isArray(o.extras)
      ? o.extras
      : [];
    o.unavailable = Array.isArray(o.unavailable)
      ? o.unavailable
      : [];
    o.notes = Array.isArray(o.notes)
      ? o.notes
      : [];
    o.weeklyDecisions = o.weeklyDecisions || {};
    o.intervals = o.intervals || {sent:{}};
    o.intervals.sent = o.intervals.sent || {};
    return o;
  }

  function merge(aRaw,bRaw) {
    const a = toShared(aRaw);
    const b = toShared(bRaw);
    const out = clone(a);

    const report = {
      runsAdded:0,
      runsCombined:0,
      completedAdded:0,
      manualAdded:0,
      linksRestored:0,
      linksRejected:0,
      weightsAdded:0,
      weightsConflicted:0,
      otherActivitiesAdded:0,
      plansIgnored:0
    };

    const idMap = new Map();
    const matches = (x,r) =>
      (
        r.stravaId != null &&
        x.stravaId != null &&
        String(r.stravaId) === String(x.stravaId)
      ) ||
      (r.id && x.id === r.id) ||
      (
        r.stravaId == null &&
        x.stravaId == null &&
        r.start &&
        x.start &&
        Math.abs(
          Date.parse(r.start) - Date.parse(x.start)
        ) < 120000 &&
        r.distanceM > 0 &&
        Math.abs(
          (x.distanceM || 0) - r.distanceM
        ) / r.distanceM < .05
      );

    for (const r of b.runs) {
      const existing = out.runs.find(x => matches(x,r));

      if (existing) {
        if (r.id) idMap.set(r.id,existing.id);
        if (!existing.feeling && r.feeling) {
          existing.feeling = clone(r.feeling);
        }
        if (!existing.evaluation && r.evaluation) {
          existing.evaluation = clone(r.evaluation);
        }
        if (
          (existing.splits || []).length <
          (r.splits || []).length
        ) {
          existing.splits = clone(r.splits);
        }
        report.runsCombined++;
      } else {
        out.runs.push(clone(r));
        if (r.id) idMap.set(r.id,r.id);
        report.runsAdded++;
      }
    }

    const runById = new Map(
      out.runs.map(r => [r.id,r])
    );
    const completedByRun = runId =>
      out.workouts.find(
        w =>
          w.status === 'completed' &&
          w.runId === runId
      );
    const primaryPlannedDates = new Set(
      a.workouts
        .filter(w => w.status === 'planned')
        .map(w => w.date)
    );
    const runLinks = new Map();

    for (const w of out.workouts) {
      if (w.status === 'completed' && w.runId) {
        runLinks.set(w.runId,w.id);
      }
    }

    for (const w of b.workouts) {
      if (out.workouts.some(x => x.id === w.id)) continue;

      const copy = clone(w);
      if (copy.runId) {
        copy.runId =
          idMap.get(copy.runId) || copy.runId;
      }

      if (w.status === 'completed') {
        const run =
          copy.runId && runById.get(copy.runId);

        if (!run) {
          report.linksRejected++;
          continue;
        }

        if (
          copy.date !== run.date &&
          primaryPlannedDates.has(copy.date)
        ) {
          report.linksRejected++;
          continue;
        }

        if (completedByRun(copy.runId)) continue;

        if (
          out.workouts.some(
            x =>
              x.status === 'completed' &&
              x.date === copy.date &&
              x.kind === copy.kind &&
              x.title === copy.title
          )
        ) continue;

        out.workouts.push(copy);
        runLinks.set(copy.runId,copy.id);
        report.completedAdded++;

      } else if (
        w.status === 'planned' &&
        w.manual &&
        !out.workouts.some(
          x =>
            x.status === 'planned' &&
            x.date === w.date
        )
      ) {
        out.workouts.push(copy);
        report.manualAdded++;

      } else if (w.status === 'planned') {
        report.plansIgnored++;
      }
    }

    const wkById = new Map(
      out.workouts.map(w => [w.id,w])
    );

    for (const r of out.runs) {
      const linked =
        r.workoutId && wkById.get(r.workoutId);

      if (
        linked &&
        linked.status === 'completed' &&
        linked.runId === r.id
      ) {
        r.planProcessed = true;
        continue;
      }

      const completedId = runLinks.get(r.id);

      if (completedId) {
        const w = wkById.get(completedId);

        if (r.workoutId !== completedId) {
          report.linksRestored++;
        }

        r.workoutId = completedId;

        if (
          !r.planned ||
          !wkById.has(r.planned.id)
        ) {
          const duration = items =>
            items.reduce(
              (n,x) =>
                n + (
                  x.t === 'r'
                    ? Number(x.reps || 0) *
                      duration(x.items || [])
                    : Number(x.min || 0)
                ),
              0
            );

          const distance = items =>
            items.reduce(
              (n,x) =>
                n + (
                  x.t === 'r'
                    ? Number(x.reps || 0) *
                      distance(x.items || [])
                    : Number(x.min || 0) *
                      Number(x.kmh || 0) / 60
                ),
              0
            );

          const durationS = Math.round(
            duration(w.items || []) * 60
          );
          const distanceM =
            distance(w.items || []) * 1000;

          r.planned = {
            id:w.id,
            title:w.title,
            kind:w.kind,
            date:w.date,
            durationS,
            distanceM,
            paceSec:distanceM > 0
              ? durationS / (distanceM / 1000)
              : null
          };
        }

      } else if (!linked) {
        r.workoutId = null;

        if (
          r.planned &&
          !wkById.has(r.planned.id)
        ) {
          delete r.planned;
        }
      }

      r.planProcessed = true;
    }

    for (const w of b.weights) {
      const existing = out.weights.find(
        x => x.date === w.date
      );

      if (!existing) {
        out.weights.push(clone(w));
        report.weightsAdded++;
      } else if (existing.kg !== w.kg) {
        report.weightsConflicted++;
      }
    }

    for (const e of b.extras) {
      const exists = out.extras.some(
        x =>
          (
            e.stravaId &&
            x.stravaId &&
            String(e.stravaId) === String(x.stravaId)
          ) ||
          (e.id && x.id === e.id) ||
          (
            e.date === x.date &&
            e.title === x.title &&
            e.auto === x.auto
          )
      );

      if (!exists) {
        out.extras.push(clone(e));
        report.otherActivitiesAdded++;
      }
    }

    out.unavailable = [
      ...new Set([
        ...(a.unavailable || []),
        ...(b.unavailable || [])
      ])
    ].sort();

    const goalIds = new Set(
      out.goals.map(g => g.id)
    );

    for (const g of b.goals) {
      if (
        !goalIds.has(g.id) &&
        g.status !== 'active'
      ) {
        out.goals.push(clone(g));
        goalIds.add(g.id);
      }
    }

    out.weeklyDecisions = {
      ...b.weeklyDecisions,
      ...a.weeklyDecisions
    };

    out.intervals = {
      sent:{
        ...(b.intervals?.sent || {}),
        ...(a.intervals?.sent || {})
      }
    };

    out.goal = clone(a.goal);
    const primaryGoal = out.goals.find(
      g => g.id === out.goal.id
    );

    if (primaryGoal) {
      Object.assign(primaryGoal,out.goal);
    } else {
      out.goals.push(clone(out.goal));
    }

    return {state:out,report};
  }

  async function request(method,body) {
    if (
      !app.S.strava.worker ||
      !app.S.strava.tokens
    ) {
      throw new Error(
        'Conecta Strava en este dispositivo antes de usar la nube.'
      );
    }

    const token = await app.ensureStravaToken();
    const r = await fetch(
      app.workerBase() + '/state',
      {
        method,
        cache:'no-store',
        headers:{
          Authorization:'Bearer ' + token,
          ...(body
            ? {'Content-Type':'application/json'}
            : {})
        },
        ...(body
          ? {body:JSON.stringify(body)}
          : {})
      }
    );

    let data = {};
    try {
      data = await r.json();
    } catch (_) {}

    if (!r.ok) {
      const e = new Error(
        data.error || ('HTTP ' + r.status)
      );
      e.code = r.status;
      throw e;
    }
    return data;
  }

  async function pull() {
    if (busy) return;

    if (
      !app.S.strava.worker ||
      !app.S.strava.tokens
    ) {
      status = 'auth';
      message =
        'Conecta Strava aqui para autenticar la sincronizacion.';
      refresh();
      return;
    }

    if (timer) {
      clearTimeout(timer);
      timer = null;
    }

    busy = true;
    status = 'checking';
    refresh();

    try {
      const data = await request('GET');
      remote = data;

      if (!meta.linked) {
        status = data.exists
          ? 'available'
          : 'empty';
        message = '';

      } else if (!data.exists) {
        status = 'error';
        message =
          'La nube no tiene un perfil compartido. No se han enviado datos.';

      } else if (data.revision === meta.revision) {
        status = isDirty()
          ? 'pending'
          : 'ok';
        message = '';

      } else if (isDirty()) {
        status = 'conflict';
        validateBackups(data.revision);
        message =
          'Hay cambios locales y cambios en la nube. Revisa ambas copias antes de unirlas.';

      } else {
        silent = true;

        try {
          app.installSharedState(data.state);
        } finally {
          silent = false;
        }

        meta.revision = data.revision;
        meta.ack = hash();
        persist();

        status = 'ok';
        message =
          'Perfil y calendario actualizados desde otro dispositivo.';
      }

    } catch (e) {
      status = 'error';
      message = e.message;

    } finally {
      busy = false;
      refresh();
    }

    if (status === 'pending') {
      schedule();
    }
  }

  async function push() {
    if (
      busy ||
      !meta.linked ||
      status === 'conflict'
    ) return;

    if (!isDirty()) {
      status = 'ok';
      refresh();
      return;
    }

    busy = true;
    status = 'uploading';
    refresh();

    const snapshot = get();
    const snapshotHash = JSON.stringify(snapshot);
    const expected = meta.revision;

    try {
      const res = await request('PUT',{
        expectedRevision:expected,
        state:snapshot
      });

      meta.revision = res.revision;
      meta.ack = snapshotHash;
      persist();

      status = isDirty()
        ? 'pending'
        : 'ok';
      message = 'Cambios guardados en la nube.';

    } catch (e) {
      status = e.code === 409
        ? 'conflict'
        : 'error';

      if (status === 'conflict') {
        clearBackups();
      }
      message = e.message;

    } finally {
      busy = false;
      refresh();
    }

    if (status === 'pending') {
      schedule();
    }
  }

  function schedule() {
    if (timer) clearTimeout(timer);

    if (
      !meta.linked ||
      busy ||
      status === 'conflict'
    ) return;

    timer = setTimeout(() => {
      timer = null;
      push();
    },1400);
  }

  function onLocalSave() {
    if (
      silent ||
      !meta.linked ||
      !meta.ack
    ) return;

    if (
      isDirty() &&
      status !== 'conflict' &&
      status !== 'checking' &&
      status !== 'loading' &&
      status !== 'uploading'
    ) {
      status = 'pending';
      schedule();
    }
  }

  function download(data,name) {
    const blob = new Blob(
      [JSON.stringify(data,null,2)],
      {type:'application/json'}
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();

    setTimeout(
      () => URL.revokeObjectURL(a.href),
      5000
    );
  }

  async function previewFiles() {
    const a = document.getElementById(
      'cloudFileA'
    )?.files?.[0];
    const b = document.getElementById(
      'cloudFileB'
    )?.files?.[0];

    if (!a || !b) {
      throw new Error(
        'Necesitas las dos copias: iPhone y ordenador.'
      );
    }

    if (
      a.size > 2000000 ||
      b.size > 2000000
    ) {
      throw new Error(
        'Copia demasiado grande para esta primera migracion.'
      );
    }

    const first = JSON.parse(await a.text());
    const second = JSON.parse(await b.text());
    const primary =
      document.getElementById('cloudPrimary')
        ?.value || 'a';

    const merged = primary === 'a'
      ? merge(first,second)
      : merge(second,first);

    importing = {
      ...merged,
      sourceA:a.name,
      sourceB:b.name,
      primary
    };

    message =
      'Fusion preparada. Revisa el resumen y confirma solo cuando hayas guardado las dos copias originales.';
    status = 'empty';
    refresh();
  }

  async function seed() {
    if (!importing || busy) return;

    if (!confirm(
      'Se va a crear el perfil compartido a partir de AMBAS copias. Asegurate de conservar los JSON originales. Continuar?'
    )) return;

    busy = true;
    status = 'uploading';
    refresh();

    try {
      const res = await request('POST',{
        expectedRevision:0,
        state:importing.state
      });

      silent = true;

      try {
        app.installSharedState(importing.state);
      } finally {
        silent = false;
      }

      meta.linked = true;
      meta.revision = res.revision;
      meta.ack = hash();
      persist();

      importing = null;
      status = 'ok';
      message =
        'Perfil comun creado. Abre Ajustes en el segundo dispositivo y vincula la nube.';

    } catch (e) {
      status = e.code === 409
        ? 'available'
        : 'error';
      message = e.message;

    } finally {
      busy = false;
      refresh();
    }
  }

  async function linkExisting() {
    if (!remote?.exists) {
      message = 'Primero comprueba la conexion.';
      refresh();
      return;
    }

    if (!confirm(
      'Vas a sustituir el plan y perfil de ESTE dispositivo por el perfil compartido. Conserva una exportacion local. Los tokens Strava y el chat se mantienen. Continuar?'
    )) return;

    silent = true;

    try {
      app.installSharedState(remote.state);
    } finally {
      silent = false;
    }

    meta.linked = true;
    meta.revision = remote.revision;
    meta.ack = hash();
    persist();

    status = 'ok';
    message = 'Dispositivo conectado al perfil compartido.';
    refresh();
  }

  async function resolveConflict(prefer) {
    if (!meta.linked || busy) return;

    validateBackups(
      conflictBackups.cloudRevision
    );

    if (
      !conflictBackups.local ||
      !conflictBackups.cloud
    ) {
      message =
        'Descarga ambas copias antes de resolver el conflicto.';
      refresh();
      return;
    }

    try {
      const fresh = await request('GET');

      if (!fresh.exists) {
        throw new Error(
          'No hay perfil compartido.'
        );
      }

      if (
        fresh.revision !==
        conflictBackups.cloudRevision
      ) {
        remote = fresh;
        conflictBackups.cloud = false;
        conflictBackups.cloudRevision = 0;
        persistBackups();

        status = 'conflict';
        message =
          'La nube ha cambiado otra vez. Descarga su nueva copia antes de fusionar.';
        refresh();
        return;
      }

      const local = get();

      const merged = prefer === 'local'
        ? merge(local,fresh.state)
        : merge(fresh.state,local);

      const text =
        `Se uniran los historiales de ambos dispositivos. El calendario y preferencias en conflicto los decide ${prefer === 'local' ? 'ESTE dispositivo' : 'LA NUBE'}. Las sesiones planificadas alternativas y datos en conflicto siguen en las copias exportadas. Confirmar?`;

      if (!confirm(text)) {
        status = 'conflict';
        refresh();
        return;
      }

      busy = true;
      status = 'uploading';
      refresh();

      const res = await request('PUT',{
        expectedRevision:fresh.revision,
        state:merged.state
      });

      silent = true;

      try {
        app.installSharedState(
          merged.state
        );
      } finally {
        silent = false;
      }

      meta.linked = true;
      meta.revision = res.revision;
      meta.ack = hash();
      persist();

      clearBackups();
      status = 'ok';
      message =
        'Conflicto resuelto y datos unificados. Vinculaciones recuperadas: ' +
        merged.report.linksRestored + '.';

    } catch (e) {
      status = e.code === 409
        ? 'conflict'
        : 'error';
      message = e.message;

    } finally {
      busy = false;
      refresh();
    }
  }

  const statusText = {
    checking:'Comprobando',
    loading:'Cargando',
    auth:'Falta autorizacion Strava',
    empty:'Nube sin inicializar',
    available:'Nube con perfil existente',
    uploading:'Guardando cambios',
    pending:'Cambios locales pendientes',
    ok:'Sincronizado',
    conflict:'Conflicto sin resolver',
    error:'Sin conexion o error'
  };

  function summarize(s) {
    if (!s) return '';

    return `${(s.runs || []).length} carreras, ${(s.workouts || []).length} sesiones y ${(s.weights || []).length} pesajes.`;
  }

  /* ---------- V9.1: valoraciones pendientes ---------- */

  function renderPendingReviews() {
    const homeTitle =
      document.querySelector('#app h1');

    if (
      !homeTitle ||
      homeTitle.textContent.trim() !== 'Inicio'
    ) return;

    const root =
      homeTitle.closest('.row') || homeTitle;

    if (
      document.getElementById(
        'v91-review-queue'
      )
    ) return;

    const today = app.R.today();
    const daysBack = 14;
    const cutoff = app.R.addDays(
      today,-daysBack
    );

    const outstanding = (app.S.runs || [])
      .filter(r =>
        r &&
        r.date &&
        r.date >= cutoff &&
        r.date <= today &&
        !r.feeling &&
        Number(r.distanceM) > 0 &&
        Number(r.durationS) > 0
      )
      .sort((a,b) =>
        String(b.start || b.date)
          .localeCompare(
            String(a.start || a.date)
          )
      );

    if (!outstanding.length) return;

    const visible = outstanding.slice(0,3);
    const heading = outstanding.length === 1
      ? '1 carrera pendiente de valorar'
      : `${outstanding.length} carreras pendientes de valorar`;

    const itemHtml = visible.map(r => {
      const id = esc(r.id);
      const km = (
        Number(r.distanceM) / 1000
      ).toFixed(2).replace('.',',');

      const date = esc(r.date);
      const name = esc(
        r.name || 'Carrera realizada'
      );

      return `
        <div class="item">
          <div class="grow">
            <b>${name}</b>
            <div class="sub small">
              ${date} · ${km} km · Sin sensaciones
            </div>
          </div>
          <button
            class="primary"
            data-act="run-open"
            data-id="${id}">
            Valorar
          </button>
        </div>`;
    }).join('');

    const note =
      outstanding.length > visible.length
        ? `<div class="sub small">
             Y ${outstanding.length - visible.length}
             más en Progreso → Carreras.
           </div>`
        : '';

    const html = `
      <section
        id="v91-review-queue"
        class="card"
        aria-label="Valoraciones pendientes">

        <h2>${heading}</h2>

        <div class="sub small">
          Tu carrera ya está registrada.
          Añade el esfuerzo, la respiración,
          la fatiga y posibles molestias
          para completar su valoración.
        </div>

        ${itemHtml}
        ${note}

        <div class="sub small">
          No se cambia el calendario
          sin tu decisión.
        </div>
      </section>`;

    root.insertAdjacentHTML(
      'afterend',
      html
    );
  }

  /* ---------- Panel de sincronización ---------- */

  function renderPanel() {
    renderPendingReviews();

    const el = document.getElementById(
      'cloud-panel'
    );
    if (!el) return;

    const disabled = busy ? 'disabled' : '';

    let content = `
      <div class="card">
        <h2>Sincronizacion ordenador e iPhone</h2>
        <div class="sub">
          Estado:
          <b>${esc(statusText[status] || status)}</b>
          ${meta.linked ? '\u00b7 revision ' + meta.revision : ''}
        </div>

        ${message
          ? `<div class="note ${status === 'error' || status === 'conflict' ? 'warn' : ''}">
               ${esc(message)}
             </div>`
          : ''}

        <div class="sub small">
          Comparte perfil, calendario, carreras y sensaciones.
          Los tokens de Strava y el chat se quedan en cada dispositivo.
        </div>`;

    if (meta.linked) {
      content += `
        <div class="btns">
          <button
            data-cloud-action="pull"
            ${disabled}>
            Sincronizar ahora
          </button>

          <button data-cloud-action="download-local">
            Exportar copia local
          </button>

          <button data-cloud-action="unlink">
            Desvincular solo este dispositivo
          </button>
        </div>`;

      if (status === 'conflict') {
        content += `
          <div class="note warn">
            Descarga las DOS versiones antes de fusionar.
            Elige cual prevalece en los cambios incompatibles;
            las carreras no duplicadas se conservaran.
          </div>

          <div class="btns">
            <button
              data-cloud-action="backup-local"
              ${disabled}>
              Descargar copia local
              ${conflictBackups.local ? '(hecho)' : ''}
            </button>

            <button
              data-cloud-action="backup-cloud"
              ${disabled}>
              Descargar copia nube
              ${conflictBackups.cloud ? '(hecho)' : ''}
            </button>
          </div>

          <div class="btns">
            <button
              data-cloud-action="resolve-cloud"
              ${disabled || (!conflictBackups.local || !conflictBackups.cloud ? 'disabled' : '')}>
              Preferir calendario de nube
            </button>

            <button
              data-cloud-action="resolve-local"
              ${disabled || (!conflictBackups.local || !conflictBackups.cloud ? 'disabled' : '')}>
              Preferir calendario de este dispositivo
            </button>
          </div>`;
      }

    } else if (status === 'available') {
      content += `
        <div class="note">
          Ya existe un perfil compartido
          (${esc(summarize(remote?.state))}).
          Si tus dos copias anteriores ya se unieron,
          vincula este dispositivo.
        </div>

        <div class="btns">
          <button data-cloud-action="download-local">
            Exportar este dispositivo antes
          </button>

          <button
            class="primary"
            data-cloud-action="link"
            ${disabled}>
            Usar perfil compartido aqui
          </button>
        </div>`;

    } else if (
      status === 'empty' ||
      status === 'checking' ||
      status === 'auth' ||
      status === 'error'
    ) {
      content += `
        <div class="note">
          Primera configuracion: exporta una copia en el iPhone
          y otra en Windows. Carga los DOS archivos aqui antes
          de crear el estado comun. Ninguno se sobrescribira
          automaticamente.
        </div>

        <label>Copia 1</label>
        <input
          id="cloudFileA"
          type="file"
          accept=".json,application/json"
          ${disabled}>

        <label>Copia 2</label>
        <input
          id="cloudFileB"
          type="file"
          accept=".json,application/json"
          ${disabled}>

        <label>En caso de diferencias, usar como referencia:</label>

        <select id="cloudPrimary">
          <option value="a">
            Copia 1 (perfil y plan)
          </option>
          <option value="b">
            Copia 2 (perfil y plan)
          </option>
        </select>

        <div class="btns">
          <button
            data-cloud-action="preview"
            ${disabled}>
            Comparar y preparar fusion
          </button>

          <button
            data-cloud-action="pull"
            ${disabled}>
            Comprobar nube
          </button>
        </div>`;

      if (importing) {
        const p = importing.report;

        content += `
          <div class="note">
            <b>Fusion lista (todavia no publicada)</b>

            <div class="sub small">
              ${esc(importing.sourceA)} +
              ${esc(importing.sourceB)}

              <div>
                Resultado:
                ${esc(summarize(importing.state))}
              </div>
            </div>

            <div class="sub small">
              Carreras añadidas: ${esc(p.runsAdded)};
              carreras conciliadas: ${esc(p.runsCombined)};
              sesiones completadas recuperadas: ${esc(p.completedAdded)};
              sesiones manuales recuperadas: ${esc(p.manualAdded)};
              pesajes añadidos: ${esc(p.weightsAdded)}.
            </div>

            <div class="sub small">
              Discrepancias de peso: ${esc(p.weightsConflicted)}.
              Otras planificaciones descartadas: ${esc(p.plansIgnored)}.
              Conserva ambas copias originales.
            </div>
          </div>

          <button
            class="primary"
            data-cloud-action="seed"
            ${disabled}>
            Crear perfil compartido
          </button>`;
      }
    }

    content += '</div>';
    el.innerHTML = content;
  }

  /* ---------- Acciones de nube ---------- */

  document.addEventListener(
    'click',
    async e => {
      const el = e.target.closest(
        '[data-cloud-action]'
      );
      if (!el) return;

      e.preventDefault();
      const act = el.dataset.cloudAction;

      try {
        if (act === 'pull') {
          await pull();

        } else if (act === 'preview') {
          await previewFiles();

        } else if (act === 'seed') {
          await seed();

        } else if (act === 'link') {
          await linkExisting();

        } else if (act === 'download-local') {
          download(
            app.S,
            'running-coach-copia-local.json'
          );

        } else if (act === 'backup-local') {
          download(
            app.S,
            'running-coach-local-conflicto.json'
          );

          conflictBackups.local = true;
          conflictBackups.localHash = hash();
          persistBackups();
          refresh();

        } else if (act === 'backup-cloud') {
          if (!remote?.exists) {
            throw new Error(
              'Pulsa Sincronizar ahora para preparar una copia reciente de la nube.'
            );
          }

          download(
            remote.state,
            'running-coach-nube-conflicto.json'
          );

          conflictBackups.cloud = true;
          conflictBackups.cloudRevision =
            remote.revision;
          persistBackups();
          refresh();

        } else if (act === 'unlink') {
          if (confirm(
            'Se desvincula SOLO este dispositivo. El perfil en D1 no se borra. Continuar?'
          )) {
            meta = {
              linked:false,
              revision:0,
              ack:''
            };

            persist();
            clearBackups();
            status = 'available';
            refresh();
          }

        } else if (act === 'resolve-local') {
          await resolveConflict('local');

        } else if (act === 'resolve-cloud') {
          await resolveConflict('cloud');
        }

      } catch (ex) {
        status = 'error';
        message = ex.message;
        refresh();
      }
    }
  );

  window.addEventListener(
    'online',
    () => pull()
  );

  const api = {
    ready:null,
    pull,
    onLocalSave,
    renderPanel,
    isLinked:() => !!meta.linked,
    mergeStates:merge,
    getMeta:() => clone(meta),
    getStatus:() => status
  };

  window.RCACloud = api;

  api.ready = pull().catch(e => {
    status = 'error';
    message = e.message;
    refresh();
  });

})();
