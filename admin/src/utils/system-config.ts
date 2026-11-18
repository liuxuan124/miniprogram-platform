/** 系统配置 API 与表单字段互转 */

export interface RawConfigItem {
  configKey?: string
  key?: string
  configValue?: string
  value?: string
  type?: string
}

const SENSITIVE_FORM_KEYS = new Set(['appSecret', 'oaAppSecret', 'apiV3Key', 'uploadKey', 'ossAccessKeySecret', 'cosSecretKey', 'qiniuSecretKey'])

/** 表单字段 -> 数据库 configKey */
export const FORM_TO_DB_KEY: Record<string, string> = {
  appName: 'site_name',
  appId: 'wx_appid',
  appSecret: 'wx_app_secret',
  oaAppId: 'wx_oa_appid',
  oaAppSecret: 'wx_oa_app_secret',
  originalId: 'originalId',
  logoUrl: 'site_logo',
  shareGuide: 'miniappShareTitle',
  uploadKey: 'wx_upload_key',
  enablePayment: 'enablePayment',
  payEnv: 'payEnv',
  mchId: 'wx_mch_id',
  apiV3Key: 'wx_mch_key',
  certSerialNo: 'certSerialNo',
  certUploaded: 'certUploaded',
  paymentNotifyUrl: 'wx_pay_notify_url',
  refundNotifyUrl: 'wx_refund_notify_url',
  privacyPolicyUrl: 'privacy_policy_url',
  userAgreementUrl: 'user_agreement_url',
  servicePhone: 'service_phone',
}

/** 数据库 configKey -> 表单字段 */
export const DB_TO_FORM_KEY: Record<string, string> = {
  appName: 'appName',
  site_name: 'appName',
  wx_appid: 'appId',
  appId: 'appId',
  wx_app_secret: 'appSecret',
  appSecret: 'appSecret',
  wx_oa_appid: 'oaAppId',
  oaAppId: 'oaAppId',
  wx_oa_app_secret: 'oaAppSecret',
  oaAppSecret: 'oaAppSecret',
  originalId: 'originalId',
  site_logo: 'logoUrl',
  logoUrl: 'logoUrl',
  miniappShareTitle: 'shareGuide',
  shareGuide: 'shareGuide',
  wx_upload_key: 'uploadKey',
  uploadKey: 'uploadKey',
  enablePayment: 'enablePayment',
  payEnv: 'payEnv',
  wx_mch_id: 'mchId',
  mchId: 'mchId',
  wx_mch_key: 'apiV3Key',
  apiV3Key: 'apiV3Key',
  certSerialNo: 'certSerialNo',
  certUploaded: 'certUploaded',
  wx_pay_notify_url: 'paymentNotifyUrl',
  paymentNotifyUrl: 'paymentNotifyUrl',
  wx_refund_notify_url: 'refundNotifyUrl',
  refundNotifyUrl: 'refundNotifyUrl',
  privacy_policy_url: 'privacyPolicyUrl',
  privacyPolicyUrl: 'privacyPolicyUrl',
  user_agreement_url: 'userAgreementUrl',
  userAgreementUrl: 'userAgreementUrl',
  service_phone: 'servicePhone',
  servicePhone: 'servicePhone',
}

export function extractConfigList(payload: unknown): RawConfigItem[] {
  if (!payload) return []
  if (Array.isArray(payload)) return payload as RawConfigItem[]
  if (typeof payload === 'object' && Array.isArray((payload as { configs?: RawConfigItem[] }).configs)) {
    return (payload as { configs: RawConfigItem[] }).configs
  }
  return []
}

export function readConfigEntry(item: RawConfigItem): { key: string; value: string } {
  return {
    key: item.configKey || item.key || '',
    value: String(item.configValue ?? item.value ?? ''),
  }
}

/**
 * 把 `getConfigsSilent` 的返回摊平成 `{ configKey: value }`，并**顺带把 JSON 字符串解析成对象**。
 *
 * 🔴 2026-10-07 从 `appearance-hub.vue` 抽到这里，因为工作台与「业务方案与能力」
 *    composable 都要读同一批 `system_config`。两处各写一遍的后果实测过：
 *    composable 直接用 `readConfigEntry`（返回 `String(value)`）喂给 `parseFeatureFlags`，
 *    解析器既拿不到数组也拿不到对象 → 返回 null → **所有能力都被当成关闭**，
 *    界面上表现为"变化摘要恒显示保持不变"，而且不报错。
 *
 * getConfigsSilent 有两种返回形状（分组数组 / 扁平数组），都要兼容。
 */
export function flattenConfigs(d: unknown): Record<string, unknown> {
  const arr = Array.isArray(d) ? (d as Array<Record<string, unknown>>) : []
  const rows = arr.length && arr[0]?.configs
    ? arr.flatMap((g) => (Array.isArray(g.configs) ? (g.configs as Array<Record<string, unknown>>) : []))
    : arr
  const out: Record<string, unknown> = {}
  for (const r of rows) {
    const k = String(r?.configKey || r?.key || '')
    if (!k) continue
    let v: unknown = r?.configValue ?? r?.value ?? ''
    // 只对看起来像 JSON 的字符串做解析，避免把纯文本配置（如站点名）改坏
    if (typeof v === 'string' && /^[[{]/.test(v.trim())) {
      try { v = JSON.parse(v) } catch { /* 保持原串 */ }
    }
    out[k] = v
  }
  return out
}

export function isMaskedSensitiveValue(value: string): boolean {
  return value.includes('****')
}

export function shouldSkipSensitiveSave(formKey: string, value: unknown): boolean {
  if (!SENSITIVE_FORM_KEYS.has(formKey)) return false
  const text = String(value ?? '').trim()
  return !text || isMaskedSensitiveValue(text)
}

export function toConfigUpdateItems(data: Record<string, unknown>, group: string) {
  return Object.entries(data)
    .filter(([key, value]) => !shouldSkipSensitiveSave(key, value))
    .map(([key, value]) => ({
      configKey: FORM_TO_DB_KEY[key] || key,
      configValue: typeof value === 'object' ? JSON.stringify(value) : String(value ?? ''),
      configGroup: group,
      description: key,
    }))
}

/** 配置列表中是否已有上传密钥（脱敏值也算已配置） */
export function hasStoredUploadKey(configs: RawConfigItem[]): boolean {
  return configs.some((item) => {
    const { key, value } = readConfigEntry(item)
    if (key !== 'wx_upload_key' && key !== 'uploadKey') return false
    const text = String(value ?? '').trim()
    return !!text && (text.includes('PRIVATE KEY') || text.includes('****'))
  })
}

export function applyConfigListToForm(
  configs: RawConfigItem[],
  targets: Array<Record<string, unknown>>,
  keyMap: Record<string, string> = DB_TO_FORM_KEY,
) {
  configs.forEach((item) => {
    const { key: rawKey, value } = readConfigEntry(item)
    if (!rawKey) return

    const formKey = keyMap[rawKey] || rawKey
    if (shouldSkipSensitiveSave(formKey, value)) return

    targets.forEach((target) => {
      if (!(formKey in target)) return
      const current = target[formKey]
      if (typeof current === 'boolean') {
        target[formKey] = value === 'true'
      } else if (typeof current === 'number') {
        target[formKey] = Number(value) || 0
      } else {
        target[formKey] = value
      }
    })
  })
}
