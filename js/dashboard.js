const API_URL = "/.netlify/functions/transactions";

const CATEGORIES = [
  "agency",
  "common",
  "personal",
  "company",
  "maintenance",
  "fuel",
  "funerals",
  "meal",
  "allowance",
  "other",
];

let transactions = [];
let incomeChart = null;
let expenseChart = null;

function fmtNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

function populateCategories() {
  for (const selectId of ["add-category", "edit-category"]) {
    const sel = document.getElementById(selectId);
    sel.innerHTML = CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join("");
  }
}

function populateYears(rows) {
  const yearSel = document.getElementById("year-select");
  const currentSelected = yearSel.value || String(new Date().getFullYear());
  const years = new Set([String(new Date().getFullYear())]);
  for (const r of rows) {
    if (r.tx_date && r.tx_date.length >= 4) {
      years.add(r.tx_date.slice(0, 4));
    }
  }
  const sorted = [...years].sort((a, b) => b.localeCompare(a));
  yearSel.innerHTML = sorted.map((y) => `<option value="${y}">${y}</option>`).join("");
  yearSel.value = sorted.includes(currentSelected) ? currentSelected : sorted[0];
}

function renderCashFlow(rows) {
  const selectedMonth = document.getElementById("month-select").value; // YYYY-MM
  const selectedYear = document.getElementById("year-select").value;   // YYYY

  document.getElementById("lbl-month").textContent = selectedMonth || "-";
  document.getElementById("lbl-month-exp").textContent = selectedMonth || "-";
  document.getElementById("lbl-year").textContent = selectedYear || "-";
  document.getElementById("lbl-year-exp").textContent = selectedYear || "-";

  let monthlyIncome = 0;
  let monthlyExpense = 0;
  let annualIncome = 0;
  let annualExpense = 0;

  for (const r of rows) {
    const amt = Number(r.amount) || 0;
    const dateStr = String(r.tx_date || "");

    if (selectedMonth && dateStr.startsWith(selectedMonth)) {
      if (r.tx_type === "income") monthlyIncome += amt;
      if (r.tx_type === "expense") monthlyExpense += amt;
    }
    if (selectedYear && dateStr.startsWith(selectedYear)) {
      if (r.tx_type === "income") annualIncome += amt;
      if (r.tx_type === "expense") annualExpense += amt;
    }
  }

  document.getElementById("monthly-income").textContent = fmtNum(monthlyIncome);
  document.getElementById("monthly-expense").textContent = fmtNum(monthlyExpense);
  document.getElementById("annual-income").textContent = fmtNum(annualIncome);
  document.getElementById("annual-expense").textContent = fmtNum(annualExpense);
}

function computeCategoryPercentages(rows, type) {
  const totalsByCat = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  let grandTotal = 0;

  for (const r of rows) {
    if (r.tx_type !== type) continue;
    const amt = Number(r.amount) || 0;
    if (CATEGORIES.includes(r.category)) {
      totalsByCat[r.category] += amt;
      grandTotal += amt;
    }
  }

  return CATEGORIES.map((c) =>
    grandTotal > 0 ? Number(((totalsByCat[c] / grandTotal) * 100).toFixed(1)) : 0
  );
}

function buildBarChart(canvasId, existingChart, label, percentages) {
  if (existingChart) existingChart.destroy();
  const ctx = document.getElementById(canvasId).getContext("2d");

  return new Chart(ctx, {
    type: "bar",
    data: {
      labels: CATEGORIES,
      datasets: [
        {
          label,
          data: percentages,
          borderWidth: 1,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          ticks: {
            callback: (v) => `${v}%`,
          },
        },
      },
      plugins: {
        tooltip: {
          callbacks: {
            label: (item) => `${item.dataset.label}: ${item.raw}%`,
          },
        },
      },
    },
  });
}

function renderCharts(rows) {
  const incomePct = computeCategoryPercentages(rows, "income");
  const expensePct = computeCategoryPercentages(rows, "expense");

  incomeChart = buildBarChart("income-chart", incomeChart, "Income Share (%)", incomePct);
  expenseChart = buildBarChart("expense-chart", expenseChart, "Expense Share (%)", expensePct);
}

function makeCell(text, cls = "") {
  const td = document.createElement("td");
  td.textContent = text ?? "";
  if (cls) td.className = cls;
  return td;
}

function renderTable(rows) {
  const tbody = document.getElementById("ledger-body");
  tbody.innerHTML = "";

  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = makeCell("No transactions found.");
    td.colSpan = 8;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const r of rows) {
    const tr = document.createElement("tr");
    tr.appendChild(makeCell(r.id));
    tr.appendChild(makeCell(r.tx_date));
    tr.appendChild(makeCell(r.tx_type));
    tr.appendChild(makeCell(r.category));
    tr.appendChild(makeCell(r.description));
    tr.appendChild(makeCell(r.member_name));
    tr.appendChild(makeCell(fmtNum(r.amount), "num"));
    tbody.appendChild(tr);
  }
}

