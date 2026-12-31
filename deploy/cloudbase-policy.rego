# CloudBase OPA 用户策略（authz.user.rego）— MED小屋网页 / APP 匿名访问白名单
#
# 背景：网页版和 APP 没有微信登录态，使用环境 Publishable Key 走 CloudBase HTTP API（entrypoint = tcbopenapi）。
# 平台默认策略会拒绝匿名身份通过 HTTP API 调用云函数，因此这里追加两条最小 allow 规则：
#   1) 只放通云函数 medImport（只读接口：kbSearch / renderPage / quizFetch / bankSample / journalRank / oaSearch …）
#   2) 只放通云存储对象读取（教材/题库的原始页面截图）
# 其它云函数（medAi / medReminders / quickstartFunctions）与其它资源类型仍按平台默认策略处理。
#
# 应用：npx --yes --package @cloudbase/cli@3.10.1 tcb gateway policy set -f deploy/cloudbase-policy.rego -e med-cabin-d4ge2uvfy41e2e806 --yes
# 撤销：npx --yes --package @cloudbase/cli@3.10.1 tcb gateway policy reset -e med-cabin-d4ge2uvfy41e2e806 --yes
package authz.user

allow if {
	input.cloudbase.entrypoint_type == "tcbopenapi"
	input.cloudbase.resource_type == "functions"
	input.subject.auth_type in {"anonymous", "anon"}
	startswith(input.request.path, "/v1/functions/medImport")
}

allow if {
	input.cloudbase.entrypoint_type == "tcbopenapi"
	input.cloudbase.resource_type == "storages"
	input.subject.auth_type in {"anonymous", "anon"}
}
