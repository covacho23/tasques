/* app.js: lógica de la web.
   Mapa: datos y estado (arriba) > calcular notas (calc, renderNotas) > pintar tareas (render)
   > formularios (openEdit, saveTask) > importar Moodle (parseICS, importICS) > arranque (init, al final).
   Las UF, módulos y pesos están en config.json; las tareas comunes en tareas.json. */
const D = { ufs: [], meta: {}, mods: {}, tipos: [] }; // se rellena desde config.json
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const iso = (d) =>
  d.getFullYear() +
  "-" +
  String(d.getMonth() + 1).padStart(2, "0") +
  "-" +
  String(d.getDate()).padStart(2, "0");
const today = iso(new Date());
const diff = (s) =>
  Math.round((new Date(s + "T00:00") - new Date(today + "T00:00")) / 864e5);
const fmt = (s) =>
  s
    ? new Date(s + "T00:00")
        .toLocaleDateString("ca-ES", {
          weekday: "short",
          day: "numeric",
          month: "short",
        })
        .replace(/\.$/, "") // quita el punto final de "nov." para que no salga "nov.."
    : "";
const done = (t) =>
  t.estado === "Finalizada" || (t.nota !== "" && t.nota != null);
const byEnd = (a, b) =>
  (a.end || "9999").localeCompare(b.end || "9999") ||
  a.name.localeCompare(b.name);
let V = "t",
  S = { tasks: [], map: {}, rec: {} },
  F = { estado: "activas", uf: "", ex: false, nex: false },
  cur = null,
  PV = [];
