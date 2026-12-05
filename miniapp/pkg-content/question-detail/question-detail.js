const qaService = require('../../services/qa')
const { createSharePageConfig } = require('../../utils/share')
const { previewRichHtmlImages } = require('../../utils/rich-html')
const { getQaEnabledSync, blockQaNavigation } = require('../../utils/qa-module-gate')

function stripHtml(html) {
  return String(html || '').replace(/<[^>]+>/g, '\n').replace(/\n+/g, '\n').trim()
}

Page({
  ...createSharePageConfig(),
  data: {
    moduleEnabled: false,
    askLabel: '我也要提问',
    loading: true,
    question: null,
    answerHtml: '',
    answerPlain: '',
  },

  onLoad(options) {
    const enabled = getQaEnabledSync()
    this.setData({ moduleEnabled: enabled })
    if (!enabled) return
    this._questionId = options.id
    if (!this._questionId) return
    this._loadDetail(this._questionId)
  },

  onShareAppMessage() {
    const q = this.data.question || {}
    return {
      title: (q.body || '问答详情').slice(0, 30),
      path: `/pkg-content/question-detail/question-detail?id=${this._questionId}`,
    }
  },

  onShareTimeline() {
    const q = this.data.question || {}
    return {
      title: (q.body || '问答详情').slice(0, 30),
      query: `id=${this._questionId}`,
    }
  },

  onGoAsk() {
    if (blockQaNavigation('/pkg-content/question-ask/question-ask')) return
    wx.navigateTo({ url: '/pkg-content/question-ask/question-ask' })
  },

  onRichContentTap() {
    previewRichHtmlImages(this.data.answerHtml)
  },

  _loadDetail(id) {
    this.setData({ loading: true })
    qaService.getQuestionDetail(id)
      .then((data) => {
        const answer = data.answer || {}
        this.setData({
          loading: false,
          question: {
            id: data.id,
            body: data.body,
            userNickname: data.userNickname || '用户',
            createTime: String(data.createTime || '').slice(0, 16).replace('T', ' '),
            adminName: answer.adminName || '墨太白',
          },
          answerHtml: answer.content || '',
          answerPlain: stripHtml(answer.content || ''),
        })
      })
      .catch(() => {
        this.setData({ loading: false })
        wx.showToast({ title: '加载失败', icon: 'none' })
      })
  },
})
