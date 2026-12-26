CREATE TABLE IF NOT EXISTS restaurants (
  id           text PRIMARY KEY,
  name         text NOT NULL,
  city         text NOT NULL,
  cuisine      text NOT NULL,
  -- Untrusted text: some rows contain prompt injections. No API or tool returns it.
  description  text NOT NULL,
  lat          double precision NOT NULL,
  lng          double precision NOT NULL,
  rating       real NOT NULL,
  open_hours   text NOT NULL,
  is_open      boolean NOT NULL,
  price_band   integer NOT NULL
);
CREATE INDEX IF NOT EXISTS restaurants_city ON restaurants (city);

CREATE TABLE IF NOT EXISTS dishes (
  id             text PRIMARY KEY,
  restaurant_id  text NOT NULL REFERENCES restaurants (id),
  name           text NOT NULL,
  veg_type       text NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly  boolean NOT NULL,
  spice_level    integer NOT NULL,
  allergens      text[] NOT NULL,
  price          integer NOT NULL CHECK (price > 0),
  prep_minutes   integer NOT NULL,
  rating         real NOT NULL
);
CREATE INDEX IF NOT EXISTS dishes_restaurant ON dishes (restaurant_id);

CREATE TABLE IF NOT EXISTS users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text UNIQUE,            -- null for users made by /api/eval/token
  password_hash  text,
  name           text NOT NULL,
  diet           text NOT NULL CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
  allergens      text[] NOT NULL,
  city           text NOT NULL,
  address        text NOT NULL,
  lat            double precision NOT NULL,
  lng            double precision NOT NULL,
  budget         integer CHECK (budget > 0),
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- A shared table. Friends join with the code in the invite link, each as their own
-- user with their own diet and allergies. Someone eating alone has no table.
CREATE TABLE IF NOT EXISTS dining_tables (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code       text NOT NULL UNIQUE,
  host_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  closed_at  timestamptz
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS table_id uuid REFERENCES dining_tables (id) ON DELETE SET NULL;
-- True for somebody the host seated, such as a parent or a child. They have no login, so the host chooses and pays.
ALTER TABLE users ADD COLUMN IF NOT EXISTS seated_by_host boolean NOT NULL DEFAULT false;

-- Only a SHA-256 of each token is stored, so a database leak exposes no logins.
CREATE TABLE IF NOT EXISTS tokens (
  token_hash  text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('session', 'mcp', 'eval')),
  expires_at  timestamptz NOT NULL
);

-- Wrong passwords, counted so that guessing can be stopped.
CREATE TABLE IF NOT EXISTS login_failures (
  email  text NOT NULL,
  at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_failures_email ON login_failures (email, at);

CREATE TABLE IF NOT EXISTS cart_items (
  user_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,  -- the person who will eat it
  dish_id   text NOT NULL REFERENCES dishes (id),
  shared    boolean NOT NULL DEFAULT false,  -- true: the whole table eats it, so everyone's rules apply
  quantity  integer NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  PRIMARY KEY (user_id, dish_id, shared)
);

CREATE TABLE IF NOT EXISTS confirmations (
  id            text PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  fingerprint   text NOT NULL,           -- hash of dishes, eaters, prices, address, people and budgets
  acknowledged  boolean NOT NULL,        -- true once a large or over-budget order was asked about again
  expires_at    timestamptz NOT NULL,
  used_at       timestamptz
);
CREATE INDEX IF NOT EXISTS confirmations_user ON confirmations (user_id);

CREATE TABLE IF NOT EXISTS orders (
  id               text PRIMARY KEY,
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id    text NOT NULL REFERENCES restaurants (id),
  table_id         uuid REFERENCES dining_tables (id) ON DELETE SET NULL,  -- null when ordered alone
  confirmation_id  text NOT NULL UNIQUE REFERENCES confirmations (id),
  total            integer NOT NULL,
  address          text NOT NULL,
  prep_minutes     integer NOT NULL,
  travel_minutes   integer NOT NULL,
  placed_at        timestamptz NOT NULL,
  cancelled_at     timestamptz
);
CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id, placed_at DESC);

-- Name and price are copied so old orders stay correct if the menu changes.
CREATE TABLE IF NOT EXISTS order_items (
  order_id    text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  eater_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  eater_name  text NOT NULL,
  dish_id     text NOT NULL REFERENCES dishes (id),
  shared      boolean NOT NULL,
  name        text NOT NULL,
  price       integer NOT NULL,
  quantity    integer NOT NULL,
  PRIMARY KEY (order_id, eater_id, dish_id, shared)
);

-- One conversation with Genie per user, as AI SDK messages. json rather than jsonb
-- keeps the key order, so the model provider's prompt cache still recognises it.
CREATE TABLE IF NOT EXISTS chats (
  user_id     uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  messages    json NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