function save() {
  try {
    localStorage.setItem("tareas", JSON.stringify(S));
  } catch (e) {}
}
// Estado visual de una tarea (decide el color de la fila). Cámbialo aquí si quieres otras reglas.
function st(t) {
  if (done(t)) return "hecha"; // finalizada (o con nota): verde
  if (t.end && diff(t.end) < 0) return "vencida"; // fecha de fin pasada: rojo
  if (!t.start && !t.end) return "sinfecha"; // sin ninguna fecha: gris
  if (t.start && diff(t.start) > 0) return "pendiente"; // aún no se ha abierto: amarillo
  return "abierta"; // ya abierta y sin terminar: naranja
}
function badge(t) {
  const s = st(t);
  if (s === "hecha")
    return [t.estado === "Finalizada" ? "Feta" : "Amb nota", s];
  if (s === "sinfecha") return ["Sense data", s];
  if (s === "vencida") {
    const d = -diff(t.end);
    return ["Vençuda fa " + d + (d === 1 ? " dia" : " dies"), s];
  }
  if (s === "pendiente") {
    const d = diff(t.start);
    return [d === 1 ? "S'obre demà" : "S'obre d'aquí " + d + " dies", s];
  }
  if (!t.end) return ["Oberta", s];
  const d = diff(t.end);
  return [
    d === 0
      ? "Venç avui"
      : d === 1
        ? "Venç demà"
        : "Venç d'aquí " + d + " dies",
    s,
  ];
}
function render() {
  S.rec = S.rec || {};
  S.tasks.forEach((t) => {
    if (t.estado === "En curso") t.estado = "Pendiente"; // el estado "En curso" ya no existe
  });
  $("#tabs").innerHTML = [
    ["t", "Tasques"],
    ["n", "Notes"],
  ]
    .map(
      (c) =>
        `<button class="chip" data-act="v" data-v="${c[0]}" aria-pressed="${V === c[0]}">${c[1]}</button>`,
    )
    .join("");
  $("#ex").hidden = $("#flt").hidden = $("#list").hidden = V === "n";
  $("#notas").hidden = V !== "n";
  renderNotas();
  const T = S.tasks,
    act = T.filter((t) => !done(t)),
    v = act.filter((t) => t.end && diff(t.end) < 0).length,
    sf = act.filter((t) => !t.end).length;
  $("#sum").textContent =
    act.length + " per fer, " + v + " vençudes, " + sf + " sense data de fi";
  const ex = T.filter(
      (t) => t.tipo === "Examen" && !done(t) && t.end && diff(t.end) >= 0,
    )
      .sort(byEnd)
      .slice(0, 8),
    exs = T.filter((t) => t.tipo === "Examen" && !done(t) && !t.end).length;
  $("#ex").innerHTML =
    (ex.length || exs ? "<h2>Propers exàmens</h2>" : "") +
    (ex.length
      ? '<div class="exs">' +
        ex
          .map(
            (t) =>
              `<div class="exc" data-act="edit" data-id="${esc(t.id)}"><div class="big">${diff(t.end)}</div><div class="u">${diff(t.end) === 1 ? "dia" : "dies"}</div><b>${esc(t.uf)}</b><span>${esc(fmt(t.end))}</span></div>`,
          )
          .join("") +
        "</div>"
      : "") +
    (exs
      ? `<p class="note">${exs} ${exs > 1 ? "exàmens" : "examen"} sense data encara.</p>`
      : "");
  const ch = [
    ["activas", "Per fer"],
    ["Finalizada", "Finalitzades"],
    ["todas", "Totes"],
  ];
  $("#flt").innerHTML =
    ch
      .map(
        (c) =>
          `<button class="chip" data-act="fe" data-v="${c[0]}" aria-pressed="${F.estado === c[0]}">${c[1]}</button>`,
      )
      .join("") +
    `<select id="fuf" aria-label="Unitat formativa"><option value="">Totes les UF</option>${D.ufs.map((u) => `<option ${F.uf === u ? "selected" : ""}>${esc(u)}</option>`).join("")}</select><label><input type="checkbox" id="fex" ${F.ex ? "checked" : ""}>Només exàmens</label><label><input type="checkbox" id="fnex" ${F.nex ? "checked" : ""}>Amagar exàmens</label>`;
  const L = T.filter(
    (t) =>
      (!F.uf || t.uf === F.uf) &&
      (!F.ex || t.tipo === "Examen") &&
      (!F.nex || t.tipo !== "Examen") &&
      (F.estado === "todas" ||
        (F.estado === "activas"
          ? t.estado !== "Finalizada"
          : t.estado === F.estado)),
  ).sort(byEnd);
  $("#list").innerHTML = L.length
    ? L.map((t) => {
        const b = badge(t);
        return `<article class="row s-${st(t)}"><div class="main"><div class="tt">${esc(t.name)}</div><span class="meta"><span class="tipo ${esc(t.tipo)}">${esc(t.tipo)}</span>${esc(t.uf || "Sense UF")}</span><span class="meta">${t.start ? "Inici " + esc(fmt(t.start)) + ". " : ""}${t.end ? (t.tipo === "Examen" ? "Examen " : "Fi ") + esc(fmt(t.end)) : "Sense data de fi"}${t.nota !== "" && t.nota != null ? ". Nota " + esc(t.nota) : ""}${t.peso ? ". Pes " + Math.round(t.peso * 100) + "%" : ""}${t.obs ? ". " + esc(t.obs) : ""}</span></div>
<div class="side"><span class="badge s-${b[1]}">${b[0]}</span><div class="seg">${["Pendiente", "Finalizada"].map((e) => `<button data-act="st" data-id="${esc(t.id)}" data-v="${e}" aria-pressed="${t.estado === e}">${e === "Pendiente" ? "Per fer" : "Finalitzada"}</button>`).join("")}</div><button data-act="edit" data-id="${esc(t.id)}">Edita</button></div></article>`;
      }).join("")
    : '<p class="note">No hi ha tasques amb aquests filtres. Canvia el filtre o afegeix una tasca nova.</p>';
}
const f1 = (v) => (v == null ? "–" : v.toFixed(1).replace(".", ","));
function calc() {
  const U = {};
  for (const u of D.ufs) {
    const ts = S.tasks.filter((t) => t.uf === u),
      m = D.meta[u] || {},
      // Només compten les tasques que tenen nota I pes. Les que tenen nota però no pes s'ignoren (ign).
      nt = ts.filter((t) => t.nota !== "" && t.nota != null && +t.peso > 0),
      ign = ts.filter(
        (t) => t.nota !== "" && t.nota != null && !(+t.peso > 0),
      ).length,
      pw = nt.reduce((a, t) => a + (+t.peso || 0), 0),
      sp = ts.reduce((a, t) => a + (+t.peso || 0), 0),
      sn = nt.reduce((a, t) => a + t.nota * (+t.peso || 0), 0),
      ok = Math.abs(sp - 1) < 0.005;
    const med = nt.length ? sn / pw : null,
      rec = S.rec[u],
      norec = u.startsWith("7.1 ");
    let fin = med;
    if (med != null && med < 5 && !norec && rec !== "" && rec != null)
      fin = Math.max(med, Math.min(+rec, 5));
    let need = "";
    if (!nt.length) need = "Encara sense notes";
    else if (!ok) need = "";
    else if (1 - pw < 0.005) need = med >= 5 ? "UF aprovada" : "UF suspesa";
    else {
      const x = (5 - sn) / (1 - pw);
      need =
        x <= 0
          ? "Ja tens el 5"
          : x > 10
            ? "Ja no arribes al 5"
            : "Necessites un " + f1(x) + " de mitjana en el que falta";
    }
    U[u] = { ts, med, fin, need, sp, ok, norec, m, ign };
  }
  const mods = {};
  for (const u of D.ufs) {
    const x = U[u];
    if (x.fin == null) continue;
    const k = x.m.mod;
    mods[k] = mods[k] || { s: 0, w: 0 };
    mods[k].s += x.fin * x.m.pes;
    mods[k].w += x.m.pes;
  }
  let cs = 0,
    cw = 0;
  for (const k in mods) {
    mods[k].med = mods[k].s / mods[k].w;
    cs += mods[k].med * (D.mods[k] || 0);
    cw += D.mods[k] || 0;
  }
  const sl = D.ufs.filter((u) => U[u].m.sel),
    sel = sl.some((u) => U[u].fin != null && U[u].fin < 5)
      ? "NO APTE"
      : sl.every((u) => U[u].fin != null)
        ? "APTE"
        : "Pendents";
  return { U, mods, curso: cw ? cs / cw : null, sel };
}
function renderNotas() {
  if (V !== "n") return;
  const c = calc(),
    pc = (x) => Math.round(x * 100) + "%";
  let h = `<div class="kp"><div><div class="kv">${f1(c.curso)}</div><div class="note">Nota mitjana del curs, provisional</div></div><div><div class="kv ${c.sel === "NO APTE" ? "red" : ""}">${c.sel}</div><div class="note">Selectives: 1.2, 2.4 i 7.1</div></div></div><p class="note">Els pesos i les notes s'editen a cada tasca. La recuperació compta com a màxim un 5.</p>`;
  for (const k of [...new Set(D.ufs.map((u) => D.meta[u].mod))]) {
    const us = D.ufs.filter((u) => D.meta[u].mod === k && c.U[u].ts.length);
    if (!us.length) continue;
    const mm = c.mods[k];
    h +=
      `<h2>${esc(k)}<span class="mm">Pes ${pc(D.mods[k] || 0)} del curs. Mitjana ${f1(mm && mm.med)}</span></h2>` +
      us
        .map((u) => {
          const x = c.U[u];
          return `<article class="row nr"><div class="main"><div class="tt">${esc(u)}</div><span class="meta">${x.med != null ? "Mitjana actual " + f1(x.med) + ". " : ""}${x.m.sel ? "Selectiva. " : ""}${x.ok ? "Pesos 100% ✓" : "Els pesos sumen " + pc(x.sp) + (x.sp < 1 ? ": falten " + pc(1 - x.sp) : ": sobren " + pc(x.sp - 1))}${x.ign ? ". " + x.ign + (x.ign === 1 ? " nota en una tasca sense pes no compta" : " notes en tasques sense pes no compten") : ""}</span>${x.need ? `<span class="meta">${esc(x.need)}</span>` : ""}</div><div class="side"><span class="badge ${x.fin == null ? "" : x.fin >= 5 ? "grn" : "red"}">${x.fin == null ? "Sense notes" : "Nota final " + f1(x.fin)}</span>${x.med != null && x.med < 5 && !x.norec ? `<label class="rec meta">Recuperació <input type="number" min="0" max="10" step="0.1" data-uf="${esc(u)}" value="${S.rec[u] == null ? "" : esc(S.rec[u])}"></label>` : ""}</div></article>`;
        })
        .join("");
  }
  const sin = D.ufs.filter((u) => !c.U[u].ts.length).length;
  $("#notas").innerHTML =
    h +
    (sin
      ? `<p class="note">${sin} UF sense tasques encara no apareixen aquí.</p>`
      : "");
}
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.matches && t.matches("[data-uf]")) {
    S.rec[t.dataset.uf] = t.value === "" ? "" : +t.value;
    save();
    render();
  }
});
const ADMIN = location.hash === "#admin";
function merge(list) {
  const old = new Map(S.tasks.map((t) => [t.id, t])),
    ids = new Set(list.map((t) => t.id));
  S.tasks = list
    .map((s) => {
      const o = old.get(s.id) || {};
      return Object.assign({ prio: "Media", peso: "" }, s, {
        sh: 1,
        estado: o.estado || "Pendiente",
        nota: o.nota == null ? "" : o.nota,
        obs: o.obs || "",
      });
    })
    .concat(S.tasks.filter((t) => !t.sh && !ids.has(t.id)));
}
async function sync(had) {
  try {
    const r = await fetch("tareas.json", { cache: "no-store" });
    if (!r.ok) return;
    const j = await r.json();
    if (j && Array.isArray(j.tasks) && (!ADMIN || !had)) {
      merge(j.tasks);
      save();
      render();
    }
  } catch (e) {}
}
// Còpia de seguretat: guarda i recupera les dades d'aquest dispositiu (estats, notes, tasques pròpies, recuperacions).
function exportBackup() {
  const blob = new Blob(
    [
      JSON.stringify(
        { versio: 1, data: new Date().toISOString(), dades: S },
        null,
        1,
      ),
    ],
    { type: "application/json" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "copia-seguretat-" + today + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
function importBackup(txt) {
  let j;
  try {
    j = JSON.parse(txt);
  } catch (e) {
    j = null;
  }
  const d = j && j.dades;
  if (
    !d ||
    !Array.isArray(d.tasks) ||
    d.tasks.some((t) => !t || !t.id || !t.name)
  ) {
    alert("Aquest fitxer no és una còpia de seguretat vàlida.");
    return;
  }
  const pers = d.tasks.filter((t) => !t.sh).length;
  if (
    !confirm(
      "La còpia té " +
        d.tasks.length +
        " tasques (" +
        pers +
        " de personals) i és del " +
        String(j.data || "").slice(0, 10) +
        ".\n\nAixò substituirà les dades d'aquest dispositiu. Vols continuar?",
    )
  )
    return;
  S = { tasks: d.tasks, map: d.map || {}, rec: d.rec || {} };
  save();
  render();
  sync("1"); // refresca la llista comuna sense perdre el teu progrés
}
function exportShared() {
  const t = S.tasks
      .filter((x) => x.sh)
      .map((x) => ({
        id: x.id,
        uf: x.uf,
        name: x.name,
        tipo: x.tipo,
        start: x.start,
        end: x.end,
        prio: x.prio,
        peso: x.peso,
        uid: x.uid,
      })),
    a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ tasks: t }, null, 1)], {
      type: "application/json",
    }),
  );
  a.download = "tareas.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
