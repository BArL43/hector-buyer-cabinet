PRAGMA foreign_keys = ON;

CREATE TABLE buyers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  inn TEXT NOT NULL CHECK (length(inn) = 10),
  kpp TEXT NOT NULL CHECK (length(kpp) = 9),
  address TEXT NOT NULL,
  email TEXT NOT NULL
) STRICT;

CREATE TABLE orders (
  number TEXT PRIMARY KEY,
  buyer_id INTEGER NOT NULL REFERENCES buyers(id),
  currency TEXT NOT NULL CHECK (currency = 'RUB')
) STRICT;

CREATE TABLE lines (
  order_no TEXT NOT NULL REFERENCES orders(number),
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  requested TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  PRIMARY KEY (order_no, line_no)
) STRICT;

-- Отсутствие строки в offers означает, что предложение ещё не поступило.
CREATE TABLE offers (
  order_no TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  title TEXT NOT NULL,
  sku TEXT,
  price INTEGER NOT NULL CHECK (price > 0),
  eta TEXT,
  PRIMARY KEY (order_no, line_no),
  FOREIGN KEY (order_no, line_no) REFERENCES lines(order_no, line_no)
) STRICT;

CREATE TABLE invoices (
  number TEXT PRIMARY KEY,
  order_no TEXT NOT NULL REFERENCES orders(number),
  payment TEXT NOT NULL CHECK (payment IN ('unpaid', 'paid')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  UNIQUE (number, order_no)
) STRICT;

-- Снимок условий на момент выставления. Цена не зависит от изменений offers.
CREATE TABLE invoice_lines (
  invoice_no TEXT NOT NULL,
  order_no TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  title TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  PRIMARY KEY (invoice_no, line_no),
  FOREIGN KEY (invoice_no, order_no) REFERENCES invoices(number, order_no),
  FOREIGN KEY (order_no, line_no) REFERENCES lines(order_no, line_no)
) STRICT;

CREATE TABLE documents (
  invoice_no TEXT NOT NULL REFERENCES invoices(number),
  filename TEXT NOT NULL,
  digest TEXT NOT NULL CHECK (length(digest) = 64),
  bytes BLOB NOT NULL CHECK (length(bytes) > 0),
  PRIMARY KEY (invoice_no, filename)
) STRICT;
