-- MED小屋：APP（网页/桌面/安卓）与微信小程序个人资料库互通绑定表
-- 每行 = 用户在 APP 设置页生成的一次性 6 位绑定码（10 分钟有效），由小程序云函数 medSync 兑换
-- 应用方式：tcb db execute 一次只执行一条语句，请逐条执行下面每条 SQL（幂等，可重复运行）
--   npx --yes --package @cloudbase/cli@3.10.1 tcb db execute -e med-cabin-d4ge2uvfy41e2e806 --sql "<单条语句>"

CREATE TABLE IF NOT EXISTS public.sync_pair_codes (
  code text PRIMARY KEY,
  user_id text NOT NULL DEFAULT auth.uid(),
  email text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sync_pair_codes ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.sync_pair_codes TO authenticated;

GRANT ALL ON public.sync_pair_codes TO service_role;

REVOKE ALL ON public.sync_pair_codes FROM anon;

DROP POLICY IF EXISTS sync_pair_codes_select_own ON public.sync_pair_codes;
CREATE POLICY sync_pair_codes_select_own ON public.sync_pair_codes FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS sync_pair_codes_insert_own ON public.sync_pair_codes;
CREATE POLICY sync_pair_codes_insert_own ON public.sync_pair_codes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS sync_pair_codes_delete_own ON public.sync_pair_codes;
CREATE POLICY sync_pair_codes_delete_own ON public.sync_pair_codes FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 微信 openid 与 APP 邮箱账号 UID 的一对一绑定（仅云函数 medSync 使用服务端密钥读写）
CREATE TABLE IF NOT EXISTS public.sync_bindings (
  openid text PRIMARY KEY,
  user_id text NOT NULL,
  email text,
  bound_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sync_bindings ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.sync_bindings TO service_role;

REVOKE ALL ON public.sync_bindings FROM anon, authenticated;

-- 大资料片段分片暂存表（仅云函数 medSync 服务端读写，提交后合并到 user_sync 并清理）
CREATE TABLE IF NOT EXISTS public.sync_stage (
  user_id text NOT NULL,
  token text NOT NULL,
  doc_id text NOT NULL,
  part int NOT NULL,
  b64_part text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, token, part)
);

ALTER TABLE public.sync_stage ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.sync_stage TO service_role;

REVOKE ALL ON public.sync_stage FROM anon, authenticated;
