const qaService = require('../../services/qa')
const { AuthUtil } = require('../../utils/auth')
const { getQaEnabledSync } = require('../../utils/qa-module-gate')

const DRAFT_KEY = 'motai_qa_ask_draft_v1'

Page({
  data: {
    moduleEnabled: false,
    submitLabel: '提交问题',
    body: '',
    submitting: false,
  },

  onLoad() {
    const enabled = getQaEnabledSync()
    let draft = ''
    try {
      draft = String(wx.getStorageSync(DRAFT_KEY) || '')
    } catch (e) {}
    this.setData({ moduleEnabled: enabled, body: draft })
  },

  onInput(e) {
    const val = (e && e.detail && e.detail.value) || ''
    this.setData({ body: val })
    try {
      wx.setStorageSync(DRAFT_KEY, val)
    } catch (err) {}
  },

  onSubmit() {
    if (!getQaEnabledSync() || this.data.submitting) return
    const body = String(this.data.body || '').trim()
    if (!body) {
      wx.showToast({ title: '请先输入你的问题', icon: 'none' })
      return
    }
    // 先写问题再登录；登录后自动续提，取消登录保留草稿不丢页
    if (!AuthUtil.requireLoginThen('向墨太白提问', () => this._doSubmit(body))) return
    this._doSubmit(body)
  },

  _doSubmit(body) {
    this.setData({ submitting: true })
    qaService.createQuestion({ body })
      .then(() => {
        try { wx.removeStorageSync(DRAFT_KEY) } catch (e) {}
        this.setData({ body: '' })
        wx.showToast({ title: '提交成功', icon: 'success' })
        setTimeout(() => wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/index/index' }) }), 800)
      })
      .catch(() => {})
      .finally(() => this.setData({ submitting: false }))
  },
})
