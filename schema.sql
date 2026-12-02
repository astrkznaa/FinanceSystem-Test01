CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_date TEXT NOT NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('income', 'expense')),
  category TEXT NOT NULL CHECK (category IN ('agency', 'common', 'personal', 'company', 'maintenance' , 'fuel', 'funerals', 'meal', 'allowance', 'other')),
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  member_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Insert sample records
INSERT INTO transactions (tx_date, tx_type, category, description, amount, member_name)
VALUES
  ('2026-11-01', 'income', 'agency', 'Annual member dues', 450.00, 'Aina'),
  ('2026-11-05', 'expense', 'maintenance', 'Robotics & 3D pen supplies', 185.50, 'Faris'),
  ('2026-11-12', 'expense', 'maintenance', 'Event venue snacks and water', 92.00, 'Hana'),
  ('2026-11-18', 'income', 'agency', 'Local community grant', 600.00, 'Aina');