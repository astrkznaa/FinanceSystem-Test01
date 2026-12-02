import crypto from "node:crypto";
import { createClient } from "@libsql/client";

const CATEGORIES_BY_TYPE = {
  income: new Set(["agency", "common", "personal", "company"]),
  expense: new Set(["maintenance", "fuel", "funerals", "meal", "allowance", "other"]),
};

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

function getRegisteredUsers() {
  const raw = process.env.AUTH_USERS_JSON || "{}";
  const parsed = JSON.parse(raw);
  const map = new Map();

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (item && typeof item.username === "string" && typeof item.password === "string") {
        map.set(item.username.trim().toLowerCase(), item.password);
      }
    }
  } else if (parsed && typeof parsed === "object") {
    for (const [user, pass] of Object.entries(parsed)) {
      if (typeof pass === "string") {
        map.set(String(user).trim().toLowerCase(), pass);
      }
    }
  }

  return map;
}

function getSessionSecret() {
  return process.env.AUTH_SESSION_SECRET || "";
}

function signToken(username) {
  const secret = getSessionSecret();
  if (!secret) throw new Error("AUTH_SESSION_SECRET is not configured.");
  const exp = Date.now() + 1000 * 60 * 60 * 24; // 24 hours
  const payload = Buffer.from(JSON.stringify({ u: username, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(authHeader) {
  const secret = getSessionSecret();
  if (!secret || !authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.u || !data.exp || Date.now() > Number(data.exp)) {
      return null;
    }
    return data.u;
  } catch {
    return null;
  }
}

function isValidCategoryForType(txType, category) {
  const allowed = CATEGORIES_BY_TYPE[txType];
  return Boolean(allowed && allowed.has(category));
}

function isValidRecordPayload(body) {
  const { tx_date, tx_type, category, description, amount, member_name } = body;
  const numericAmount = Number(amount);

  return (
    typeof tx_date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(tx_date) &&
    ALLOWED_TYPES.has(tx_type) &&
    isValidCategoryForType(tx_type, category) &&
    typeof description === "string" &&
    description.trim().length > 0 &&
    Number.isFinite(numericAmount) &&
    numericAmount >= 0 &&
    typeof member_name === "string" &&
    member_name.trim().length > 0
  );
}

export async function handler(event) {
  try {
    const body = event.body ? JSON.parse(event.body) : {};

    // Login endpoint: POST with { "action": "login", "username": "...", "password": "..." }
    if (event.httpMethod === "POST" && body.action === "login") {
      const username = String(body.username || "").trim().toLowerCase();
      const password = String(body.password || "");
      const users = getRegisteredUsers();
      const storedPass = users.get(username);

      if (!storedPass || storedPass !== password) {
        return jsonResponse(401, { error: "Invalid username or password." });
      }

      const token = signToken(username);
      return jsonResponse(200, { token, username });
    }

    // Read transactions (public dashboard view)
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

    // All write/update endpoints require a valid registered-user session token
    const headers = event.headers || {};
    const authHeader = headers.authorization || headers.Authorization || "";
    const authenticatedUser = verifyToken(authHeader);

    if (!authenticatedUser) {
      return jsonResponse(401, { error: "Login required to add or edit records." });
    }

    if (event.httpMethod === "POST") {
      if (!isValidRecordPayload(body)) {
        return jsonResponse(400, { error: "Invalid transaction fields or type/category mismatch." });
      }

      const { tx_date, tx_type, category, description, amount, member_name } = body;
      const inserted = await client.execute({
        sql: `
          INSERT INTO transactions (tx_date, tx_type, category, description, amount, member_name)
          VALUES (?, ?, ?, ?, ?, ?)
          RETURNING id, tx_date, tx_type, category, description, amount, member_name
        `,
        args: [
          tx_date,
          tx_type,
          category,
          description.trim(),
          Number(amount),
          member_name.trim(),
        ],
      });

      return jsonResponse(201, { transaction: inserted.rows[0], user: authenticatedUser });
    }

    if (event.httpMethod === "PUT" || event.httpMethod === "PATCH") {
      const numericId = Number(body.id);
      if (!Number.isInteger(numericId) || numericId <= 0 || !isValidRecordPayload(body)) {
        return jsonResponse(400, { error: "Invalid record ID, fields, or type/category mismatch." });
      }

      const { tx_date, tx_type, category, description, amount, member_name } = body;
      const updated = await client.execute({
        sql: `
          UPDATE transactions
          SET tx_date = ?, tx_type = ?, category = ?, description = ?, amount = ?, member_name = ?
          WHERE id = ?
          RETURNING id, tx_date, tx_type, category, description, amount, member_name
        `,
        args: [
          tx_date,
          tx_type,
          category,
          description.trim(),
          Number(amount),
          member_name.trim(),
          numericId,
        ],
      });

      if (!updated.rows.length) {
        return jsonResponse(404, { error: "Record not found." });
      }

      return jsonResponse(200, { transaction: updated.rows[0], user: authenticatedUser });
    }

    return jsonResponse(405, { error: "Method not allowed." });
  } catch (error) {
    console.error("Turso/Auth error:", error);
    return jsonResponse(500, { error: "Server error processing request." });
  }
}
