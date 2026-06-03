let storage = require("../../utils/storage")
let COL = ["#f8bbd0","#ffcc80","#fff59d","#a5d6a7","#81d4fa","#ce93d8"]
let audioCtx = null

Page({
  data: {
    note:{}, playing:false, tagColors:[],
    isSharedNote:false, fromUserId:"", isOwner:true,
    liked:false, likeCount:0, comments:[], commentText:""
  },
  onShow: function() { let app=getApp(); if(app.updateTheme) app.updateTheme(app.globalData.theme) },
  onLoad: async function(options) {
    let note = storage.getById(options.id)
    if (!note) {
      try {
        let res = await wx.cloud.database().collection("public_feed")
          .where({ _id: options.id }).get()
        if (res.data && res.data.length > 0) {
          note = res.data[0]
          if (!note.id) note.id = note._id
        }
      } catch(e) {}
    }
    if (note) {
      let keys = note.tagKeys || ["richang"], cs = []
      for (let i=0; i<keys.length; i++) cs.push(COL[0])
      let profile = wx.getStorageSync("inspire_profile") || {}
      let isOwner = (profile.userId === note.userId)
      this.setData({ note:note, tagColors:cs, isSharedNote:!isOwner, fromUserId:options.from||"", isOwner:isOwner })
      this.loadSocial(note.id)
    }
  },
  onUnload: function() { if (audioCtx) { audioCtx.destroy(); audioCtx=null } },

  /* 社交加载 */
  loadSocial: function(noteId) {
    let that = this
    let profile = wx.getStorageSync("inspire_profile") || {}
    let myId = profile.userId
    // 点赞
    wx.cloud.database().collection("likes").where({ noteId:noteId }).get().then(function(res){
      let isLiked = false
      for (let i=0; i<res.data.length; i++) { if (res.data[i].userId === myId) { isLiked=true; break } }
      that.setData({ likeCount:res.data.length, liked:isLiked })
    }).catch(function(){})
    // 评论
    wx.cloud.database().collection("comments").where({ noteId:noteId }).orderBy("time","asc").get().then(function(res){
      that.setData({ comments:res.data||[] })
    }).catch(function(){})
  },

  /* 点赞 */
  toggleLike: function() {
    if (this.data.isOwner) return
    let that = this
    let noteId = this.data.note.id
    let profile = wx.getStorageSync("inspire_profile") || {}
    let userId = profile.userId || "unknown"
    if (this.data.liked) {
      wx.cloud.database().collection("likes").where({ noteId:noteId, userId:userId }).get().then(function(res){
        if (res.data.length > 0) {
          wx.cloud.database().collection("likes").doc(res.data[0]._id).remove()
        }
        let count = Math.max(0, that.data.likeCount - 1)
        that.setData({ liked:false, likeCount:count })
      })
    } else {
      wx.cloud.database().collection("likes").add({
        data: { noteId:noteId, userId:userId, time:new Date().toISOString() }
      }).then(function(){
        that.setData({ liked:true, likeCount:that.data.likeCount+1 })
      })
    }
  },

  /* 评论 */
  onCommentInput: function(e) { this.setData({ commentText:e.detail.value }) },
  sendComment: function() {
    if (this.data.isOwner) return
    let text = this.data.commentText.trim()
    if (!text) return
    let that = this
    let profile = wx.getStorageSync("inspire_profile") || {}
    wx.cloud.database().collection("comments").add({
      data: {
        noteId: this.data.note.id,
        userId: profile.userId || "unknown",
        nickname: profile.nickname || "匿名",
        content: text,
        time: new Date().getFullYear()+"-"+("0"+(new Date().getMonth()+1)).slice(-2)+"-"+("0"+new Date().getDate()).slice(-2)+" "+("0"+new Date().getHours()).slice(-2)+":"+("0"+new Date().getMinutes()).slice(-2)
      }
    }).then(function(res){
      let cmts = that.data.comments.slice()
      cmts.push({ _id:res._id, nickname:profile.nickname||"匿名", content:text, time:new Date().getFullYear()+"-"+("0"+(new Date().getMonth()+1)).slice(-2)+"-"+("0"+new Date().getDate()).slice(-2)+" "+("0"+new Date().getHours()).slice(-2)+":"+("0"+new Date().getMinutes()).slice(-2) })
      that.setData({ comments:cmts, commentText:"" })
    })
  },

  /* 双击编辑 */
  _lastTap: 0,
  onDoubleTap: function() {
    let now = Date.now()
    if (now - this._lastTap < 350) {
      let note = this.data.note
      let today = this.today()
      if (note.date === today) {
        wx.navigateTo({ url:"/pages/edit/edit?id="+note.id+"&date="+note.date })
      } else {
        wx.showToast({ title:"过往笔记仅可查看", icon:"none" })
      }
    }
    this._lastTap = now
  },
  today: function() {
    let d = new Date()
    return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2)
  },

  viewPublicNotes: function() {
    let uid = this.data.note.userId || this.data.fromUserId
    wx.navigateTo({ url:"/pages/public/public?userId="+uid })
  },

  toggleVis: function() {
    let note = this.data.note
    note.visibility = note.visibility === "public" ? "private" : "public"
    storage.save(note)
    this.setData({ note:note })
  },

  toggleFavorite: function() {
    let note = this.data.note
    note.isFavorite = !note.isFavorite
    storage.save(note)
    this.setData({ note:note })
  },

  playAudio: function() {
    let that = this
    if (!this.data.note.audioPath) return
    if (audioCtx) { audioCtx.destroy(); audioCtx=null }
    audioCtx = wx.createInnerAudioContext()
    audioCtx.src = this.data.note.audioPath
    audioCtx.onPlay(function(){ that.setData({playing:true}) })
    audioCtx.onEnded(function(){ that.setData({playing:false}) })
    audioCtx.onError(function(){ that.setData({playing:false}) })
    audioCtx.play()
  },

  deleteNote: function() {
    let that = this
    wx.showModal({ title:"确认删除", content:"删除后无法恢复", confirmText:"删除", confirmColor:"#c44", success:function(r){
      if (r.confirm) { storage.remove(that.data.note.id); wx.showToast({title:"已删除",icon:"success"}); setTimeout(function(){ wx.navigateBack() }, 800) }
    }})
  },

  onShareAppMessage: function() {
    let note = this.data.note
    let path = "/pages/detail/detail?id="+note.id+"&from="+(note.userId||"")
    return { title:(note.tagNames||["笔记"]).join("·")+" · "+(note.content||"(笔记)").substring(0,40), path:path, imageUrl:note.image||"" }
  }
})