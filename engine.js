/* Garage engine: booking slots, quote drafts and totals, status messages, late parts, FAQ.
   Plain JavaScript, no dependencies, no network. Every figure is computed here, in code.
   Works in the browser (window.GarageEngine) and in Node (require("./engine.js")). */
(function (global) {
  "use strict";

  /* ---------- Dates and times (local time, "YYYY-MM-DD" and "HH:MM" strings) ---------- */

  const pad = (n) => String(n).padStart(2, "0");
  const toMin = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; };
  const fromMin = (m) => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  const isoDate = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const parseIso = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (iso, n) => { const d = parseIso(iso); d.setDate(d.getDate() + n); return isoDate(d); };
  const nowMinutes = (d) => d.getHours() * 60 + d.getMinutes();
  const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  /* ---------- Statuses (F3) ---------- */

  const STATUSES = [
    { key: "booked", label: "Booked" },
    { key: "received", label: "Car received" },
    { key: "waiting_parts", label: "Waiting for parts" },
    { key: "in_progress", label: "In progress" },
    { key: "ready", label: "Ready" },
    { key: "collected", label: "Collected" },
  ];
  // Only these changes send a message (PRD section 5). "In progress" and "Collected" do not,
  // so customers are not flooded with messages (PRD section 10).
  const NOTIFY = { received: true, waiting_parts: true, ready: true };
  const statusLabel = (key) => (STATUSES.find((s) => s.key === key) || { label: key }).label;
  const isActive = (a) => a.status !== "cancelled";

  /* ---------- Opening hours ---------- */

  function openingPeriods(garage, dateIso) {
    if ((garage.closedDates || []).includes(dateIso)) return [];
    return garage.openingHours[parseIso(dateIso).getDay()] || [];
  }

  function hoursSummary(garage) {
    const fmt = (p) => (p.length ? p.map(([o, c]) => o + "–" + c).join(", ") : "closed");
    const order = [1, 2, 3, 4, 5, 6, 0];
    const groups = [];
    for (const d of order) {
      const text = fmt(garage.openingHours[d] || []);
      const last = groups[groups.length - 1];
      if (last && last.text === text) last.to = d; else groups.push({ from: d, to: d, text });
    }
    return groups.map((g) => (g.from === g.to ? DAY_NAMES[g.from] : DAY_NAMES[g.from] + "–" + DAY_NAMES[g.to]) + " " + g.text).join("; ");
  }

  /* ---------- Booking (F1) ---------- */

  // Start times still free for a job on a day. capacity = jobs allowed at the same time
  // (garage.onlineCapacity for customers, garage.bays for the owner).
  function availableSlots(garage, catalog, appointments, jobKey, dateIso, now, capacity) {
    const job = catalog.jobs[jobKey];
    if (!job) return [];
    const cap = capacity == null ? garage.onlineCapacity : capacity;
    const today = isoDate(now);
    if (dateIso < today || dateIso > addDays(today, garage.bookingHorizonDays)) return [];
    const earliest = dateIso === today ? nowMinutes(now) + (garage.leadMinutes || 0) : 0;
    const sameDay = appointments.filter((a) => a.date === dateIso && isActive(a));
    const out = [];
    for (const [open, close] of openingPeriods(garage, dateIso)) {
      for (let t = toMin(open); t + job.duration <= toMin(close); t += garage.slotStep) {
        if (t < earliest) continue;
        const busy = sameDay.filter((a) => toMin(a.start) < t + job.duration && t < toMin(a.end)).length;
        if (busy < cap) out.push(fromMin(t));
      }
    }
    return out;
  }

  // Days a customer can pick: open days within the booking horizon.
  function bookingDays(garage, now) {
    const today = isoDate(now);
    const days = [];
    for (let i = 0; i <= garage.bookingHorizonDays; i++) {
      const d = addDays(today, i);
      if (openingPeriods(garage, d).length) days.push(d);
    }
    return days;
  }

  // French plates since 2009: AB-123-CD. Older formats are kept as typed, in capitals.
  function normalizePlate(raw) {
    const s = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const m = s.match(/^([A-Z]{2})(\d{3})([A-Z]{2})$/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : String(raw || "").toUpperCase().trim();
  }

  function createBooking(garage, catalog, appointments, req, now) {
    const errors = [];
    const job = catalog.jobs[req.jobKey];
    if (!job) errors.push("Choose a type of job.");
    if (!String(req.name || "").trim()) errors.push("Enter a name.");
    if (String(req.phone || "").replace(/\D/g, "").length < 9) errors.push("Enter a phone number so we can send updates.");
    if (!String(req.plate || "").trim()) errors.push("Enter the registration number.");
    if (req.source !== "phone" && !req.consent) errors.push("Please accept the use of your details for this booking.");
    if (job) {
      const cap = req.source === "phone" ? garage.bays : garage.onlineCapacity;
      if (!req.date || !req.start) errors.push("Choose a day and a time.");
      else if (!availableSlots(garage, catalog, appointments, req.jobKey, req.date, now, cap).includes(req.start))
        errors.push("This slot is no longer available. Please pick another one.");
    }
    if (errors.length) return { ok: false, errors };
    const at = now.toISOString();
    return {
      ok: true,
      appointment: {
        id: req.id,
        jobKey: req.jobKey,
        date: req.date,
        start: req.start,
        end: fromMin(toMin(req.start) + job.duration),
        customer: { name: req.name.trim(), phone: req.phone.trim(), email: String(req.email || "").trim() },
        plate: normalizePlate(req.plate),
        modelKey: req.modelKey || "",
        modelText: String(req.modelText || "").trim(),
        notes: String(req.notes || "").trim(),
        status: "booked",
        source: req.source || "online",
        createdAt: at,
        history: [{ status: "booked", at }],
      },
    };
  }

  /* ---------- Quotes (F2) ---------- */

  // Draft built from the repair type, the parts list and standard labour times.
  // It is only a draft: the owner edits and approves it before it can be sent.
  function draftQuote(catalog, jobKey, modelKey) {
    const job = catalog.jobs[jobKey];
    if (!job) throw new Error("Unknown job: " + jobKey);
    const knownModel = !!catalog.models[modelKey];
    const hours = job.labour[modelKey] != null ? job.labour[modelKey] : job.labour.default;
    const partsDef = job.parts[modelKey] || job.parts.default || null;
    const warnings = [];
    if (!knownModel) warnings.push("Model not in the catalog: the labour time is the generic value. Check it.");
    if (!partsDef) warnings.push("No parts list for this model: add the parts by hand.");
    const lines = (partsDef || []).map((p) => {
      const part = catalog.parts[p.part];
      return { kind: "part", partKey: p.part, ref: part.ref, label: part.label, qty: p.qty, unitPrice: part.price, supplier: part.supplier };
    });
    lines.push({ kind: "labour", label: "Labour: " + job.label.toLowerCase(), qty: hours, unitPrice: catalog.labourRate });
    return { jobKey, modelKey: modelKey || "", lines, warnings, prefilled: knownModel && !!partsDef };
  }

  function quoteTotals(lines, vatRate) {
    const amounts = lines.map((l) => round2((Number(l.qty) || 0) * (Number(l.unitPrice) || 0)));
    const parts = round2(amounts.reduce((s, a, i) => s + (lines[i].kind === "part" ? a : 0), 0));
    const labour = round2(amounts.reduce((s, a, i) => s + (lines[i].kind === "labour" ? a : 0), 0));
    const net = round2(amounts.reduce((s, a) => s + a, 0));
    const vat = round2(net * vatRate);
    return { amounts, parts, labour, net, vat, total: round2(net + vat) };
  }

  // A quote can be sent only once the owner has approved it (PRD section 7).
  function canSendQuote(quote) {
    return quote.state === "approved";
  }

  /* ---------- Parts on order (F4, F5) ---------- */

  function partsFromQuote(quote, catalog, appointmentId, todayIso) {
    return quote.lines.filter((l) => l.kind === "part" && Number(l.qty) > 0).map((l) => {
      const sup = catalog.suppliers[l.supplier] || { deliveryDays: 2 };
      return {
        ref: l.ref || "", label: l.label, qty: Number(l.qty), supplier: l.supplier || "",
        appointmentId, orderedOn: todayIso, expectedOn: addDays(todayIso, sup.deliveryDays), receivedOn: null,
      };
    });
  }

  const isLate = (part, todayIso) => !part.receivedOn && part.expectedOn < todayIso;

  // Parts list as the owner sees it: late ones first, then by expected date.
  function partsReport(parts, appointments, todayIso) {
    const late = parts.filter((p) => isLate(p, todayIso));
    const lateAppointmentIds = new Set(late.map((p) => p.appointmentId).filter(Boolean));
    const rows = parts.slice().sort((a, b) =>
      (isLate(b, todayIso) - isLate(a, todayIso)) || (!!a.receivedOn - !!b.receivedOn) || a.expectedOn.localeCompare(b.expectedOn));
    const byId = new Map(appointments.map((a) => [a.id, a]));
    return { rows: rows.map((p) => ({ part: p, late: isLate(p, todayIso), appointment: byId.get(p.appointmentId) || null })), late, lateAppointmentIds };
  }

  /* ---------- Status messages (F3) ---------- */

  // A message created in quiet hours waits until they end (PRD section 10).
  function deliveryTime(now, quiet) {
    if (!quiet) return new Date(now);
    const m = nowMinutes(now), s = toMin(quiet.start), e = toMin(quiet.end);
    const inQuiet = s > e ? (m >= s || m < e) : (m >= s && m < e);
    if (!inQuiet) return new Date(now);
    const d = new Date(now);
    if (s > e && m >= s) d.setDate(d.getDate() + 1);
    d.setHours(Math.floor(e / 60), e % 60, 0, 0);
    return d;
  }

  function statusMessageText(appt, statusKey, garage, catalog, extra) {
    const first = appt.customer.name.split(/\s+/)[0];
    const car = (catalog.models[appt.modelKey] || appt.modelText || "car") + " " + appt.plate;
    const sign = " " + garage.name + ", " + garage.phone;
    if (statusKey === "received") return `Hello ${first}, we have received your ${car}. We will keep you informed.${sign}`;
    if (statusKey === "waiting_parts") {
      const when = extra && extra.expectedOn ? ` The part is expected on ${extra.expectedOn}.` : "";
      return `Hello ${first}, the work on your ${car} is waiting for a part.${when} We will tell you as soon as it arrives.${sign}`;
    }
    if (statusKey === "ready") return `Hello ${first}, your ${car} is ready. You can collect it during opening hours (${hoursSummary(garage)}).${sign}`;
    return null;
  }

  // One tap = one call: returns the updated appointment and the message to send, if any.
  function changeStatus(appt, statusKey, garage, catalog, now, extra) {
    if (!STATUSES.some((s) => s.key === statusKey)) throw new Error("Unknown status: " + statusKey);
    if (appt.status === statusKey) return { appointment: appt, message: null };
    const at = now.toISOString();
    const updated = Object.assign({}, appt, { status: statusKey, history: (appt.history || []).concat([{ status: statusKey, at }]) });
    let message = null;
    if (NOTIFY[statusKey]) {
      const deliverAt = deliveryTime(now, garage.quietHours);
      message = {
        appointmentId: appt.id, to: appt.customer.phone, channel: "SMS",
        text: statusMessageText(updated, statusKey, garage, catalog, extra),
        status: statusKey, createdAt: at, deliverAt: deliverAt.toISOString(),
        state: deliverAt <= now ? "sent" : "scheduled",
      };
    }
    return { appointment: updated, message };
  }

  // Status the mechanic most likely wants next: the big button on the workshop screen.
  function nextStatus(key) {
    const flow = ["booked", "received", "in_progress", "ready", "collected"];
    if (key === "waiting_parts") return "in_progress";
    const i = flow.indexOf(key);
    return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
  }

  /* ---------- Common questions (F6) ---------- */

  const strip = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const INTENTS = [
    { key: "status", words: ["ready", "pret", "prete", "status", "statut", "my car", "ma voiture", "finished", "fini", "done", "collect", "recuperer"] },
    { key: "hours", words: ["hour", "open", "close", "closing", "horaire", "ouvert", "ferme", "when are you", "saturday", "samedi", "sunday", "dimanche"] },
    { key: "address", words: ["address", "where", "located", "location", "adresse", "ou etes", "ou se trouve", "find you", "directions"] },
    { key: "booking", words: ["book", "appointment", "slot", "rendez", "rdv", "reserv", "booking", "available", "disponib"] },
    { key: "price", words: ["price", "cost", "quote", "how much", "devis", "prix", "tarif", "combien", "estimate"] },
    { key: "phone", words: ["phone", "call", "telephone", "number", "appeler", "joindre", "contact", "email"] },
    { key: "payment", words: ["pay", "card", "cash", "payment", "payer", "paiement", "cheque", "carte"] },
  ];
  const PLATE_RE = /\b([A-Z]{2})[\s-]?(\d{3})[\s-]?([A-Z]{2})\b/i;

  function detectIntent(question) {
    const q = strip(question);
    let best = null, bestScore = 0;
    for (const it of INTENTS) {
      const score = it.words.filter((w) => q.includes(w)).length;
      if (score > bestScore) { best = it.key; bestScore = score; }
    }
    return best;
  }

  // Answers from the garage's own data only. Unknown question: answered = false, so the
  // garage calls back between two jobs instead of a mechanic picking up the phone.
  function answerQuestion(question, garage, catalog, appointments) {
    const plateMatch = String(question).match(PLATE_RE);
    const intent = plateMatch ? "status" : detectIntent(question);
    const jobs = Object.values(catalog.jobs).map((j) => j.label.toLowerCase()).join(", ");
    switch (intent) {
      case "status": {
        if (!plateMatch) return { intent, answered: true, needsPlate: true, text: "Give me the registration number of the car (for example AB-123-CD) and I will tell you where it is." };
        const plate = normalizePlate(plateMatch[0]);
        const appt = appointments.filter((a) => a.plate === plate && isActive(a)).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start))[0];
        if (!appt) return { intent, answered: true, text: `I cannot find a car with the registration ${plate}. Check the number, or leave a message and the garage will call you back.` };
        const text = appt.status === "booked"
          ? `The car ${plate} is booked for ${appt.date} at ${appt.start}.`
          : appt.status === "ready" ? `Good news: the car ${plate} is ready. You can collect it during opening hours (${hoursSummary(garage)}).`
          : `The car ${plate} is at the garage. Current status: ${statusLabel(appt.status).toLowerCase()}. You will receive a message when it changes.`;
        return { intent, answered: true, text };
      }
      case "hours": return { intent, answered: true, text: `Opening hours: ${hoursSummary(garage)}.` };
      case "address": return { intent, answered: true, text: `${garage.name}, ${garage.address}.` };
      case "booking": return { intent, answered: true, action: "book", text: `You can book online right here, any time: choose the type of job (${jobs}), then a free slot. You will receive a confirmation.` };
      case "price": return { intent, answered: true, text: "Prices depend on the car. Book the job online and give your car model: the garage prepares a quote and sends it to you before any work starts." };
      case "phone": return { intent, answered: true, text: `Phone: ${garage.phone}. Email: ${garage.email}. The mechanics are often under a car, so booking online or asking here is quickest.` };
      case "payment": return { intent, answered: true, text: garage.paymentInfo };
      default: return { intent: null, answered: false, text: "I cannot answer that automatically. Leave your name and phone number below and the garage will call you back." };
    }
  }

  const api = {
    STATUSES, NOTIFY, statusLabel, nextStatus,
    toMin, fromMin, isoDate, parseIso, addDays, round2,
    openingPeriods, hoursSummary, availableSlots, bookingDays, normalizePlate, createBooking,
    draftQuote, quoteTotals, canSendQuote,
    partsFromQuote, isLate, partsReport,
    deliveryTime, statusMessageText, changeStatus,
    detectIntent, answerQuestion,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.GarageEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
