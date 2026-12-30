/* Engine tests: the four acceptance criteria of the PRD (section 8), then the other requirements.
   Run: node test_engine.js */
const assert = require("assert");
const E = require("./engine.js");
const DATA = require("./data/data.js");
const garage = DATA.garage, catalog = DATA.catalog;

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + e.message); }
}

// A fixed "now": Monday 4 January 2027, 09:00.
const NOW = new Date(2027, 0, 4, 9, 0);
const TODAY = E.isoDate(NOW);
const TUESDAY = "2027-01-05";
const customer = { name: "Claire Dupont", phone: "06 00 00 00 01", email: "claire@example.com", plate: "ab 123 cd", consent: true };

/* ---------- Acceptance criteria ---------- */

test("AC Booking: an oil change booked online appears in the planning and the slot is no longer offered", () => {
  const planning = [];
  const before = E.availableSlots(garage, catalog, planning, "oil_change", TUESDAY, NOW);
  assert.ok(before.includes("08:00"), "08:00 should be offered first");
  const r = E.createBooking(garage, catalog, planning, Object.assign({ id: "A1", jobKey: "oil_change", date: TUESDAY, start: "08:00", modelKey: "clio4" }, customer), NOW);
  assert.ok(r.ok, (r.errors || []).join(" "));
  planning.push(r.appointment);
  assert.strictEqual(planning.length, 1);
  assert.strictEqual(r.appointment.end, "09:00");
  assert.strictEqual(r.appointment.plate, "AB-123-CD");
  const after = E.availableSlots(garage, catalog, planning, "oil_change", TUESDAY, NOW);
  assert.ok(!after.includes("08:00"), "08:00 must no longer be offered");
  assert.ok(!after.includes("08:30"), "08:30 overlaps the booking and must not be offered");
  assert.ok(after.includes("09:00"), "09:00 is free again");
  const again = E.createBooking(garage, catalog, planning, Object.assign({ id: "A2", jobKey: "oil_change", date: TUESDAY, start: "08:00" }, customer), NOW);
  assert.ok(!again.ok, "booking the same slot twice must fail");
});

test("AC Quote draft: brake pads on a known model are pre-filled and editable", () => {
  const q = E.draftQuote(catalog, "brake_pads", "p208");
  assert.ok(q.prefilled);
  assert.deepStrictEqual(q.warnings, []);
  const parts = q.lines.filter((l) => l.kind === "part");
  const labour = q.lines.filter((l) => l.kind === "labour");
  assert.strictEqual(parts[0].ref, "BP-F-208");
  assert.strictEqual(labour.length, 1);
  assert.strictEqual(labour[0].qty, 0.8);
  assert.strictEqual(labour[0].unitPrice, 65);
  // 44.50 + 6.90 + 0.8 h x 65 = 103.40 net, VAT 20.68, total 124.08
  let t = E.quoteTotals(q.lines, garage.vatRate);
  assert.strictEqual(t.net, 103.4); assert.strictEqual(t.vat, 20.68); assert.strictEqual(t.total, 124.08);
  // The owner edits a line: totals follow.
  q.lines[0].unitPrice = 40;
  t = E.quoteTotals(q.lines, garage.vatRate);
  assert.strictEqual(t.net, 98.9);
  // Not approved: it cannot be sent.
  assert.strictEqual(E.canSendQuote({ state: "draft" }), false);
  assert.strictEqual(E.canSendQuote({ state: "approved" }), true);
});

test("AC Status message: a car marked ready sends a message to the customer", () => {
  const appt = E.createBooking(garage, catalog, [], Object.assign({ id: "A3", jobKey: "brake_pads", date: TUESDAY, start: "14:00", modelKey: "p208" }, customer), NOW).appointment;
  const r = E.changeStatus(Object.assign({}, appt, { status: "in_progress" }), "ready", garage, catalog, NOW);
  assert.strictEqual(r.appointment.status, "ready");
  assert.ok(r.message, "a message is created");
  assert.strictEqual(r.message.to, customer.phone);
  assert.strictEqual(r.message.state, "sent", "sent at once in opening hours");
  assert.ok(/ready/.test(r.message.text) && /AB-123-CD/.test(r.message.text));
});

