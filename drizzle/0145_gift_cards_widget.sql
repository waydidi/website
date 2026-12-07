-- Track 6: Ride Gift Cards (purchasable digital vouchers with server-side fixed denominations)
CREATE TABLE IF NOT EXISTS gift_cards (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  remaining_minor INTEGER NOT NULL CHECK(remaining_minor >= 0 AND remaining_minor <= amount_minor),
  currency TEXT NOT NULL DEFAULT 'THB',
  purchaser_name TEXT NOT NULL,
  purchaser_email TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  personal_message TEXT,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment', 'active', 'redeemed', 'void')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gift_cards_status ON gift_cards(status);
CREATE INDEX IF NOT EXISTS idx_gift_cards_purchaser_email ON gift_cards(purchaser_email);
CREATE INDEX IF NOT EXISTS idx_gift_cards_created_at ON gift_cards(created_at);
