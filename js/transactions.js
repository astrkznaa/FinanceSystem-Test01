const API_ENDPOINT = "/.netlify/functions/transactions";

function formatAmount(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : "0.00";
}

function createCell(text, className = "") {
  const td = document.createElement("td");
  td.textContent = text ?? "";
  if (className) td.className = className;
  return td;
}

function renderRows(rows) {
  const tbody = document.getElementById("ledger-body");
  tbody.innerHTML = "";

  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = createCell("No transactions found.");
    td.colSpan = 7;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const row of rows) {
    const tr = document.createElement("tr");
    tr.appendChild(createCell(row.tx_date));
    tr.appendChild(createCell(row.tx_type));
    tr.appendChild(createCell(row.category));
    tr.appendChild(createCell(row.description));
    tr.appendChild(createCell(row.member_name));
    tr.appendChild(createCell(row.status));
    tr.appendChild(createCell(formatAmount(row.amount), "num"));
    tbody.appendChild(tr);
  }
}

async function fetchTransactions() {
  const statusEl = document.getElementById("status-msg");
  statusEl.textContent = "Loading records...";

  try {
    const res = await fetch(API_ENDPOINT);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    const rows = Array.isArray(data.transactions) ? data.transactions : [];

    renderRows(rows);
    statusEl.textContent = `Showing ${rows.length} transaction(s).`;
  } catch (err) {
    console.error("Failed to fetch transactions:", err);
    statusEl.textContent = "Could not load transactions from the server.";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  fetchTransactions();
  document.getElementById("refresh-btn").addEventListener("click", fetchTransactions);
});