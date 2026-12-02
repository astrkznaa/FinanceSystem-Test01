CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_date TEXT NOT NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('income', 'expense')),
  category TEXT NOT NULL CHECK (
    (
      tx_type = 'income' AND category IN (
        'agency', 'common', 'personal', 'company'
      )
    )
    OR
    (
      tx_type = 'expense' AND category IN (
        'maintenance', 'fuel', 'funerals', 'meal', 'allowance', 'other'
      )
    )
  ),
  description TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount >= 0),
  member_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