test("AC Late part: a part past its delivery date and its appointment are highlighted", () => {
  const appts = [{ id: "A4", date: TODAY, start: "10:00", end: "11:30", status: "waiting_parts" }, { id: "A5", date: TODAY, start: "14:00", end: "15:00", status: "booked" }];
  const parts = [
    { ref: "BP-F-208", label: "Pads", appointmentId: "A4", orderedOn: "2026-12-30", expectedOn: "2027-01-02", receivedOn: null },
    { ref: "OIL", label: "Oil", appointmentId: "A5", orderedOn: TODAY, expectedOn: "2027-01-05", receivedOn: null },
    { ref: "OLD", label: "Received", appointmentId: "A5", orderedOn: "2026-12-20", expectedOn: "2026-12-22", receivedOn: "2026-12-22" },
  ];
  const rep = E.partsReport(parts, appts, TODAY);
  assert.strictEqual(rep.late.length, 1);
  assert.strictEqual(rep.rows[0].part.ref, "BP-F-208", "late part listed first");
  assert.ok(rep.rows[0].late);
  assert.strictEqual(rep.rows[0].appointment.id, "A4");
  assert.ok(rep.lateAppointmentIds.has("A4"));
  assert.ok(!rep.lateAppointmentIds.has("A5"));
});

/* ---------- Other requirements ---------- */

test("F1 slots stay within opening hours and skip closed days", () => {
  const slots = E.availableSlots(garage, catalog, [], "timing_belt", TUESDAY, NOW);
  assert.deepStrictEqual(slots, ["08:00", "14:00", "14:30"]); // 4 h jobs fit only from these times
  assert.deepStrictEqual(E.availableSlots(garage, catalog, [], "oil_change", "2027-01-10", NOW), []); // Sunday
  const sat = E.availableSlots(garage, catalog, [], "oil_change", "2027-01-09", NOW);
  assert.strictEqual(sat[sat.length - 1], "11:00");
  assert.ok(!E.bookingDays(garage, NOW).includes("2027-01-10"));
});

test("F1 no online booking in the past or less than one hour ahead", () => {
  const today = E.availableSlots(garage, catalog, [], "oil_change", TODAY, NOW);
  assert.strictEqual(today[0], "10:00");
  assert.deepStrictEqual(E.availableSlots(garage, catalog, [], "oil_change", "2027-01-01", NOW), []);
});

test("F1 owner bookings use all bays, online bookings one", () => {
  const appts = [{ id: "X", date: TUESDAY, start: "08:00", end: "09:00", status: "booked" }];
  assert.ok(!E.availableSlots(garage, catalog, appts, "oil_change", TUESDAY, NOW).includes("08:00"));
  assert.ok(E.availableSlots(garage, catalog, appts, "oil_change", TUESDAY, NOW, garage.bays).includes("08:00"));
  const cancelled = [{ id: "Y", date: TUESDAY, start: "08:00", end: "09:00", status: "cancelled" }];
  assert.ok(E.availableSlots(garage, catalog, cancelled, "oil_change", TUESDAY, NOW).includes("08:00"));
});

test("F1 booking checks required details and GDPR consent", () => {
  const r = E.createBooking(garage, catalog, [], { id: "Z", jobKey: "oil_change", date: TUESDAY, start: "08:00", name: "", phone: "12", plate: "", consent: false }, NOW);
  assert.ok(!r.ok);
  assert.strictEqual(r.errors.length, 4);
});

test("F2 unknown model: generic labour time, warnings, parts to add by hand", () => {
  const q = E.draftQuote(catalog, "brake_pads", "");
  assert.ok(!q.prefilled);
  assert.strictEqual(q.warnings.length, 2);
  assert.strictEqual(q.lines.length, 1);
  assert.strictEqual(q.lines[0].qty, 1.0);
});

