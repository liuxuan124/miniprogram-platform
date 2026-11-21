// 会员中心相关API
const request = require('../utils/request')

// 获取会员信息
function getMemberInfo() {
  return request.get('/api/v1/mp/member/info', {}, { showError: false })
}

// 获取积分记录
function getPointsLog(params) {
  return request.get('/api/v1/mp/member/points-log', params)
}

// 签到
function signIn() {
  return request.post('/api/v1/mp/member/sign-in')
}

// 获取签到状态：后端无独立 /sign-in/status 端点，改读 /member/info 的真实字段（todaySigned / continuousSignDays）
function getSignInStatus() {
  return getMemberInfo()
    .then((data) => ({
      todaySigned: !!(data && (data.todaySigned || data.today_signed)),
      streak: (data && (data.continuousSignDays != null ? data.continuousSignDays : data.continuous_sign_days)) || 0,
    }))
    .catch(() => null)
}

module.exports = {
  getMemberInfo,
  getPointsLog,
  signIn,
  getSignInStatus,
}
