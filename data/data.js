/* Default reference data for the garage: details, opening hours, catalog of jobs,
   standard labour times and part prices. The owner can change all of it in the app
   (tab "Pilot & settings"); these values are only the starting point.
   Loaded as a script (not JSON) so the app also works when index.html is opened directly. */
(function (global) {
  const GARAGE_DATA = {
    garage: {
      name: "Garage du Centre",
      address: "12 rue des Artisans, 69000 Lyon",
      phone: "04 00 00 00 00",
      email: "contact@garage-du-centre.example",
      // 0 = Sunday ... 6 = Saturday. Each day: list of [open, close] periods.
      openingHours: {
        0: [],
        1: [["08:00", "12:00"], ["14:00", "18:30"]],
        2: [["08:00", "12:00"], ["14:00", "18:30"]],
        3: [["08:00", "12:00"], ["14:00", "18:30"]],
        4: [["08:00", "12:00"], ["14:00", "18:30"]],
        5: [["08:00", "12:00"], ["14:00", "18:30"]],
        6: [["08:00", "12:00"]],
      },
      closedDates: [],          // e.g. ["2027-05-01"]
      slotStep: 30,             // minutes between two proposed start times
      leadMinutes: 60,          // no online booking less than 1 h ahead
      bookingHorizonDays: 21,   // customers can book up to 3 weeks ahead
      onlineCapacity: 1,        // jobs at the same time that customers can book online
      bays: 2,                  // jobs at the same time the workshop can take (owner bookings)
      vatRate: 0.20,
      quietHours: { start: "20:00", end: "08:00" }, // no message to customers in this window
      paymentInfo: "Payment is made at the garage when you collect the car (card, cash or cheque).",
      aiFaqUrl: "",             // optional back end for free-text questions (see README)
    },

    catalog: {
      labourRate: 65, // EUR per hour, before VAT
      priceSource: "Garage price list, January 2027",
      models: {
        clio4: "Renault Clio IV",
        p208: "Peugeot 208",
        golf7: "Volkswagen Golf VII",
        c3: "Citroën C3 III",
        sandero2: "Dacia Sandero II",
      },
      suppliers: {
        local: { label: "Local distributor", deliveryDays: 1 },
        national: { label: "National wholesaler", deliveryDays: 3 },
      },
      // Parts: one entry per reference the garage buys. Price before VAT.
      parts: {
        oil5w30: { ref: "OIL-5W30-5L", label: "Engine oil 5W30 (5 L)", price: 39.9, supplier: "local" },
        oilFilter: { ref: "FLT-OIL-STD", label: "Oil filter", price: 12.5, supplier: "local" },
        airFilter: { ref: "FLT-AIR-STD", label: "Air filter", price: 18.9, supplier: "local" },
        cabinFilter: { ref: "FLT-CAB-STD", label: "Cabin filter", price: 16.5, supplier: "local" },
        drainPlug: { ref: "SEAL-DRAIN", label: "Drain plug seal", price: 1.5, supplier: "local" },
        brakeCleaner: { ref: "CHEM-BRK-500", label: "Brake cleaner (500 ml)", price: 6.9, supplier: "local" },
        padsClio4: { ref: "BP-F-CLIO4", label: "Front brake pads, Clio IV", price: 42.0, supplier: "local" },
        pads208: { ref: "BP-F-208", label: "Front brake pads, 208", price: 44.5, supplier: "local" },
        padsGolf7: { ref: "BP-F-GOLF7", label: "Front brake pads, Golf VII", price: 52.0, supplier: "national" },
        padsC3: { ref: "BP-F-C3", label: "Front brake pads, C3 III", price: 43.0, supplier: "local" },
        padsSandero2: { ref: "BP-F-SAND2", label: "Front brake pads, Sandero II", price: 36.0, supplier: "local" },
        discsClio4: { ref: "BD-F-CLIO4", label: "Front brake discs (pair), Clio IV", price: 78.0, supplier: "local" },
        discs208: { ref: "BD-F-208", label: "Front brake discs (pair), 208", price: 82.0, supplier: "local" },
        discsGolf7: { ref: "BD-F-GOLF7", label: "Front brake discs (pair), Golf VII", price: 96.0, supplier: "national" },
        discsC3: { ref: "BD-F-C3", label: "Front brake discs (pair), C3 III", price: 80.0, supplier: "local" },
        discsSandero2: { ref: "BD-F-SAND2", label: "Front brake discs (pair), Sandero II", price: 69.0, supplier: "local" },
        tyre: { ref: "TYR-STD", label: "Tyre (standard size)", price: 79.0, supplier: "national" },
        valve: { ref: "TYR-VALVE", label: "Valve", price: 3.0, supplier: "local" },
        beltKitClio4: { ref: "TB-KIT-CLIO4", label: "Timing belt kit + water pump, Clio IV", price: 189.0, supplier: "national" },
        beltKit208: { ref: "TB-KIT-208", label: "Timing belt kit + water pump, 208", price: 205.0, supplier: "national" },
        beltKitGolf7: { ref: "TB-KIT-GOLF7", label: "Timing belt kit + water pump, Golf VII", price: 249.0, supplier: "national" },
        beltKitC3: { ref: "TB-KIT-C3", label: "Timing belt kit + water pump, C3 III", price: 199.0, supplier: "national" },
        beltKitSandero2: { ref: "TB-KIT-SAND2", label: "Timing belt kit + water pump, Sandero II", price: 165.0, supplier: "national" },
        coolant: { ref: "CHEM-COOL-5L", label: "Coolant (5 L)", price: 19.9, supplier: "local" },
        acGas: { ref: "AC-R1234YF", label: "A/C refrigerant recharge", price: 45.0, supplier: "local" },
      },
      // Jobs customers can book. duration = minutes blocked in the planning.
      // labour = standard labour hours, by model (default when the model is unknown).
      // parts = parts list, by model (default when the same for all models).
      jobs: {
        oil_change: {
          label: "Oil change", duration: 60,
          labour: { default: 0.5 },
          parts: { default: [{ part: "oil5w30", qty: 1 }, { part: "oilFilter", qty: 1 }, { part: "drainPlug", qty: 1 }] },
        },
        service: {
          label: "Annual service", duration: 120,
          labour: { default: 1.5, golf7: 1.7 },
          parts: { default: [{ part: "oil5w30", qty: 1 }, { part: "oilFilter", qty: 1 }, { part: "airFilter", qty: 1 }, { part: "cabinFilter", qty: 1 }, { part: "drainPlug", qty: 1 }] },
        },
        brake_pads: {
          label: "Front brake pad replacement", duration: 90,
          labour: { default: 1.0, clio4: 0.8, p208: 0.8, golf7: 1.0, c3: 0.8, sandero2: 0.7 },
          parts: {
            clio4: [{ part: "padsClio4", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
            p208: [{ part: "pads208", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
            golf7: [{ part: "padsGolf7", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
            c3: [{ part: "padsC3", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
            sandero2: [{ part: "padsSandero2", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
          },
        },
        brake_discs: {
          label: "Front brake discs and pads", duration: 150,
          labour: { default: 1.6, clio4: 1.4, p208: 1.4, golf7: 1.6, c3: 1.4, sandero2: 1.3 },
          parts: {
            clio4: [{ part: "discsClio4", qty: 1 }, { part: "padsClio4", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
            p208: [{ part: "discs208", qty: 1 }, { part: "pads208", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
            golf7: [{ part: "discsGolf7", qty: 1 }, { part: "padsGolf7", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
            c3: [{ part: "discsC3", qty: 1 }, { part: "padsC3", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
            sandero2: [{ part: "discsSandero2", qty: 1 }, { part: "padsSandero2", qty: 1 }, { part: "brakeCleaner", qty: 1 }],
          },
        },
        tyres: {
          label: "Two tyres fitted and balanced", duration: 60,
          labour: { default: 0.6 },
          parts: { default: [{ part: "tyre", qty: 2 }, { part: "valve", qty: 2 }] },
        },
        timing_belt: {
          label: "Timing belt replacement", duration: 240,
          labour: { default: 3.5, clio4: 3.0, p208: 3.2, golf7: 3.8, c3: 3.2, sandero2: 2.8 },
          parts: {
            clio4: [{ part: "beltKitClio4", qty: 1 }, { part: "coolant", qty: 1 }],
            p208: [{ part: "beltKit208", qty: 1 }, { part: "coolant", qty: 1 }],
            golf7: [{ part: "beltKitGolf7", qty: 1 }, { part: "coolant", qty: 1 }],
            c3: [{ part: "beltKitC3", qty: 1 }, { part: "coolant", qty: 1 }],
            sandero2: [{ part: "beltKitSandero2", qty: 1 }, { part: "coolant", qty: 1 }],
          },
        },
        aircon: {
          label: "Air-conditioning recharge", duration: 60,
          labour: { default: 0.5 },
          parts: { default: [{ part: "acGas", qty: 1 }] },
        },
        inspection: {
          label: "Inspection visit (noise, warning light)", duration: 60,
          labour: { default: 1.0 },
          parts: { default: [] },
        },
      },
    },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = GARAGE_DATA;
  else global.GARAGE_DATA = GARAGE_DATA;
})(typeof window !== "undefined" ? window : globalThis);
