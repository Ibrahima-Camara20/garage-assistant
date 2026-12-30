/* Garage Assistant: interface. All business rules live in engine.js; this file only
   keeps the state (browser local storage), draws the screens and wires the buttons. */
(function () {
  "use strict";
  const E = window.GarageEngine;
  const STORE = "garage-assistant-v1";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (x) => (Number(x) || 0).toLocaleString("en-GB", { style: "currency", currency: "EUR" });
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const now = () => new Date();
  const today = () => E.isoDate(now());
  const fmtDay = (iso) => E.parseIso(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const fmtDateTime = (isoTs) => new Date(isoTs).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  let S = null;              // whole state, saved to local storage
  const UI = { bDate: null, bStart: null, quoteId: null, newApptId: null };

  /* ---------------- State ---------------- */

  function uid(prefix) { S.seq[prefix] = (S.seq[prefix] || 0) + 1; return prefix + "-" + String(S.seq[prefix]).padStart(4, "0"); }
  function save() { localStorage.setItem(STORE, JSON.stringify(S)); }
  function load() {
    try { const raw = localStorage.getItem(STORE); if (raw) { S = JSON.parse(raw); return; } } catch (e) { /* ignore broken storage */ }
    S = seed();
    save();
  }

  function nextOpenDay(garage, fromIso, n) {
    let d = fromIso, found = 0;
    for (let i = 0; i < 30; i++) { d = E.addDays(d, 1); if (E.openingPeriods(garage, d).length && ++found === n) return d; }
    return E.addDays(fromIso, n);
  }

  // Demo data, built around today's date so that every screen has something to show.
  function seed() {
    const st = { garage: clone(window.GARAGE_DATA.garage), catalog: clone(window.GARAGE_DATA.catalog),
      appointments: [], quotes: [], parts: [], messages: [], callbacks: [], calls: [], faq: [], seq: {} };
    S = st;
    const t = today(), d1 = nextOpenDay(st.garage, t, 1), d2 = nextOpenDay(st.garage, t, 2);
    const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    const mk = (jobKey, date, start, name, phone, plate, modelKey, status, source) => {
      const job = st.catalog.jobs[jobKey];
      const a = { id: uid("A"), jobKey, date, start, end: E.fromMin(E.toMin(start) + job.duration),
        customer: { name, phone, email: "" }, plate, modelKey, modelText: "", notes: "", status, source,
        createdAt: ago(72), history: [{ status: "booked", at: ago(72) }] };
      if (status !== "booked") a.history.push({ status, at: ago(2) });
      st.appointments.push(a);
      return a;
    };
    const a1 = mk("service", t, "08:00", "Paul Martin", "06 00 00 00 11", "AB-123-CD", "clio4", "in_progress", "phone");
    const a2 = mk("brake_pads", t, "09:30", "Claire Dupont", "06 00 00 00 12", "EF-456-GH", "p208", "waiting_parts", "online");
    mk("oil_change", t, "14:00", "Karim Benali", "06 00 00 00 13", "IJ-789-KL", "c3", "booked", "online");
    const a4 = mk("timing_belt", d1, "08:00", "Sophie Laurent", "06 00 00 00 14", "MN-012-OP", "golf7", "booked", "phone");
    mk("tyres", d2, "14:00", "Lucas Petit", "06 00 00 00 15", "QR-345-ST", "sandero2", "booked", "online");

    // A quote already sent for the brake job, and one for the timing belt still to check.
    const q2 = E.draftQuote(st.catalog, "brake_pads", "p208");
    st.quotes.push(Object.assign({ id: uid("Q"), appointmentId: a2.id, state: "sent", createdAt: ago(50), approvedAt: ago(49.5), sentAt: ago(49.4), partsOrdered: true }, q2));
    const q4 = E.draftQuote(st.catalog, "timing_belt", "golf7");
    st.quotes.push(Object.assign({ id: uid("Q"), appointmentId: a4.id, state: "draft", createdAt: ago(1), approvedAt: null, sentAt: null, partsOrdered: false }, q4));

    // Parts: the brake pads are late (expected yesterday), the belt kit arrives tomorrow.
    const yesterday = E.addDays(t, -1);
    st.parts.push({ id: uid("P"), ref: "BP-F-208", label: "Front brake pads, 208", qty: 1, supplier: "local", appointmentId: a2.id, orderedOn: E.addDays(t, -3), expectedOn: yesterday, receivedOn: null });
    st.parts.push({ id: uid("P"), ref: "CHEM-BRK-500", label: "Brake cleaner (500 ml)", qty: 1, supplier: "local", appointmentId: a2.id, orderedOn: E.addDays(t, -3), expectedOn: E.addDays(t, -2), receivedOn: E.addDays(t, -2) });
    st.parts.push({ id: uid("P"), ref: "TB-KIT-GOLF7", label: "Timing belt kit + water pump, Golf VII", qty: 1, supplier: "national", appointmentId: a4.id, orderedOn: E.addDays(t, -2), expectedOn: E.addDays(t, 1), receivedOn: null });
    st.parts.push({ id: uid("P"), ref: "FLT-AIR-STD", label: "Air filter", qty: 1, supplier: "local", appointmentId: a1.id, orderedOn: E.addDays(t, -1), expectedOn: t, receivedOn: t });

    const rcv = E.changeStatus(Object.assign({}, a2, { status: "booked" }), "received", st.garage, st.catalog, new Date(Date.now() - 2.5 * 3600e3));
    st.messages.push(Object.assign({ id: uid("M") }, rcv.message, { state: "sent" }));
    return st;
  }

  /* ---------------- Small helpers ---------------- */

  function toast(text) {
    const el = $("toast"); el.textContent = text; el.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 3200);
  }
  const apptById = (id) => S.appointments.find((a) => a.id === id);
  const modelName = (a) => S.catalog.models[a.modelKey] || a.modelText || "Model not given";
  const jobLabel = (k) => (S.catalog.jobs[k] || { label: k }).label;
  const statusPill = (k) => `<span class="status ${k}">${esc(E.statusLabel(k))}</span>`;
  const options = (pairs, sel) => pairs.map(([v, l]) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(l)}</option>`).join("");
  const jobOptions = (sel) => options(Object.entries(S.catalog.jobs).map(([k, j]) => [k, j.label]), sel);
  const modelOptions = (sel, otherLabel) => options(Object.entries(S.catalog.models).concat([["", otherLabel || "Other model"]]), sel);
  const lateReport = () => E.partsReport(S.parts, S.appointments, today());

  function pushMessage(msg) {
    const m = Object.assign({ id: uid("M") }, msg);
    S.messages.push(m);
    return m;
  }
  // Messages that are not about a status change (booking confirmation, quote) follow the same quiet hours.
  function queueText(appt, to, text, kind) {
    const n = now(), at = E.deliveryTime(n, S.garage.quietHours);
    return pushMessage({ appointmentId: appt ? appt.id : null, to, channel: "SMS", text, status: kind,
      createdAt: n.toISOString(), deliverAt: at.toISOString(), state: at <= n ? "sent" : "scheduled" });
  }
  const sentNote = (m) => (m.state === "sent" ? "SMS sent to the customer." : "SMS scheduled for " + fmtDateTime(m.deliverAt) + " (quiet hours).");

  /* ---------------- Tabs ---------------- */

  function showTab(name) {
    if (!$("view-" + name)) name = "customer";
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === "view-" + name));
    if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
    renderAll();
  }

  function renderAll() {
    $("garageName").textContent = S.garage.name;
    document.title = S.garage.name + ": appointments and quotes";
    const rep = lateReport();
    $("badgePlanning").textContent = S.appointments.filter((a) => a.date === today() && a.status !== "cancelled").length || "";
    $("badgeQuotes").textContent = S.quotes.filter((q) => q.state !== "sent").length || "";
    $("badgeParts").textContent = rep.late.length || "";
    $("badgeMessages").textContent = S.callbacks.filter((c) => !c.done).length || "";
    renderBooking(); renderWorkshop(rep); renderPlanning(rep); renderQuotes(); renderParts(rep); renderMessages(); renderPilot(rep);
  }

  /* ---------------- Customer: booking (F1) ---------------- */

  function initBooking() {
    $("bJob").innerHTML = jobOptions("oil_change");
    $("bModel").innerHTML = modelOptions("clio4", "Other model");
    $("bJob").addEventListener("change", () => { UI.bStart = null; renderBooking(); });
    $("bModel").addEventListener("change", () => $("bModelOtherWrap").classList.toggle("hidden", $("bModel").value !== ""));
    $("bDays").addEventListener("click", (e) => { const b = e.target.closest(".day"); if (!b || b.disabled) return; UI.bDate = b.dataset.d; UI.bStart = null; renderBooking(); });
    $("bSlots").addEventListener("click", (e) => { const b = e.target.closest(".slot"); if (!b) return; UI.bStart = b.dataset.t; renderBooking(); });
    $("bookForm").addEventListener("submit", onBook);
    $("privacyLink").addEventListener("click", (e) => { e.preventDefault(); $("privacy").showModal(); });
  }

  function renderBooking() {
    const jobKey = $("bJob").value, n = now();
    const job = S.catalog.jobs[jobKey];
    $("bDuration").textContent = job ? `(the job takes about ${job.duration >= 60 ? (job.duration / 60) + " h" : job.duration + " min"})` : "";
    const days = E.bookingDays(S.garage, n).slice(0, 14);
    const free = {};
    days.forEach((d) => { free[d] = E.availableSlots(S.garage, S.catalog, S.appointments, jobKey, d, n); });
    if (!UI.bDate || !free[UI.bDate] || !free[UI.bDate].length) UI.bDate = days.find((d) => free[d].length) || null;
    $("bDays").innerHTML = days.map((d) => {
      const dt = E.parseIso(d), full = !free[d].length;
      return `<button type="button" class="day${d === UI.bDate ? " sel" : ""}${full ? " full" : ""}" data-d="${d}" ${full ? "disabled" : ""}>${dt.toLocaleDateString("en-GB", { weekday: "short" })}<b>${dt.getDate()}</b>${dt.toLocaleDateString("en-GB", { month: "short" })}</button>`;
    }).join("");
    const slots = UI.bDate ? free[UI.bDate] : [];
    if (UI.bStart && !slots.includes(UI.bStart)) UI.bStart = null;
    $("bSlots").innerHTML = slots.length
      ? slots.map((t) => `<button type="button" class="slot${t === UI.bStart ? " sel" : ""}" data-t="${t}">${t}</button>`).join("")
      : `<span class="muted">No free slot in the next two weeks for this job. Please call the garage.</span>`;
  }

  function onBook(e) {
    e.preventDefault();
    const req = { id: uid("A"), jobKey: $("bJob").value, date: UI.bDate, start: UI.bStart, modelKey: $("bModel").value,
      modelText: $("bModel").value ? "" : $("bModelOther").value, name: $("bName").value, phone: $("bPhone").value,
      email: $("bEmail").value, plate: $("bPlate").value, notes: $("bNotes").value, consent: $("bConsent").checked, source: "online" };
    const r = E.createBooking(S.garage, S.catalog, S.appointments, req, now());
    if (!r.ok) { $("bErrors").innerHTML = r.errors.map(esc).join("<br>"); return; }
    $("bErrors").innerHTML = "";
    const a = r.appointment;
    S.appointments.push(a);
    UI.newApptId = a.id;
    queueText(a, a.customer.phone, `Hello ${a.customer.name.split(/\s+/)[0]}, your booking at ${S.garage.name} is confirmed: ${jobLabel(a.jobKey).toLowerCase()} on ${fmtDay(a.date)} at ${a.start}. ${S.garage.address}.`, "booked");
    save();
    $("bConfirm").innerHTML = `<b>Booked.</b> ${esc(jobLabel(a.jobKey))} on <b>${esc(fmtDay(a.date))} at ${a.start}</b> for ${esc(a.plate)}.<br>A confirmation has been sent to ${esc(a.customer.phone)}. You will also get a message when your car is received and when it is ready.`;
    $("bConfirm").classList.remove("hidden");
    ["bName", "bPhone", "bEmail", "bPlate", "bNotes", "bModelOther"].forEach((id) => { $(id).value = ""; });
    $("bConsent").checked = false;
    UI.bStart = null;
    renderAll();
    toast("Booking added to the garage planning.");
  }

  /* ---------------- Customer: questions (F6) ---------------- */

  function say(html, who) {
    const el = document.createElement("div");
    el.className = "msg " + who;
    el.innerHTML = html;
    $("thread").appendChild(el);
    $("thread").scrollTop = $("thread").scrollHeight;
    return el;
  }

  function initChat() {
    say(`Hello, this is the assistant of ${esc(S.garage.name)}. Ask about opening hours, the address or booking, or type your registration number to know where your car is.`, "bot");
    $("askForm").addEventListener("submit", (e) => { e.preventDefault(); ask($("askInput").value); $("askInput").value = ""; });
    $("suggest").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (c) ask(c.textContent); });
    $("thread").addEventListener("click", (e) => { if (e.target.closest("[data-go-book]")) { $("bJob").focus(); $("bookForm").scrollIntoView({ behavior: "smooth" }); } });
    $("callbackForm").addEventListener("submit", onCallback);
  }

  async function ask(q) {
    q = String(q || "").trim();
    if (!q) return;
    say(esc(q), "me");
    let r = E.answerQuestion(q, S.garage, S.catalog, S.appointments);
    if (!r.answered && S.garage.aiFaqUrl) r = await askAI(q, r);
    S.faq.push({ q, intent: r.intent, answered: r.answered, at: now().toISOString() });
    UI.lastQuestion = q;
    save();
    say(esc(r.text) + (r.action === "book" ? ` <button class="btn small" data-go-book>Book now</button>` : ""), "bot");
    $("callbackForm").classList.toggle("hidden", r.answered);
    renderPilot(lateReport());
  }

  // Optional: free-text questions sent to a back end that calls a language model with the
  // garage's details as context (see README). The API key must stay on the back end.
  async function askAI(q, fallback) {
    try {
      const res = await fetch(S.garage.aiFaqUrl, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, garage: { name: S.garage.name, address: S.garage.address, phone: S.garage.phone, hours: E.hoursSummary(S.garage), payment: S.garage.paymentInfo, jobs: Object.values(S.catalog.jobs).map((j) => j.label) } }) });
      const data = await res.json();
      if (res.ok && data.answer && !data.unknown) return { intent: "ai", answered: true, text: String(data.answer) };
    } catch (e) { /* fall back to the call-back request */ }
    return fallback;
  }

  function onCallback(e) {
    e.preventDefault();
    if (!$("cbName").value.trim() || !$("cbPhone").value.trim() || !$("cbConsent").checked) return;
    S.callbacks.push({ id: uid("C"), name: $("cbName").value.trim(), phone: $("cbPhone").value.trim(), question: UI.lastQuestion || "", at: now().toISOString(), done: false });
    save();
    $("callbackForm").reset();
    $("callbackForm").classList.add("hidden");
    say("Thank you. The garage will call you back as soon as a mechanic is free.", "bot");
    renderAll();
  }

  /* ---------------- Workshop: one tap status (F3) ---------------- */

  function workshopCars() {
    const t = today(), inGarage = ["received", "waiting_parts", "in_progress", "ready"];
    return S.appointments
      .filter((a) => a.status !== "cancelled" && (a.date === t || (a.date < t && inGarage.includes(a.status))))
      .sort((a, b) => (a.status === "collected") - (b.status === "collected") || (a.date + a.start).localeCompare(b.date + b.start));
  }

  function renderWorkshop(rep) {
    $("wDate").textContent = fmtDay(today());
    const cars = workshopCars();
    if (!cars.length) { $("wList").innerHTML = `<div class="empty">No car today.</div>`; return; }
    const buttons = [["received", "Received"], ["waiting_parts", "Waiting parts"], ["in_progress", "In progress"], ["ready", "Ready"], ["collected", "Collected"], ["booked", "Not arrived"]];
    $("wList").innerHTML = cars.map((a) => {
      const late = rep.lateAppointmentIds.has(a.id);
      const latePart = late ? rep.late.find((p) => p.appointmentId === a.id) : null;
      const nx = E.nextStatus(a.status);
      return `<div class="wcard${late ? " late" : ""}${a.status === "collected" ? " done" : ""}">
        <div class="wtop"><div><span class="plate">${esc(a.plate)}</span></div>${statusPill(a.status)}</div>
        <div><div class="wjob">${esc(jobLabel(a.jobKey))}</div>
          <div class="wmeta">${a.date !== today() ? esc(fmtDay(a.date)) + " · " : ""}${a.start}–${a.end} · ${esc(modelName(a))} · ${esc(a.customer.name)}</div>
          ${a.notes ? `<div class="wmeta">“${esc(a.notes)}”</div>` : ""}</div>
        ${latePart ? `<div class="alert">Late part: ${esc(latePart.label)}, expected ${esc(fmtDay(latePart.expectedOn))}</div>` : ""}
        ${nx ? `<button class="btn ${nx === "ready" ? "ok" : ""} next" data-id="${a.id}" data-s="${nx}">Tap: ${esc(E.statusLabel(nx))}</button>` : ""}
        <div class="wbtns">${buttons.map(([k, l]) => `<button class="btn ghost${a.status === k ? " cur" : ""}" data-id="${a.id}" data-s="${k}">${l}</button>`).join("")}</div>
      </div>`;
    }).join("");
  }

  function setStatus(id, statusKey) {
    const i = S.appointments.findIndex((a) => a.id === id);
    if (i < 0) return;
    const a = S.appointments[i];
    let extra = null;
    if (statusKey === "waiting_parts") {
      const pending = S.parts.filter((p) => p.appointmentId === id && !p.receivedOn).sort((x, y) => x.expectedOn.localeCompare(y.expectedOn));
      if (pending.length) extra = { expectedOn: fmtDay(pending[pending.length - 1].expectedOn) };
    }
    const r = E.changeStatus(a, statusKey, S.garage, S.catalog, now(), extra);
    if (r.appointment === a) return;
    S.appointments[i] = r.appointment;
    const m = r.message ? pushMessage(r.message) : null;
    save();
    renderAll();
    toast(`${a.plate}: ${E.statusLabel(statusKey)}. ` + (m ? sentNote(m) : "No message for this status."));
  }

  /* ---------------- Planning (F1, F5) ---------------- */

  function initPlanning() {
    $("pAddToggle").addEventListener("click", () => { $("pForm").classList.toggle("hidden"); refreshPhoneSlots(); });
    $("pJob").innerHTML = jobOptions("oil_change");
    $("pModel").innerHTML = modelOptions("clio4", "Other model");
    $("pDate").value = today();
    ["pJob", "pDate"].forEach((id) => $(id).addEventListener("change", refreshPhoneSlots));
    $("pForm").addEventListener("submit", onPhoneBooking);
    $("pDays").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-act]"); if (!b) return;
      const a = apptById(b.dataset.id);
      if (b.dataset.act === "quote") { $("qAppt").value = a.id; syncQuoteForm(); showTab("quotes"); }
      if (b.dataset.act === "cancel" && confirm(`Cancel the booking of ${a.plate} on ${fmtDay(a.date)} at ${a.start}?`)) {
        a.status = "cancelled"; a.history.push({ status: "cancelled", at: now().toISOString() }); save(); renderAll(); toast("Booking cancelled. The slot is free again.");
      }
    });
  }

  function refreshPhoneSlots() {
    const slots = E.availableSlots(S.garage, S.catalog, S.appointments, $("pJob").value, $("pDate").value, now(), S.garage.bays);
    $("pStart").innerHTML = slots.length ? options(slots.map((t) => [t, t])) : `<option value="">No free slot</option>`;
  }

  function onPhoneBooking(e) {
    e.preventDefault();
    const req = { id: uid("A"), jobKey: $("pJob").value, date: $("pDate").value, start: $("pStart").value, modelKey: $("pModel").value,
      modelText: $("pModel").value ? "" : $("pModelOther").value, name: $("pName").value, phone: $("pPhone").value, plate: $("pPlate").value, source: "phone" };
    const r = E.createBooking(S.garage, S.catalog, S.appointments, req, now());
    if (!r.ok) { $("pErrors").innerHTML = r.errors.map(esc).join("<br>"); return; }
    $("pErrors").innerHTML = "";
    S.appointments.push(r.appointment);
    UI.newApptId = r.appointment.id;
    save();
    ["pName", "pPhone", "pPlate", "pModelOther"].forEach((id) => { $(id).value = ""; });
    $("pForm").classList.add("hidden");
    renderAll();
    toast("Booking added.");
  }

  function renderPlanning(rep) {
    const t = today(), rows = [];
    for (let i = 0; i < 14; i++) {
      const d = E.addDays(t, i);
      const list = S.appointments.filter((a) => a.date === d && a.status !== "cancelled").sort((a, b) => a.start.localeCompare(b.start));
      const open = E.openingPeriods(S.garage, d).length;
      if (!list.length && !open) continue;
      rows.push(`<div class="pday"><h3>${i === 0 ? "Today, " : i === 1 ? "Tomorrow, " : ""}${esc(fmtDay(d))}${open ? "" : " (closed)"}</h3>${
        list.length ? list.map((a) => {
          const late = rep.lateAppointmentIds.has(a.id);
          const lp = late ? rep.late.filter((p) => p.appointmentId === a.id).map((p) => p.label).join(", ") : "";
          return `<div class="prow${late ? " late" : ""}${a.id === UI.newApptId ? " new" : ""}">
            <div><b>${a.start}</b>–${a.end}</div>
            <div><span class="plate">${esc(a.plate)}</span></div>
            <div><b>${esc(jobLabel(a.jobKey))}</b><span class="tag ${a.source === "online" ? "online" : ""}">${a.source === "online" ? "online" : "phone"}</span><br><span class="muted">${esc(modelName(a))}${late ? ` · <b style="color:var(--red)">late part: ${esc(lp)}</b>` : ""}</span></div>
            <div>${esc(a.customer.name)}<br><span class="muted">${esc(a.customer.phone)}</span></div>
            <div>${statusPill(a.status)}</div>
            <div><button class="btn small ghost" data-act="quote" data-id="${a.id}">Quote</button> <button class="btn small danger" data-act="cancel" data-id="${a.id}">Cancel</button></div>
          </div>`;
        }).join("") : `<div class="none">No appointment.</div>`}</div>`);
    }
    $("pDays").innerHTML = rows.join("");
  }

  /* ---------------- Quotes (F2) ---------------- */

  function initQuotes() {
    $("qJob").innerHTML = jobOptions("brake_pads");
    $("qModel").innerHTML = modelOptions("p208", "Other / unknown model");
    $("qAppt").addEventListener("change", syncQuoteForm);
    $("qNew").addEventListener("submit", (e) => { e.preventDefault(); newQuote(); });
    $("qList").addEventListener("click", (e) => { const li = e.target.closest("li[data-id]"); if (li) { UI.quoteId = li.dataset.id; renderQuotes(); } });
    $("qEditor").addEventListener("change", onQuoteEdit);
    $("qEditor").addEventListener("click", onQuoteClick);
  }

  function syncQuoteForm() {
    const a = apptById($("qAppt").value);
    if (!a) return;
    $("qJob").value = a.jobKey;
    $("qModel").value = S.catalog.models[a.modelKey] ? a.modelKey : "";
  }

  function newQuote() {
    const a = apptById($("qAppt").value) || null;
    const d = E.draftQuote(S.catalog, $("qJob").value, $("qModel").value);
    const q = Object.assign({ id: uid("Q"), appointmentId: a ? a.id : null, state: "draft", createdAt: now().toISOString(), approvedAt: null, sentAt: null, partsOrdered: false,
      customer: a ? null : { name: "", phone: "", plate: "" } }, d);
    S.quotes.push(q);
    UI.quoteId = q.id;
    save();
    renderAll();
  }

  const quoteCustomer = (q) => {
    const a = apptById(q.appointmentId);
    return a ? { name: a.customer.name, phone: a.customer.phone, plate: a.plate, appt: a } : Object.assign({ appt: null }, q.customer || {});
  };
  const quoteModel = (q) => S.catalog.models[q.modelKey] || (apptById(q.appointmentId) || {}).modelText || "model not given";

  function renderQuotes() {
    const active = S.appointments.filter((a) => a.status !== "cancelled" && a.status !== "collected" && (a.date >= E.addDays(today(), -7)))
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    const cur = $("qAppt").value;
    $("qAppt").innerHTML = `<option value="">No appointment (customer request)</option>` +
      options(active.map((a) => [a.id, `${fmtDay(a.date)} ${a.start} · ${a.plate} · ${jobLabel(a.jobKey)}`]), cur);
    const qs = S.quotes.slice().reverse();
    $("qList").innerHTML = qs.length ? qs.map((q) => {
      const c = quoteCustomer(q), t = E.quoteTotals(q.lines, S.garage.vatRate);
      return `<li data-id="${q.id}" class="${q.id === UI.quoteId ? "sel" : ""}"><span><b>${esc(q.id)}</b> ${esc(c.plate || c.name || "")}<br><span class="muted">${esc(jobLabel(q.jobKey))} · ${money(t.total)}</span></span><span class="qstate ${q.state}">${q.state}</span></li>`;
    }).join("") : `<li class="muted">No quote yet.</li>`;
    renderQuoteEditor();
  }

  function renderQuoteEditor() {
    const q = S.quotes.find((x) => x.id === UI.quoteId);
    if (!q) { $("qEditor").innerHTML = `<div class="empty">Pick an appointment and draft a quote, or open one from the list.</div>`; return; }
    const c = quoteCustomer(q), t = E.quoteTotals(q.lines, S.garage.vatRate), locked = q.state === "sent";
    const supplierOpts = (sel) => options(Object.entries(S.catalog.suppliers).map(([k, s]) => [k, s.label]).concat([["", "–"]]), sel);
    const dis = locked ? "disabled" : "";
    $("qEditor").innerHTML = `
      <div class="qhead"><div><h2>${esc(q.id)} · ${esc(jobLabel(q.jobKey))}</h2>
        <div class="muted">${esc(quoteModel(q))}${c.appt ? ` · appointment ${esc(fmtDay(c.appt.date))} ${c.appt.start}` : ""}</div></div>
        <span class="qstate ${q.state}" style="align-self:flex-start">${q.state}</span></div>
      ${c.appt ? `<p class="sub"><b>${esc(c.name)}</b> · ${esc(c.phone)} · <span class="plate" style="font-size:13px">${esc(c.plate)}</span></p>` : `
        <div class="grid4"><label>Customer name<input data-cust="name" value="${esc(c.name)}" ${dis}></label><label>Phone<input data-cust="phone" value="${esc(c.phone)}" ${dis}></label><label>Registration<input data-cust="plate" value="${esc(c.plate)}" ${dis}></label></div>`}
      ${q.warnings.length ? `<div class="warnbox">${q.warnings.map(esc).join("<br>")}</div>` : ""}
      ${q.prefilled && q.state === "draft" ? `<div class="okbox">Parts and labour pre-filled from ${esc(S.catalog.priceSource)} and your standard labour times. Check and change anything before approving.</div>` : ""}
      ${locked ? `<div class="okbox">Sent to the customer on ${esc(fmtDateTime(q.sentAt))}. A sent quote can no longer be changed: make a new one if needed.</div>` : ""}
      <div class="scroll"><table class="tbl">
        <tr><th>Type</th><th>Ref.</th><th>Description</th><th>Supplier</th><th class="num">Qty / h</th><th class="num">Unit price</th><th class="num">Amount</th><th></th></tr>
        ${q.lines.map((l, i) => `<tr>
          <td>${l.kind === "labour" ? "Labour" : "Part"}</td>
          <td>${l.kind === "part" ? `<input data-i="${i}" data-f="ref" value="${esc(l.ref)}" style="width:120px" ${dis}>` : ""}</td>
          <td><input data-i="${i}" data-f="label" value="${esc(l.label)}" ${dis}></td>
          <td>${l.kind === "part" ? `<select data-i="${i}" data-f="supplier" ${dis}>${supplierOpts(l.supplier || "")}</select>` : ""}</td>
          <td class="num"><input class="qty" type="number" step="${l.kind === "labour" ? "0.1" : "1"}" min="0" data-i="${i}" data-f="qty" value="${l.qty}" ${dis}></td>
          <td class="num"><input class="price" type="number" step="0.01" min="0" data-i="${i}" data-f="unitPrice" value="${l.unitPrice}" ${dis}></td>
          <td class="num">${money(t.amounts[i])}</td>
          <td>${locked ? "" : `<button class="btn small danger" data-act="del" data-i="${i}" title="Remove">✕</button>`}</td></tr>`).join("")}
      </table></div>
      ${locked ? "" : `<div class="qactions" style="justify-content:flex-start">
        <select id="qAddPart" style="width:auto;max-width:320px">${options(Object.entries(S.catalog.parts).map(([k, p]) => [k, `${p.label} (${money(p.price)})`]))}</select>
        <button class="btn ghost" data-act="addPart">+ Part from price list</button>
        <button class="btn ghost" data-act="addFree">+ Other part</button>
        <button class="btn ghost" data-act="addLabour">+ Labour</button></div>`}
      <div class="totals">
        <div><span>Parts</span><span>${money(t.parts)}</span></div>
        <div><span>Labour</span><span>${money(t.labour)}</span></div>
        <div><span>Total excl. VAT</span><span>${money(t.net)}</span></div>
        <div><span>VAT ${E.round2(S.garage.vatRate * 100)}%</span><span>${money(t.vat)}</span></div>
        <div class="grand"><span>Total incl. VAT</span><span>${money(t.total)}</span></div>
      </div>
      <div class="qactions">
        <button class="btn ghost" data-act="print">Print</button>
        ${q.state === "draft" ? `<button class="btn" data-act="approve" ${t.total > 0 ? "" : "disabled"}>Approve quote</button>` : ""}
        ${q.state === "approved" ? `<button class="btn ghost" data-act="unapprove">Back to draft</button><button class="btn ok" data-act="send">Send to customer</button>` : ""}
        ${q.state !== "draft" && c.appt && !q.partsOrdered && q.lines.some((l) => l.kind === "part") ? `<button class="btn ghost" data-act="order">Order the parts</button>` : ""}
      </div>
      <p class="fine" style="text-align:right">${q.state === "draft" ? "The quote can be sent only after you approve it." : q.partsOrdered ? "Parts ordered: see the Parts tab." : ""}</p>`;
  }

  function onQuoteEdit(e) {
    const q = S.quotes.find((x) => x.id === UI.quoteId);
    if (!q || q.state === "sent") return;
    const el = e.target;
    if (el.dataset.cust) { q.customer = q.customer || {}; q.customer[el.dataset.cust] = el.value; }
    else if (el.dataset.i != null && el.dataset.f) {
      const l = q.lines[Number(el.dataset.i)], f = el.dataset.f;
      l[f] = f === "qty" || f === "unitPrice" ? Math.max(0, Number(el.value) || 0) : el.value;
    } else return;
    if (q.state === "approved") { q.state = "draft"; q.approvedAt = null; toast("Quote changed: approve it again before sending."); }
    save();
    renderQuotes();
  }

  function onQuoteClick(e) {
    const b = e.target.closest("button[data-act]");
    const q = S.quotes.find((x) => x.id === UI.quoteId);
    if (!b || !q) return;
    const act = b.dataset.act, c = quoteCustomer(q);
    if (act === "del") q.lines.splice(Number(b.dataset.i), 1);
    if (act === "addPart") { const k = $("qAddPart").value, p = S.catalog.parts[k]; q.lines.splice(q.lines.findIndex((l) => l.kind === "labour") >>> 0, 0, { kind: "part", partKey: k, ref: p.ref, label: p.label, qty: 1, unitPrice: p.price, supplier: p.supplier }); }
    if (act === "addFree") q.lines.splice(q.lines.findIndex((l) => l.kind === "labour") >>> 0, 0, { kind: "part", ref: "", label: "Part", qty: 1, unitPrice: 0, supplier: "local" });
    if (act === "addLabour") q.lines.push({ kind: "labour", label: "Labour", qty: 0.5, unitPrice: S.catalog.labourRate });
    if (["del", "addPart", "addFree", "addLabour"].includes(act) && q.state === "approved") { q.state = "draft"; q.approvedAt = null; }
    if (act === "approve") { q.state = "approved"; q.approvedAt = now().toISOString(); toast("Quote approved. You can now send it."); }
    if (act === "unapprove") { q.state = "draft"; q.approvedAt = null; }
    if (act === "send") {
      if (!E.canSendQuote(q)) return;
      if (String(c.phone || "").replace(/\D/g, "").length < 9) { toast("Enter the customer's phone number first."); return; }
      const t = E.quoteTotals(q.lines, S.garage.vatRate);
      const m = queueText(c.appt, c.phone, `Hello ${String(c.name || "").split(/\s+/)[0]}, here is your quote ${q.id} from ${S.garage.name} for ${jobLabel(q.jobKey).toLowerCase()} on your ${quoteModel(q)} ${c.plate || ""}: ${money(t.total)} incl. VAT (parts ${money(t.parts)}, labour ${money(t.labour)}, excl. VAT). Reply YES to accept, or call us on ${S.garage.phone}.`, "quote");
      q.state = "sent"; q.sentAt = now().toISOString();
      toast("Quote sent. " + sentNote(m));
    }
    if (act === "order") {
      // A part already on order for this appointment is not ordered twice.
      const onOrder = (p) => S.parts.some((x) => x.appointmentId === p.appointmentId && !x.receivedOn && p.ref && x.ref === p.ref);
      const all = E.partsFromQuote(q, S.catalog, q.appointmentId, today());
      const parts = all.filter((p) => !onOrder(p)).map((p) => Object.assign({ id: uid("P") }, p));
      S.parts.push(...parts); q.partsOrdered = true;
      toast(`${parts.length} part line(s) added to the parts list with their expected delivery dates.` + (all.length > parts.length ? ` ${all.length - parts.length} already on order.` : ""));
    }
    if (act === "print") { printQuote(q); return; }
    save();
    renderAll();
  }

  function printQuote(q) {
    const c = quoteCustomer(q), t = E.quoteTotals(q.lines, S.garage.vatRate), g = S.garage;
    const w = window.open("", "_blank");
    if (!w) { toast("Allow pop-ups to print the quote."); return; }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(q.id)}</title><style>
      body{font-family:Arial,sans-serif;color:#111;margin:40px;font-size:13px} h1{font-size:22px;margin:0} table{width:100%;border-collapse:collapse;margin-top:20px}
      th,td{border-bottom:1px solid #ccc;padding:7px;text-align:left} .n{text-align:right} .tot{width:280px;margin-left:auto;margin-top:14px} .tot div{display:flex;justify-content:space-between;padding:4px 0}
      .g{font-weight:bold;font-size:16px;border-top:2px solid #111} .head{display:flex;justify-content:space-between}</style></head><body>
      <div class="head"><div><h1>${esc(g.name)}</h1>${esc(g.address)}<br>${esc(g.phone)} · ${esc(g.email)}</div>
      <div style="text-align:right"><h1>Quote ${esc(q.id)}</h1>${esc(fmtDay(today()))}<br>${q.state === "draft" ? "<b>DRAFT, not approved</b>" : ""}</div></div>
      <p><b>Customer:</b> ${esc(c.name || "")} · ${esc(c.phone || "")}<br><b>Vehicle:</b> ${esc(quoteModel(q))} ${esc(c.plate || "")}<br><b>Work:</b> ${esc(jobLabel(q.jobKey))}</p>
      <table><tr><th>Ref.</th><th>Description</th><th class="n">Qty / h</th><th class="n">Unit price</th><th class="n">Amount</th></tr>
      ${q.lines.map((l, i) => `<tr><td>${esc(l.ref || "")}</td><td>${esc(l.label)}</td><td class="n">${l.qty}</td><td class="n">${money(l.unitPrice)}</td><td class="n">${money(t.amounts[i])}</td></tr>`).join("")}</table>
      <div class="tot"><div><span>Total excl. VAT</span><span>${money(t.net)}</span></div><div><span>VAT ${E.round2(g.vatRate * 100)}%</span><span>${money(t.vat)}</span></div><div class="g"><span>Total incl. VAT</span><span>${money(t.total)}</span></div></div>
      <p style="margin-top:30px;color:#555">Quote valid 30 days. No work starts without your agreement.</p>
      <script>window.onload=function(){window.print()}<\/script></body></html>`);
    w.document.close();
  }

  /* ---------------- Parts (F4, F5) ---------------- */

  function initParts() {
    $("showReceived").addEventListener("change", () => renderParts(lateReport()));
    $("partsTable").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-recv]"); if (!b) return;
      const p = S.parts.find((x) => x.id === b.dataset.recv);
      p.receivedOn = today();
      const left = S.parts.filter((x) => x.appointmentId === p.appointmentId && !x.receivedOn).length;
      const a = apptById(p.appointmentId);
      save(); renderAll();
      toast(`${p.label} received.` + (a && !left ? ` All parts for ${a.plate} are in.` : ""));
    });
    $("partsTable").addEventListener("change", (e) => {
      const el = e.target; if (!el.dataset.exp) return;
      const p = S.parts.find((x) => x.id === el.dataset.exp);
      if (el.value) { p.expectedOn = el.value; save(); renderAll(); toast("Delivery date updated."); }
    });
    $("ptDate").value = E.addDays(today(), 1);
    $("partForm").addEventListener("submit", (e) => {
      e.preventDefault();
      S.parts.push({ id: uid("P"), ref: $("ptRef").value.trim(), label: $("ptLabel").value.trim(), qty: Number($("ptQty").value) || 1, supplier: $("ptSupplier").value,
        appointmentId: $("ptAppt").value || null, orderedOn: today(), expectedOn: $("ptDate").value, receivedOn: null });
      save(); $("ptLabel").value = ""; $("ptRef").value = ""; renderAll(); toast("Part order added.");
    });
  }

  function renderParts(rep) {
    const supplier = (k) => (S.catalog.suppliers[k] || { label: k || "–" }).label;
    $("ptSupplier").innerHTML = options(Object.entries(S.catalog.suppliers).map(([k, s]) => [k, s.label]), $("ptSupplier").value || "local");
    const cur = $("ptAppt").value;
    $("ptAppt").innerHTML = `<option value="">None (stock)</option>` + options(S.appointments.filter((a) => a.status !== "cancelled" && a.status !== "collected").map((a) => [a.id, `${fmtDay(a.date)} ${a.start} · ${a.plate}`]), cur);
    const rows = rep.rows.filter((r) => $("showReceived").checked || !r.part.receivedOn);
    $("partsTable").innerHTML = `<tr><th>Part</th><th>Ref.</th><th class="num">Qty</th><th>Supplier</th><th>Ordered</th><th>Expected</th><th>Appointment</th><th></th></tr>` +
      (rows.length ? rows.map(({ part: p, late, appointment: a }) => `<tr class="${late ? "late" : ""}${p.receivedOn ? " received" : ""}">
        <td><b>${esc(p.label)}</b>${late ? `<span class="ltag">LATE</span>` : ""}</td>
        <td>${esc(p.ref)}</td><td class="num">${p.qty}</td><td>${esc(supplier(p.supplier))}</td>
        <td>${esc(fmtDay(p.orderedOn))}</td>
        <td>${p.receivedOn ? esc(fmtDay(p.expectedOn)) : `<input type="date" data-exp="${p.id}" value="${p.expectedOn}" style="width:150px">`}</td>
        <td>${a ? `${late ? "<b>" : ""}${esc(fmtDay(a.date))} ${a.start} · <span class="plate" style="font-size:12px">${esc(a.plate)}</span> ${esc(jobLabel(a.jobKey))}${late ? "</b>" : ""}` : `<span class="muted">Stock</span>`}</td>
        <td>${p.receivedOn ? `<span class="muted">Received ${esc(fmtDay(p.receivedOn))}</span>` : `<button class="btn small" data-recv="${p.id}">Received</button>`}</td></tr>`).join("")
      : `<tr><td colspan="8" class="muted" style="padding:20px">No part waiting for delivery.</td></tr>`);
  }

  /* ---------------- Messages and call-backs ---------------- */

  function initMessages() {
    $("cbList").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-cb]"); if (!b) return;
      const c = S.callbacks.find((x) => x.id === b.dataset.cb); c.done = true; c.doneAt = now().toISOString(); save(); renderAll();
    });
  }

  function renderMessages() {
    $("quietLabel").textContent = S.garage.quietHours.start + " and " + S.garage.quietHours.end;
    const ms = S.messages.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const kind = { booked: "Booking confirmed", quote: "Quote", received: "Car received", waiting_parts: "Waiting for parts", ready: "Ready" };
    $("msgTable").innerHTML = `<tr><th>When</th><th>To</th><th>Type</th><th>Message</th><th>State</th></tr>` +
      (ms.length ? ms.map((m) => {
        const a = apptById(m.appointmentId);
        return `<tr><td style="white-space:nowrap">${esc(fmtDateTime(m.createdAt))}</td>
          <td style="white-space:nowrap">${a ? esc(a.customer.name) + "<br>" : ""}<span class="muted">${esc(m.to)}</span></td>
          <td>${esc(kind[m.status] || m.status)}</td><td>${esc(m.text)}</td>
          <td><span class="mstate ${m.state}">${m.state === "sent" ? "Sent" : "Scheduled " + esc(fmtDateTime(m.deliverAt))}</span></td></tr>`;
      }).join("") : `<tr><td colspan="5" class="muted" style="padding:20px">No message yet.</td></tr>`);
    const cbs = S.callbacks.slice().sort((a, b) => a.done - b.done || b.at.localeCompare(a.at));
    $("cbList").innerHTML = cbs.length ? cbs.map((c) => `<li class="${c.done ? "done" : ""}"><b>${esc(c.name)}</b> · ${esc(c.phone)} <span class="muted">· ${esc(fmtDateTime(c.at))}</span>
      <div class="q">“${esc(c.question)}”</div>${c.done ? `<span class="muted">Called back</span>` : `<button class="btn small" data-cb="${c.id}">Mark as called back</button>`}</li>`).join("")
      : `<li class="muted" style="border:0;padding:0">No request.</li>`;
  }

  // Scheduled messages go out when quiet hours end (checked every 30 seconds while the page is open).
  function deliverDue() {
    const n = now(); let changed = false;
    S.messages.forEach((m) => { if (m.state === "scheduled" && new Date(m.deliverAt) <= n) { m.state = "sent"; changed = true; } });
    if (changed) { save(); renderAll(); }
  }

  /* ---------------- Pilot: metrics (PRD section 9) ---------------- */

  function initPilot() {
    const log = (type) => { S.calls.push({ type, at: now().toISOString() }); save(); renderPilot(lateReport()); toast("Call logged."); };
    $("callAnswered").addEventListener("click", () => log("answered"));
    $("callMissed").addEventListener("click", () => log("missed"));
    $("callStatus").addEventListener("click", () => log("status"));
  }

  function renderPilot(rep) {
    const calls = S.calls, answered = calls.filter((c) => c.type !== "missed").length, missed = calls.filter((c) => c.type === "missed").length;
    const statusCalls = calls.filter((c) => c.type === "status").length;
    const online = S.appointments.filter((a) => a.source === "online").length;
    const faqOk = S.faq.filter((f) => f.answered).length;
    const statusMsgs = S.messages.filter((m) => E.NOTIFY[m.status]).length;
    const sent = S.quotes.filter((q) => q.sentAt);
    const avgMin = sent.length ? sent.reduce((s, q) => s + (new Date(q.sentAt) - new Date(q.createdAt)) / 60000, 0) / sent.length : null;
    const fmtDur = (m) => (m == null ? "–" : m < 60 ? Math.round(m) + " min" : (m / 60).toFixed(1) + " h");
    const tile = (k, v, d) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;
    $("tiles").innerHTML = [
      tile("Missed calls", calls.length ? Math.round((missed / calls.length) * 100) + "%" : "–", `${missed} missed of ${calls.length} logged`),
      tile('"Is my car ready?" calls', statusCalls, `${answered} calls answered in total`),
      tile("Online bookings", online, `${S.appointments.length - online} taken by phone or at the desk`),
      tile("Questions answered automatically", S.faq.length ? faqOk + " / " + S.faq.length : "0", `${S.callbacks.length} call-back requests`),
      tile("Status messages sent", statusMsgs, "each one is a call the customer does not need to make"),
      tile("Time to send a quote", fmtDur(avgMin), `average over ${sent.length} sent quote(s), from draft to sent`),
      tile("Cars blocked by a late part", rep.lateAppointmentIds.size, `${rep.late.length} late part line(s)`),
    ].join("");
    renderSettings();
  }

  /* ---------------- Settings: garage, labour times, prices (PRD 7 and 10) ---------------- */

  function initSettings() {
    $("garageForm").addEventListener("submit", saveGarage);
    $("labourTable").addEventListener("change", (e) => {
      const el = e.target; if (!el.dataset.job) return;
      const lab = S.catalog.jobs[el.dataset.job].labour, m = el.dataset.model;
      if (el.value === "" && m !== "default") delete lab[m];
      else if (Number(el.value) >= 0 && el.value !== "") lab[m] = Number(el.value);
      save(); toast("Labour time saved. New quotes will use it.");
    });
    $("priceTable").addEventListener("change", (e) => {
      const el = e.target, p = S.catalog.parts[el.dataset.part]; if (!p) return;
      if (el.dataset.f === "price") { if (el.value === "" || Number(el.value) < 0) return; p.price = Number(el.value); }
      else p[el.dataset.f] = el.value;
      save(); toast("Price list saved. New quotes will use it.");
    });
    $("anonymise").addEventListener("click", anonymise);
    $("exportData").addEventListener("click", exportData);
    $("resetDemo").addEventListener("click", () => {
      if (!confirm("Delete all data in this browser and reload the demo data?")) return;
      localStorage.removeItem(STORE); load(); UI.quoteId = null; renderAll(); fillGarageForm(); toast("Demo data reloaded.");
    });
    fillGarageForm();
  }

  function fillGarageForm() {
    const g = S.garage;
    $("gName").value = g.name; $("gPhone").value = g.phone; $("gAddress").value = g.address; $("gEmail").value = g.email;
    $("gHours").innerHTML = [1, 2, 3, 4, 5, 6, 0].map((d) => `<label>${DAY_LABELS[d]}<input data-day="${d}" value="${esc((g.openingHours[d] || []).map((p) => p.join("-")).join(", "))}"></label>`).join("");
    $("gOnline").value = g.onlineCapacity; $("gBays").value = g.bays;
    $("gQuietStart").value = g.quietHours.start; $("gQuietEnd").value = g.quietHours.end;
    $("gRate").value = S.catalog.labourRate; $("gVat").value = E.round2(g.vatRate * 100);
    $("gSource").value = S.catalog.priceSource; $("gClosed").value = (g.closedDates || []).join(", ");
  }

  function saveGarage(e) {
    e.preventDefault();
    const errors = [], hours = {};
    const HH = /^([01]\d|2[0-3]):[0-5]\d$/;
    document.querySelectorAll("#gHours input").forEach((inp) => {
      const d = inp.dataset.day, txt = inp.value.trim();
      hours[d] = [];
      if (!txt) return;
      for (const part of txt.split(",")) {
        const [o, c] = part.split("-").map((s) => s.trim());
        if (!HH.test(o || "") || !HH.test(c || "") || E.toMin(o) >= E.toMin(c)) { errors.push(`${DAY_LABELS[d]}: write periods like 08:00-12:00, 14:00-18:30.`); return; }
        hours[d].push([o, c]);
      }
    });
    const closed = $("gClosed").value.split(",").map((s) => s.trim()).filter(Boolean);
    if (closed.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) errors.push("Closed dates: use the format YYYY-MM-DD.");
    if (errors.length) { $("gErrors").innerHTML = errors.map(esc).join("<br>"); return; }
    $("gErrors").innerHTML = "";
    Object.assign(S.garage, { name: $("gName").value.trim() || S.garage.name, phone: $("gPhone").value.trim(), address: $("gAddress").value.trim(), email: $("gEmail").value.trim(),
      openingHours: hours, closedDates: closed, onlineCapacity: Math.max(1, Number($("gOnline").value) || 1), bays: Math.max(1, Number($("gBays").value) || 1),
      quietHours: { start: $("gQuietStart").value || "20:00", end: $("gQuietEnd").value || "08:00" }, vatRate: (Number($("gVat").value) || 0) / 100 });
    S.catalog.labourRate = Number($("gRate").value) || S.catalog.labourRate;
    S.catalog.priceSource = $("gSource").value.trim();
    save(); renderAll(); toast("Garage settings saved.");
  }

  function renderSettings() {
    const models = Object.entries(S.catalog.models);
    if (!document.activeElement || !$("labourTable").contains(document.activeElement)) {
      $("labourTable").innerHTML = `<tr><th>Job</th>${models.map(([, l]) => `<th>${esc(l)}</th>`).join("")}<th>Other</th></tr>` +
        Object.entries(S.catalog.jobs).map(([k, j]) => `<tr><td><b>${esc(j.label)}</b></td>${models.map(([m]) =>
          `<td><input type="number" step="0.1" min="0" data-job="${k}" data-model="${m}" value="${j.labour[m] != null ? j.labour[m] : ""}" placeholder="${j.labour.default}"></td>`).join("")}
          <td><input type="number" step="0.1" min="0" data-job="${k}" data-model="default" value="${j.labour.default}"></td></tr>`).join("");
    }
    if (!document.activeElement || !$("priceTable").contains(document.activeElement)) {
      $("priceTable").innerHTML = `<tr><th>Ref.</th><th>Part</th><th>Supplier</th><th class="num">Price</th></tr>` +
        Object.entries(S.catalog.parts).map(([k, p]) => `<tr><td>${esc(p.ref)}</td><td>${esc(p.label)}</td>
          <td><select data-part="${k}" data-f="supplier" style="width:auto">${options(Object.entries(S.catalog.suppliers).map(([s, v]) => [s, `${v.label} (${v.deliveryDays} d)`]), p.supplier)}</select></td>
          <td class="num"><input type="number" step="0.01" min="0" data-part="${k}" data-f="price" value="${p.price}"></td></tr>`).join("");
    }
    $("dataInfo").textContent = `${S.appointments.length} appointments, ${S.quotes.length} quotes, ${S.parts.length} part orders, ${S.messages.length} messages stored in this browser.`;
  }

  // GDPR: personal data is not kept longer than needed.
  function anonymise() {
    const limit = Date.now() - 30 * 86400e3; let n = 0;
    S.appointments.forEach((a) => {
      const last = a.history[a.history.length - 1];
      if (["collected", "cancelled"].includes(a.status) && new Date(last.at).getTime() < limit && a.customer.name !== "(anonymised)") {
        a.customer = { name: "(anonymised)", phone: "", email: "" }; a.plate = "–"; a.notes = ""; n++;
        S.messages.forEach((m) => { if (m.appointmentId === a.id) { m.to = ""; m.text = "(anonymised)"; } });
      }
    });
    const before = S.callbacks.length;
    S.callbacks = S.callbacks.filter((c) => !(c.done && new Date(c.doneAt || c.at).getTime() < limit));
    save(); renderAll();
    toast(`${n} appointment(s) anonymised, ${before - S.callbacks.length} old call-back request(s) deleted.`);
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `garage-data-${today()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------------- Start ---------------- */

  function init() {
    load();
    document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
    $("wList").addEventListener("click", (e) => { const b = e.target.closest("button[data-s]"); if (b) setStatus(b.dataset.id, b.dataset.s); });
    initBooking(); initChat(); initPlanning(); initQuotes(); initParts(); initMessages(); initPilot(); initSettings();
    deliverDue();
    setInterval(deliverDue, 30000);
    window.addEventListener("hashchange", () => showTab(location.hash.slice(1)));
    showTab(location.hash.slice(1) || "customer");
  }

  init();
})();
