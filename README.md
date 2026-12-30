# Garage Assistant: appointments and quotes

A static web app (works on GitHub Pages, no back end needed) for a small independent garage.
It follows the PRD *Appointments & Quotes Assistant for an Independent Garage* (course project PDF).

Customers book online and get automatic answers, so mechanics are not interrupted. The owner
gets quote drafts pre-filled from the price list and checks them before sending. Customers
receive a message when the car's status changes. Parts on order are tracked, and late parts
are flagged.

All rules and figures are computed in code (`engine.js`), never guessed.

## Screens

| Tab | Who | What it does |
|---|---|---|
| **Customer** | Customer | Book a slot by type of job (only free slots within opening hours). Ask questions: opening hours, address, booking, "is my car ready?" (by registration number). Unanswered questions become a call-back request. |
| **Workshop** | Mechanics | Today's cars as large cards. **One tap** changes the status (big buttons, usable with dirty hands). |
| **Planning** | Owner / receptionist | Next 14 days. Appointments waiting for a late part are shown in red. Add a booking taken by phone or at the desk. |
| **Quotes** | Owner | Draft from repair type + model: parts and standard labour times pre-filled. Every line can be edited. **Approve**, then **Send**. Order the parts from the quote. Print. |
| **Parts** | Owner | All parts on order with expected delivery date. Late parts first, with their appointment. Mark as received, change a delivery date. |
| **Messages** | Owner | Outbox of SMS sent to customers (simulated) and call-back requests. |
| **Pilot & settings** | Owner | Call log and metrics for the pilot. Garage details, opening hours, labour times, part prices. GDPR tools. |

## How the PRD is covered

| PRD | Where |
|---|---|
| F1 Online booking by type of job, within opening hours (Essential) | `availableSlots`, `createBooking` in `engine.js`; Customer tab |
| F2 Quote draft from repair type, parts, labour times; owner checks before sending (Essential) | `draftQuote`, `quoteTotals`, `canSendQuote`; Quotes tab |
| F3 Message to the customer when the status changes (Essential) | `changeStatus`; Workshop tab, Messages tab |
| F4 Parts on order with expected delivery date (Important) | `partsFromQuote`, `partsReport`; Parts tab |
| F5 Late part flagged, related appointment highlighted (Important) | `isLate`, `partsReport().lateAppointmentIds`; Parts, Planning, Workshop |
| F6 Automatic answers to common questions (Nice to have) | `answerQuestion`; Customer tab |
| §7 No quote sent automatically | Send is only possible once the quote is approved; any change sets it back to draft. A sent quote is locked. |
| §7 GDPR | Consent checkbox and privacy note, data kept in the browser, anonymise after 30 days, export |
| §7 One tap status | Workshop tab: one big "Tap: next status" button per car |
| §7 / §10 Prices the owner trusts and can adjust | Labour times and part prices are editable in Pilot & settings; new drafts use them |
| §10 Messages at the wrong moment | Only *car received*, *waiting for parts* and *ready* send a message. Messages created in quiet hours (20:00–08:00 by default) wait until the morning. |
| §9 How we will know it works | Pilot tiles: missed call rate, "is my car ready?" calls, online bookings, automatic answers, status messages, time to send a quote, cars blocked by late parts |
| §11 Open questions | The call log answers the first question during the pilot. The catalog (`data/data.js`) is where the garage records its frequent repairs, suppliers and delivery times. |

### Acceptance criteria (§8), checked by `test_engine.js`

- **Booking**: an oil change booked online appears in the planning, and that slot (and any slot overlapping it) is no longer offered.
- **Quote draft**: brake pads on a Peugeot 208 are pre-filled (pads, brake cleaner, 0.8 h labour) and every line can be edited.
- **Status message**: marking a car *ready* creates the customer message at once (sent within opening hours).
- **Late part**: a part past its delivery date is listed first and flagged, and its appointment is highlighted.

## Files

- `index.html`, `style.css`, `app.js`: the interface (state saved in the browser's local storage)
- `engine.js`: business rules, plain JavaScript, no dependencies
- `data/data.js`: default garage details, opening hours, jobs, labour times, parts and prices (fictional demo values: replace them with the garage's own)
- `test_engine.js`: tests (`node test_engine.js`)

## Run

Open `index.html` directly in a browser, or serve the folder:

```
python -m http.server 8000
```

then open http://localhost:8000. Demo data is created around today's date. Reset it from
*Pilot & settings → Reset demo data*.

Tests:

```
node test_engine.js
```

## Demo script (5 minutes)

1. **Customer**: book an oil change. The slot disappears from the list. Ask "What are your opening hours?", then type `EF-456-GH`.
2. **Planning**: the new booking is there. The brake job for EF-456-GH is red: its pads are late.
3. **Workshop**: on AB-123-CD, tap **Ready**. **Messages**: the SMS to the customer is listed.
4. **Quotes**: draft *Front brake pad replacement* for a *Peugeot 208*. Change a price, approve it, then send it.
5. **Parts**: the late pads come first. Mark them as received.
6. **Pilot & settings**: log a missed call, change a labour time, and look at the metrics.

## Not included (out of scope or needs a back end)

- **Real SMS sending**: messages are listed in the outbox. Sending them needs an SMS provider called from a back end, because API keys must not sit in a public page.
- **Shared data between devices**: data stays in one browser. A shared database (for example Airtable, Supabase or Firebase) is the next step for a garage with several devices.
- **AI answers to free-text questions** (optional): set `garage.aiFaqUrl` in `data/data.js` to a back end (for example a Cloudflare Worker that calls a language model). The app then sends unanswered questions to it:
  - request `POST { "question": "...", "garage": { name, address, phone, hours, payment, jobs } }`
  - response `{ "answer": "..." }`, or `{ "unknown": true }` to fall back to a call-back request.
- **Out of scope in the PRD**: automatic diagnosis, payment, connection to supplier systems, sending a quote without the owner's approval.

## Publish on GitHub Pages

Push the folder to a repository, then Settings → Pages → Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