test("F2 owner price changes are used by the next draft", () => {
  const cat = JSON.parse(JSON.stringify(catalog));
  cat.labourRate = 70; cat.parts.pads208.price = 40;
  const t = E.quoteTotals(E.draftQuote(cat, "brake_pads", "p208").lines, 0.2);
  assert.strictEqual(t.net, 102.9); // 40 + 6.90 + 0.8 x 70
});

test("F3 only received, waiting for parts and ready send a message; same status twice sends nothing", () => {
  const appt = { id: "A", plate: "AB-123-CD", modelKey: "clio4", customer: { name: "Paul Martin", phone: "0600000002" }, status: "booked", history: [] };
  assert.ok(E.changeStatus(appt, "received", garage, catalog, NOW).message);
  assert.strictEqual(E.changeStatus(appt, "in_progress", garage, catalog, NOW).message, null);
  assert.strictEqual(E.changeStatus(appt, "collected", garage, catalog, NOW).message, null);
  assert.strictEqual(E.changeStatus(appt, "booked", garage, catalog, NOW).message, null);
  const w = E.changeStatus(appt, "waiting_parts", garage, catalog, NOW, { expectedOn: "2027-01-06" });
  assert.ok(/2027-01-06/.test(w.message.text));
});

test("F3 messages in quiet hours wait until 08:00", () => {
  const appt = { id: "A", plate: "AB-123-CD", modelKey: "", modelText: "Fiat Panda", customer: { name: "Paul", phone: "0600000002" }, status: "in_progress", history: [] };
  const late = new Date(2027, 0, 4, 21, 15);
  const r = E.changeStatus(appt, "ready", garage, catalog, late);
  assert.strictEqual(r.message.state, "scheduled");
  assert.strictEqual(new Date(r.message.deliverAt).getTime(), new Date(2027, 0, 5, 8, 0).getTime());
  const early = E.deliveryTime(new Date(2027, 0, 5, 6, 30), garage.quietHours);
  assert.strictEqual(early.getTime(), new Date(2027, 0, 5, 8, 0).getTime());
  assert.ok(/Fiat Panda/.test(r.message.text));
});

test("F4 parts ordered from a quote get a delivery date from the supplier", () => {
  const q = E.draftQuote(catalog, "brake_pads", "golf7");
  const parts = E.partsFromQuote(q, catalog, "A9", TODAY);
  assert.strictEqual(parts.length, 2);
  assert.strictEqual(parts[0].expectedOn, "2027-01-07"); // national wholesaler: 3 days
  assert.strictEqual(parts[1].expectedOn, "2027-01-05"); // local distributor: 1 day
});

test("F6 common questions get an automatic answer", () => {
  const ask = (q, appts) => E.answerQuestion(q, garage, catalog, appts || []);
  assert.strictEqual(ask("What are your opening hours?").intent, "hours");
  assert.ok(/Mon–Fri 08:00–12:00, 14:00–18:30; Sat 08:00–12:00; Sun closed/.test(ask("Are you open on Saturday?").text));
  assert.strictEqual(ask("Quelle est votre adresse ?").intent, "address");
  assert.strictEqual(ask("Can I book an appointment?").action, "book");
  assert.strictEqual(ask("Is my car ready?").needsPlate, true);
  const appts = [{ id: "A", plate: "AB-123-CD", date: TODAY, start: "08:00", status: "ready" }];
  assert.ok(/ready/.test(ask("ab123cd", appts).text));
  assert.strictEqual(ask("Do you sell bicycles?").answered, false);
});

test("Hours summary is readable", () => {
  assert.strictEqual(E.hoursSummary(garage), "Mon–Fri 08:00–12:00, 14:00–18:30; Sat 08:00–12:00; Sun closed");
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
