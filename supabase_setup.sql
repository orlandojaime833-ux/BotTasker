-- ══════════════════════════════════════════
-- 🗄️ TASKBOT + REFERRAL — SQL Setup
-- Cole no SQL Editor do Supabase e execute
-- ══════════════════════════════════════════

-- Usuários
CREATE TABLE IF NOT EXISTS users (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  telegram_id TEXT UNIQUE NOT NULL,
  name TEXT,
  username TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tarefas
CREATE TABLE IF NOT EXISTS tasks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  title TEXT NOT NULL,
  done BOOLEAN DEFAULT FALSE,
  priority TEXT DEFAULT 'low' CHECK (priority IN ('low', 'medium', 'high')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  done_at TIMESTAMPTZ
);

-- Referral: quem criou link e contagem
CREATE TABLE IF NOT EXISTS referrals (
  username TEXT PRIMARY KEY,
  unique_code TEXT UNIQUE NOT NULL,
  count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Quem já foi indicado (evita duplicatas)
CREATE TABLE IF NOT EXISTS used_referrals (
  user_id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_tasks_telegram_id ON tasks(telegram_id);
CREATE INDEX IF NOT EXISTS idx_tasks_done ON tasks(done);
CREATE INDEX IF NOT EXISTS idx_referrals_code ON referrals(unique_code);

-- Row Level Security
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE used_referrals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all anon" ON tasks FOR ALL USING (true);
CREATE POLICY "Allow all anon" ON users FOR ALL USING (true);
CREATE POLICY "Allow all anon" ON referrals FOR ALL USING (true);
CREATE POLICY "Allow all anon" ON used_referrals FOR ALL USING (true);
