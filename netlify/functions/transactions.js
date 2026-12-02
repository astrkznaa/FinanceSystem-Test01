import { createClient } from "@libsql/client";

const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

export async function handler() {
  try {
    const result = await client.execute({
      sql: `
        SELECT id, tx_date, tx_type, category, description, amount, member_name, status
        FROM transactions
        ORDER BY tx_date DESC, id DESC
      `,
      args: [],
    });

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transactions: result.rows }),
    };
  } catch (error) {
    console.error("Turso query error:", error);
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Failed to load transactions" }),
    };
  }
}