function populateEditForm(record) {
  if (!record) {
    document.getElementById("edit-form").reset();
    document.getElementById("edit-id").value = "";
    return;
  }
  document.getElementById("edit-id").value = record.id;
  document.getElementById("edit-date").value = record.tx_date || "";
  document.getElementById("edit-type").value = record.tx_type || "expense";
  document.getElementById("edit-category").value = record.category || "other";
  document.getElementById("edit-amount").value = record.amount ?? "";
  document.getElementById("edit-member").value = record.member_name || "";
  document.getElementById("edit-description").value = record.description || "";
}

function refreshPicker() {
  const query = document.getElementById("find-query").value.trim().toLowerCase();
  const picker = document.getElementById("record-picker");

  const matches = transactions.filter((r) => {
    if (!query) return true;
    const hay = `${r.id} ${r.tx_date} ${r.tx_type} ${r.category} ${r.description} ${r.member_name}`.toLowerCase();
    return hay.includes(query);
  });

  if (!matches.length) {
    picker.innerHTML = `<option value="">No matching records</option>`;
    populateEditForm(null);
    return;
  }

  picker.innerHTML = matches
    .map(
      (r) =>
        `<option value="${r.id}">#${r.id} — ${r.tx_date} | ${r.category} | ${fmtNum(r.amount)} (${r.description})</option>`
    )
    .join("");

  const selectedId = Number(picker.value);
  const chosen = matches.find((r) => Number(r.id) === selectedId) || matches[0];
  picker.value = chosen.id;
  populateEditForm(chosen);
}

function switchView(viewName) {
  const views = {
    records: document.getElementById("view-records"),
    add: document.getElementById("view-add"),
    edit: document.getElementById("view-edit"),
  };
  const buttons = {
    records: document.getElementById("btn-view-records"),
    add: document.getElementById("btn-add-entry"),
    edit: document.getElementById("btn-edit-entry"),
  };

  for (const [key, el] of Object.entries(views)) {
    el.classList.toggle("hidden", key !== viewName);
  }
  for (const [key, btn] of Object.entries(buttons)) {
    btn.classList.toggle("active", key === viewName);
  }

  if (viewName === "edit") {
    refreshPicker();
  }
}

async function loadData() {
  const banner = document.getElementById("status-banner");
  banner.textContent = "Loading transactions...";

  try {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    transactions = Array.isArray(data.transactions) ? data.transactions : [];

    populateYears(transactions);
    renderCashFlow(transactions);
    renderCharts(transactions);
    renderTable(transactions);
    refreshPicker();

    banner.textContent = `Loaded ${transactions.length} record(s).`;
  } catch (err) {
    console.error(err);
    banner.textContent = "Failed to load transactions from Turso.";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  populateCategories();
  document.getElementById("add-date").value = new Date().toISOString().slice(0, 10);

  document.getElementById("btn-view-records").addEventListener("click", () => switchView("records"));
  document.getElementById("btn-add-entry").addEventListener("click", () => switchView("add"));
  document.getElementById("btn-edit-entry").addEventListener("click", () => switchView("edit"));

  document.getElementById("refresh-btn").addEventListener("click", loadData);
  document.getElementById("month-select").addEventListener("change", () => renderCashFlow(transactions));
  document.getElementById("year-select").addEventListener("change", () => renderCashFlow(transactions));

  document.getElementById("find-query").addEventListener("input", refreshPicker);
  document.getElementById("record-picker").addEventListener("change", (e) => {
    const rec = transactions.find((r) => String(r.id) === e.target.value);
    populateEditForm(rec || null);
  });

  document.getElementById("add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const banner = document.getElementById("status-banner");
    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());

    banner.textContent = "Saving new entry...";
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Failed to add entry");

      e.target.reset();
      document.getElementById("add-date").value = new Date().toISOString().slice(0, 10);
      await loadData();
      switchView("records");
      banner.textContent = `Added record #${out.transaction?.id ?? "new"}.`;
    } catch (err) {
      console.error(err);
      banner.textContent = `Error adding entry: ${err.message}`;
    }
  });

  document.getElementById("edit-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const banner = document.getElementById("status-banner");
    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());

    if (!payload.id) {
      banner.textContent = "Select a record to update first.";
      return;
    }

    banner.textContent = `Updating record #${payload.id}...`;
    try {
      const res = await fetch(API_URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Failed to update entry");

      await loadData();
      switchView("records");
      banner.textContent = `Updated record #${payload.id}.`;
    } catch (err) {
      console.error(err);
      banner.textContent = `Error updating entry: ${err.message}`;
    }
  });

  loadData();
});
