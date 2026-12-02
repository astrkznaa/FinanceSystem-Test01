import { createClient } from "@libsql/client";

const ALLOWED_CATEGORIES = new Set([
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
]);

const ALLOWED_TYPES = new Set(["income", "expense"]);


const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
}

export async function handler(event) {
  try {
    if (event.httpMethod === "GET") {
      const result = await client.execute({
        sql: `
          SELECT id, tx_date, tx_type, category, description, amount, member_name
          FROM transactions
          ORDER BY tx_date DESC, id DESC
        `,
        args: [],
      });
      return jsonResponse(200, { transactions: result.rows });
    }

    const body = event.body ? JSON.parse(event.body) : {};

    if (event.httpMethod === "POST") {
      const { tx_date, tx_type, category, description, amount, member_name, status = "pending" } = body;
      const numericAmount = Number(amount);

      if (
        !tx_date ||
        !ALLOWED_TYPES.has(tx_type) ||
        !ALLOWED_CATEGORIES.has(category) ||
        !description?.trim() ||
        !Number.isFinite(numericAmount) ||
        numericAmount < 0 ||
        !member_name?.trim()
      ) {
        return jsonResponse(400, { error: "Invalid transaction payload." });
      }

      const inserted = await client.execute({
        sql: `
          INSERT INTO transactions (tx_date, tx_type, category, description, amount, member_name)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          RETURNING id, tx_date, tx_type, category, description, amount, member_name
        `,
        args: [tx_date, tx_type, category, description.trim(), numericAmount, member_name.trim()],
      });

      return jsonResponse(201, { transaction: inserted.rows[0] });
    }

    if (event.httpMethod === "PUT" || event.httpMethod === "PATCH") {
      const { id, tx_date, tx_type, category, description, amount, member_name } = body;
      const numericId = Number(id);
      const numericAmount = Number(amount);

      if (
        !Number.isInteger(numericId) ||
        numericId <= 0 ||
        !tx_date ||
        !ALLOWED_TYPES.has(tx_type) ||
        !ALLOWED_CATEGORIES.has(category) ||
        !description?.trim() ||
        !Number.isFinite(numericAmount) ||
        numericAmount < 0 ||
        !member_name?.trim()
      ) {
        return jsonResponse(400, { error: "Invalid update payload." });
      }

      const updated = await client.execute({
        sql: `
          UPDATE transactions
          SET tx_date = ?, tx_type = ?, category = ?, description = ?, amount = ?, member_name = ?
          WHERE id = ?
          RETURNING id, tx_date, tx_type, category, description, amount, member_name
        `,
        args: [tx_date, tx_type, category, description.trim(), numericAmount, member_name.trim(), numericId],
      });

      if (!updated.rows.length) {
        return jsonResponse(404, { error: "Record not found." });
      }

      return jsonResponse(200, { transaction: updated.rows[0] });
    }

    return jsonResponse(405, { error: "Method not allowed." });
  } catch (error) {
    console.error("Turso API error:", error);
    return jsonResponse(500, { error: "Database operation failed." });
  }
}
