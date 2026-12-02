const API_URL = "/.netlify/functions/transactions";
const SESSION_KEY = "org_finance_session";

const CATEGORIES_BY_TYPE = {
  income: ["agency", "common", "personal", "company"],
  expense: ["maintenance", "fuel", "funerals", "meal", "allowance", "other"],
};


const ALL_CATEGORIES = [...CATEGORIES_BY_TYPE.income, ...CATEGORIES_BY_TYPE.expense];

let transactions = [];
let incomePieChart = null;
let expensePieChart = null;
let activeView = null;

function getSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setSession(session) {
  if (session) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } else {
    sessionStorage.removeItem(SESSION_KEY);
  }
}

function isLoggedIn() {
  const s = getSession();
  return Boolean(s && s.token && s.username);
}

function fmtNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

function syncCategoryDropdown(typeId, categoryId, preferredCategory = "") {
  const typeVal = document.getElementById(typeId).value;
  const catSel = document.getElementById(categoryId);
  const allowed = CATEGORIES_BY_TYPE[typeVal] || [];

  catSel.innerHTML = allowed.map((c) => `<option value="${c}">${c}</option>`).join("");
  if (allowed.includes(preferredCategory)) {
    catSel.value = preferredCategory;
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
  const selectedMonth = document.getElementById("month-select").value;
  const selectedYear = document.getElementById("year-select").value;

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
  const categories = CATEGORIES_BY_TYPE[type] || [];
  const totals = Object.fromEntries(categories.map((c) => [c, 0]));
  let grandTotal = 0;

  for (const r of rows) {
    if (r.tx_type !== type) continue;
    const amt = Number(r.amount) || 0;
    if (totals[r.category] !== undefined) {
      totals[r.category] += amt;
      grandTotal += amt;
    }
  }

  const percentages = categories.map((c) =>
    grandTotal > 0 ? Number(((totals[c] / grandTotal) * 100).toFixed(1)) : 0
  );

  return { labels: categories, percentages, grandTotal };
}

function buildPieChart(canvasId, existingChart, titleLabel, labels, percentages, grandTotal) {
  if (existingChart) existingChart.destroy();
  const ctx = document.getElementById(canvasId).getContext("2d");

  const hasData = grandTotal > 0;
  const chartLabels = hasData ? labels : ["No data"];
  const chartData = hasData ? percentages : [100];

  return new Chart(ctx, {
    type: "pie",
    data: {
      labels: chartLabels,
      datasets: [
        {
          label: titleLabel,
          data: chartData,
          borderWidth: 1,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        tooltip: {
          callbacks: {
            label: (item) =>
              hasData ? `${item.label}: ${item.raw}%` : "No records yet (0%)",
          },
        },
      },
    },
  });
}

function renderPieCharts(rows) {
  const inc = computeCategoryPercentages(rows, "income");
  const exp = computeCategoryPercentages(rows, "expense");

  incomePieChart = buildPieChart(
    "income-pie-chart",
    incomePieChart,
    "Income Share (%)",
    inc.labels,
    inc.percentages,
    inc.grandTotal
  );

  expensePieChart = buildPieChart(
    "expense-pie-chart",
    expensePieChart,
    "Expense Share (%)",
    exp.labels,
    exp.percentages,
    exp.grandTotal
  );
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
    td.colSpan = 7;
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
    syncCategoryDropdown("edit-type", "edit-category");
    return;
  }

  document.getElementById("edit-id").value = record.id;
  document.getElementById("edit-date").value = record.tx_date || "";
  document.getElementById("edit-type").value = record.tx_type || "expense";
  syncCategoryDropdown("edit-type", "edit-category", record.category);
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

function openWorkspaceView(viewName) {
  if (!isLoggedIn()) return;

  activeView = viewName;
  const workspacePanel = document.getElementById("workspace-panel");
  workspacePanel.classList.remove("hidden");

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

  if (viewName === "records") {
    renderTable(transactions);
    document.getElementById("status-banner").textContent = `Showing ${transactions.length} record(s).`;
  } else if (viewName === "add") {
    syncCategoryDropdown("add-type", "add-category");
    document.getElementById("status-banner").textContent = "Add a new transaction entry.";
  } else if (viewName === "edit") {
    refreshPicker();
    document.getElementById("status-banner").textContent = "Find a record and update its details.";
  }
}

function syncAuthUI() {
  const session = getSession();
  const loggedIn = isLoggedIn();

  document.getElementById("login-form").classList.toggle("hidden", loggedIn);
  document.getElementById("logged-in-bar").classList.toggle("hidden", !loggedIn);
  document.getElementById("action-nav").classList.toggle("hidden", !loggedIn);

  if (loggedIn) {
    document.getElementById("auth-status").textContent = "Authenticated member session active.";
    document.getElementById("current-user-label").textContent = `Signed in as: ${session.username}`;
  } else {
    document.getElementById("auth-status").textContent =
      "Guest view: Log in as a registered member to access actions.";
    activeView = null;
    document.getElementById("workspace-panel").classList.add("hidden");
    for (const id of ["view-records", "view-add", "view-edit"]) {
      document.getElementById(id).classList.add("hidden");
    }
    for (const btnId of ["btn-view-records", "btn-add-entry", "btn-edit-entry"]) {
      document.getElementById(btnId).classList.remove("active");
    }
  }
}

async function loadTransactions() {
  try {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    transactions = Array.isArray(data.transactions) ? data.transactions : [];

    populateYears(transactions);
    renderCashFlow(transactions);
    renderPieCharts(transactions);

    if (isLoggedIn() && activeView === "records") {
      renderTable(transactions);
      document.getElementById("status-banner").textContent = `Showing ${transactions.length} record(s).`;
    } else if (isLoggedIn() && activeView === "edit") {
      refreshPicker();
    }
  } catch (err) {
    console.error("Error loading transactions:", err);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  syncCategoryDropdown("add-type", "add-category");
  syncCategoryDropdown("edit-type", "edit-category");
  document.getElementById("add-date").value = new Date().toISOString().slice(0, 10);

  syncAuthUI();
  loadTransactions();

  document.getElementById("month-select").addEventListener("change", () => renderCashFlow(transactions));
  document.getElementById("year-select").addEventListener("change", () => renderCashFlow(transactions));
  document.getElementById("refresh-btn").addEventListener("click", loadTransactions);

  document.getElementById("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const username = String(formData.get("username") || "").trim();
    const password = String(formData.get("password") || "");

    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", username, password }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Login failed.");

      setSession({ token: out.token, username: out.username });
      e.target.reset();
      syncAuthUI();
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("logout-btn").addEventListener("click", () => {
    setSession(null);
    syncAuthUI();
  });

  document.getElementById("btn-view-records").addEventListener("click", () => openWorkspaceView("records"));
  document.getElementById("btn-add-entry").addEventListener("click", () => openWorkspaceView("add"));
  document.getElementById("btn-edit-entry").addEventListener("click", () => openWorkspaceView("edit"));

  document.getElementById("add-type").addEventListener("change", () =>
    syncCategoryDropdown("add-type", "add-category")
  );
  document.getElementById("edit-type").addEventListener("change", () =>
    syncCategoryDropdown("edit-type", "edit-category")
  );

  document.getElementById("find-query").addEventListener("input", refreshPicker);
  document.getElementById("record-picker").addEventListener("change", (e) => {
    const rec = transactions.find((r) => String(r.id) === e.target.value);
    populateEditForm(rec || null);
  });

  document.getElementById("add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const session = getSession();
    const banner = document.getElementById("status-banner");
    const payload = Object.fromEntries(new FormData(e.target).entries());

    banner.textContent = "Saving new entry...";
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.token || ""}`,
        },
        body: JSON.stringify(payload),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Failed to save entry.");

      e.target.reset();
      document.getElementById("add-date").value = new Date().toISOString().slice(0, 10);
      syncCategoryDropdown("add-type", "add-category");

      await loadTransactions();
      openWorkspaceView("records");
      banner.textContent = `Added record #${out.transaction?.id ?? "new"}.`;
    } catch (err) {
      banner.textContent = `Error: ${err.message}`;
    }
  });

  document.getElementById("edit-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const session = getSession();
    const banner = document.getElementById("status-banner");
    const payload = Object.fromEntries(new FormData(e.target).entries());

    if (!payload.id) {
      banner.textContent = "Select a record first.";
      return;
    }

    banner.textContent = `Updating record #${payload.id}...`;
    try {
      const res = await fetch(API_URL, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.token || ""}`,
        },
        body: JSON.stringify(payload),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Failed to update record.");

      await loadTransactions();
      openWorkspaceView("records");
      banner.textContent = `Updated record #${payload.id}.`;
    } catch (err) {
      banner.textContent = `Error: ${err.message}`;
    }
  });
});