function openEdit(id) {
  const t = S.tasks.find((x) => x.id === id),
    f = $("#f");
  cur = t ? id : null;
  $("#dt").textContent = t ? "Edita la tasca" : "Nova tasca";
  const d = t || {
    name: "",
    uf: "",
    tipo: "Activitat",
    prio: "Media",
    estado: "Pendiente",
    start: "",
    end: "",
    nota: "",
    obs: "",
  };
  for (const k of [
    "name",
    "uf",
    "tipo",
    "prio",
    "estado",
    "start",
    "end",
    "nota",
    "obs",
  ])
    f.elements[k].value = d[k] == null ? "" : d[k];
  f.elements.peso.value =
    d.peso === "" || d.peso == null ? "" : Math.round(d.peso * 100);
  const lk = !!(t && t.sh && !ADMIN);
  for (const k of ["name", "uf", "tipo", "prio", "start", "end", "peso"])
    f.elements[k].disabled = lk;
  if (lk) $("#dt").textContent = "El teu progrés en aquesta tasca";
  $("#del").hidden = !t || lk;
  $("#del").textContent = "Esborra";
  $("#dlg").showModal();
}
function saveTask() {
  const f = $("#f");
  if (!f.reportValidity()) return;
  const o = {};
  for (const k of [
    "name",
    "uf",
    "tipo",
    "prio",
    "estado",
    "start",
    "end",
    "obs",
  ])
    o[k] = f.elements[k].value.trim();
  o.nota = f.elements.nota.value === "" ? "" : +f.elements.nota.value;
  o.peso = f.elements.peso.value === "" ? "" : +f.elements.peso.value / 100;
  if (cur)
    Object.assign(
      S.tasks.find((x) => x.id === cur),
      o,
    );
  else
    S.tasks.push(
      Object.assign({ id: "t" + Date.now(), peso: "", sh: ADMIN ? 1 : 0 }, o),
    );
  save();
  render();
  $("#dlg").close();
}
const norm = (s) =>
  (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(
      /\s+(is due|closes|opens|vence|venc|esta tancat.*|s.ha de lliurar|termina)\s*$/,
      "",
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
function parseICS(txt) {
  txt = txt.replace(/\r?\n[ \t]/g, "");
  const ev = [];
  let c = null;
  for (const l of txt.split(/\r?\n/)) {
    if (l === "BEGIN:VEVENT") c = {};
    else if (l === "END:VEVENT") {
      if (c) ev.push(c);
      c = null;
    } else if (c) {
      const i = l.indexOf(":");
      if (i > 0)
        c[l.slice(0, i).split(";")[0].toUpperCase()] = l
          .slice(i + 1)
          .replace(/\\n/gi, " ")
          .replace(/\\([,;\\])/g, "$1");
    }
  }
  return ev;
}
const icsDate = (v) => {
  const m = (v || "").match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?/);
  if (!m) return "";
  return m[7]
    ? iso(new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])))
    : m[1] + "-" + m[2] + "-" + m[3];
};
function guessUF(course, name) {
  if (S.map[course]) return S.map[course];
  const m = (course + " " + name).match(/\b\d\.\d\b/);
  return m ? D.ufs.find((u) => u.startsWith(m[0] + " ")) || "" : "";
}
function guessTipo(n) {
  return /exam/i.test(n)
    ? "Examen"
    : /q[uü]estionari|quiz|cuestionario/i.test(n)
      ? "Qüestionari"
      : "Activitat";
}
function importICS(txt) {
  const ev = parseICS(txt);
  PV = [];
  let dup = 0;
  for (const e of ev) {
    const name = (e.SUMMARY || "").trim(),
      end = icsDate(e.DTEND || e.DTSTART),
      uid = e.UID || "",
      course = (e.CATEGORIES || "").trim();
    if (!name) continue;
    const n = norm(name),
      m = S.tasks.find(
        (t) =>
          (uid && t.uid === uid) ||
          norm(t.name) === n ||
          (n.length > 8 &&
            norm(t.name).length > 8 &&
            (norm(t.name).includes(n) || n.includes(norm(t.name)))),
      );
    if (m) {
      if (!m.end && end && (ADMIN || !m.sh))
        PV.push({ k: "fill", m, end, uid, name });
      else {
        dup++;
        if (uid && !m.uid) m.uid = uid;
      }
    } else
      PV.push({
        k: "new",
        name,
        end,
        uid,
        course,
        uf: guessUF(course, name),
        tipo: guessTipo(name),
        ok: true,
      });
  }
  PV.forEach((p) => (p.ok = true));
  $("#pvSum").textContent =
    ev.length +
    (ev.length === 1
      ? " esdeveniment al fitxer. "
      : " esdeveniments al fitxer. ") +
    dup +
    " ja eren a la teva llista i s'ometen. " +
    (PV.length ? "Revisa el que s'afegirà:" : "No hi ha res de nou.");
  $("#pv").innerHTML = PV.map(
    (p, i) =>
      `<div><input type="checkbox" data-i="${i}" data-act="pvck" checked aria-label="Inclou"><span style="flex:1 1 200px">${p.k === "fill" ? "Posa data a «" + esc(p.m.name) + "»: " + esc(fmt(p.end)) : "<b>" + esc(p.name) + "</b> (" + esc(p.tipo) + (p.end ? ", " + esc(fmt(p.end)) : "") + ")"}</span>${p.k === "new" ? `<select data-i="${i}" data-act="pvuf"><option value="">Tria la UF</option>${D.ufs.map((u) => `<option ${p.uf === u ? "selected" : ""}>${esc(u)}</option>`).join("")}</select>` : ""}</div>`,
  ).join("");
  $("#pvOk").hidden = !PV.length;
  $("#dlg2").showModal();
}
function applyImport() {
  let n = 0,
    u = 0;
  for (const p of PV) {
    if (!p.ok) continue;
    if (p.k === "fill") {
      p.m.end = p.end;
      if (p.uid) p.m.uid = p.uid;
      u++;
    } else {
      S.tasks.push({
        id: "t" + Date.now() + n,
        sh: ADMIN ? 1 : 0,
        uf: p.uf,
        name: p.name,
        tipo: p.tipo,
        start: "",
        end: p.end,
        prio: p.tipo === "Examen" ? "Alta" : "Media",
        estado: "Pendiente",
        peso: "",
        nota: "",
        obs: "",
        uid: p.uid,
      });
      if (p.course && p.uf) S.map[p.course] = p.uf;
      n++;
    }
  }
  save();
  render();
  $("#dlg2").close();
}
async function exportCSV() {
  const h = [
      "UF",
      "Tasca",
      "Tipus",
      "Inici",
      "Fi",
      "Prioritat",
      "Situació",
      "Pes",
      "Nota",
      "Observacions",
    ],
    q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const csv =
    "\ufeff" +
    [h.map(q).join(";")]
      .concat(
        S.tasks
          .slice()
          .sort(byEnd)
          .map((t) =>
            [
              t.uf,
              t.name,
              t.tipo,
              t.start,
              t.end,
              t.prio,
              t.estado,
              t.peso,
              t.nota,
              t.obs,
            ]
              .map(q)
              .join(";"),
          ),
      )
      .join("\r\n");
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "tasques.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (e) {}
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const a = b.dataset.act,
    id = b.dataset.id;
  if (a === "v") {
    V = b.dataset.v;
    render();
  } else if (a === "new") openEdit(null);
  else if (a === "edit") openEdit(id);
  else if (a === "save") saveTask();
  else if (a === "close") $("#dlg").close();
  else if (a === "close2") $("#dlg2").close();
  else if (a === "st") {
    S.tasks.find((t) => t.id === id).estado = b.dataset.v;
    save();
    render();
  } else if (a === "fe") {
    F.estado = b.dataset.v;
    render();
  } else if (a === "shexp") exportShared();
  else if (a === "bkx") exportBackup();
  else if (a === "bki") $("#fileBk").click();
  else if (a === "imp") $("#file").click();
  else if (a === "exp") exportCSV();
  else if (a === "pvok") applyImport();
  else if (a === "pvck") PV[b.dataset.i].ok = b.checked;
  else if (a === "del") {
    if (b.dataset.s) {
      S.tasks = S.tasks.filter((t) => t.id !== cur);
      save();
      render();
      $("#dlg").close();
      delete b.dataset.s;
    } else {
      b.dataset.s = 1;
      b.textContent = "Segur? Prem una altra vegada";
    }
  }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "fuf") {
    F.uf = t.value;
    render();
  } else if (t.id === "fex") {
    F.ex = t.checked;
    if (t.checked) F.nex = false;
    render();
  } else if (t.id === "fnex") {
    F.nex = t.checked;
    if (t.checked) F.ex = false;
    render();
  } else if (t.dataset.act === "pvuf") PV[t.dataset.i].uf = t.value;
  else if (t.id === "fileBk" && t.files[0]) {
    t.files[0].text().then(importBackup);
    t.value = "";
  } else if (t.id === "file" && t.files[0]) {
    t.files[0].text().then(importICS);
    t.value = "";
  }
});
function fillSelects() {
  $("#ufSel").innerHTML =
    '<option value="">Sense UF</option>' +
    D.ufs.map((u) => `<option>${esc(u)}</option>`).join("");
  $("#tipoSel").innerHTML = D.tipos
    .map((t) => `<option>${esc(t)}</option>`)
    .join("");
}
(async function init() {
  try {
    Object.assign(
      D,
      await (await fetch("config.json", { cache: "no-store" })).json(),
    );
  } catch (e) {
    $("#list").innerHTML =
      "<p class=\"note\">No s'ha pogut carregar config.json. Obre la web des de l'enllaç publicat, no des del fitxer.</p>";
    return;
  }
  fillSelects();
  let had = null;
  try {
    had = localStorage.getItem("tareas");
    if (had) S = JSON.parse(had);
  } catch (e) {}
  if (ADMIN) {
    $("#bShare").hidden = false;
    $("#adm").hidden = false;
  }
  render();
  sync(had);
})();
