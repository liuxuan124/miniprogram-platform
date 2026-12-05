function isFreePayResponse(res) {
  if (!res || typeof res !== 'object') return false
  return res.free === true || res.free === 'true' || res.freeOrder === true
}

function normalizePaymentParams(res) {
  const params = (res && (res.payment || res.pay_params)) || res || {}
  return {
    timeStamp: String(params.timeStamp || params.timestamp || ''),
    nonceStr: params.nonceStr || params.nonce_str || '',
    package: params.package || (params.prepayId ? `prepay_id=${params.prepayId}` : ''),
    signType: params.signType || params.sign_type || 'RSA',
    paySign: params.paySign || params.pay_sign || '',
  }
}

function isVirtualPayResponse(res) {
  const params = (res && (res.payment || res.pay_params)) || res || {}
  return params.payChannel === 'wx_virtual' || params.pay_channel === 'wx_virtual'
}

function normalizeVirtualPaymentParams(res) {
  const params = (res && (res.payment || res.pay_params)) || res || {}
  return {
    mode: params.virtualPayMode || params.virtual_pay_mode || 'short_series_goods',
    signData: String(params.signData || params.sign_data || ''),
    paySig: String(params.paySig || params.pay_sig || ''),
    signature: String(params.signature || ''),
  }
}

function requestPayment(res) {
  // 后端对实付 0 元直接完成，无需调起微信支付
  if (isFreePayResponse(res)) {
    return Promise.resolve({ free: true })
  }
  // 微信官方虚拟支付通道（道具直购 short_series_goods，iOS 虚拟商品）
  if (isVirtualPayResponse(res)) {
    if (typeof wx.requestVirtualPayment !== 'function') {
      return Promise.reject({ code: 'UNSUPPORTED_VIRTUAL_PAY', message: '当前微信版本过低，请升级微信后重试' })
    }
    const vp = normalizeVirtualPaymentParams(res)
    if (!vp.signData || !vp.paySig || !vp.signature) {
      return Promise.reject({ code: 'INVALID_VIRTUAL_PAY_PARAMS', message: '虚拟支付参数不完整' })
    }
    return new Promise((resolve, reject) => {
      wx.requestVirtualPayment({
        mode: vp.mode,
        signData: vp.signData,
        paySig: vp.paySig,
        signature: vp.signature,
        success: resolve,
        fail: reject,
      })
    })
  }
  const params = normalizePaymentParams(res)
  if (!params.timeStamp || !params.nonceStr || !params.package || !params.paySign) {
    return Promise.reject({ code: 'INVALID_PAY_PARAMS', message: '支付参数不完整' })
  }
  return new Promise((resolve, reject) => {
    wx.requestPayment({
      ...params,
      success: resolve,
      fail: reject,
    })
  })
}

module.exports = { normalizePaymentParams, requestPayment, isFreePayResponse, isVirtualPayResponse }
