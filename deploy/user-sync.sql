-- MED小屋账号云同步表（CloudBase PostgreSQL / auth_v2）
-- 每行 = 某用户的一个同步模块（module：docs / doc:<id> / qa / quiz_wrong / quiz_fav / quiz_stats / journal / feedback / settings）
--
-- 应用方式：CloudBase CLI 的 `tcb db execute --sql` 一次只执行一条语句，请逐条执行下面每条 SQL（幂等，可重复运行）：
--   npx --yes --package @cloudbase/cli@3.10.1 tcb db execute -e med-cabin-d4ge2uvfy41e2e806 --sql "<单条语句>"
--
-- 前置：
--   1) 开启邮箱登录：`tcb env login set -e <envId> --email-login true`
--   2) 启用 email provider（内置腾讯云邮件通道，或自定义 SMTP），使邮箱验证码可以送达：
--      `tcb api tcb ModifyProvider --body '{"EnvId":"<envId>","Id":"email","On":"TRUE","EmailConfig":{"On":"TRUE","SmtpConfig":{}}}'`
--   3) 环境为 PostgreSQL 模式（auth.uid() 返回 text；RLS 依赖 auth.uid() / auth.role()）

CREATE TABLE IF NOT EXISTS public.user_sync (
  user_id text NOT NULL DEFAULT auth.uid(),
  module text NOT NULL,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, module)
);

ALTER TABLE public.user_sync ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sync TO authenticated;

GRANT ALL ON public.user_sync TO service_role;

REVOKE ALL ON public.user_sync FROM anon;

DROP POLICY IF EXISTS user_sync_select_own ON public.user_sync;
CREATE POLICY user_sync_select_own ON public.user_sync FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS user_sync_insert_own ON public.user_sync;
CREATE POLICY user_sync_insert_own ON public.user_sync FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_sync_update_own ON public.user_sync;
CREATE POLICY user_sync_update_own ON public.user_sync FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_sync_delete_own ON public.user_sync;
CREATE POLICY user_sync_delete_own ON public.user_sync FOR DELETE TO authenticated USING (user_id = auth.uid());
