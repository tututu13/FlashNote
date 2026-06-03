Page({
  data: { notes:[], avatarUrl:"", nickname:"" },
  onLoad: function(options) {
    let userId = options.userId || ""
    if (!userId) { wx.showToast({title:"链接无效",icon:"none"}); return }
    let that = this
    wx.cloud.database().collection("public_feed")
      .where({ userId: userId })
      .orderBy("date","desc").orderBy("time","desc")
      .get()
      .then(function(res){ that.setData({ notes: res.data || [] }) })
      .catch(function(){ that.setData({ notes: [] }) })
  }
})