let storage = require("../../utils/storage")
let COL = ["#f8bbd0","#ffcc80","#fff59d","#a5d6a7","#81d4fa","#ce93d8","#f48fb1","#80cbc4","#bcaaa4","#ffab91"]
let recorder = null

Page({
  data: {
    selectedTagKeys:[], selectedTagNames:[], selectedTagColors:[],
    content:"", date:"",
    recording:false, isPublic:true,
    showTagPicker:false, allTags:[], newTagName:"", inputFocus:false,
    editId:"",
    editMode:false  // inline editing mode
  },
  onShow: function() { let app=getApp(); if(app.updateTheme) app.updateTheme(app.globalData.theme) },
  onLoad: function(options) {
    this.setData({ date: options.date || this.today() })
    if (options.image) {
      let img = decodeURIComponent(options.image)
      this.setData({ image: img })
    }
    if (options.id) {
      let note = storage.getById(options.id)
      if (note) {
        this.setData({
          editId: note.id,
          content: note.content || "",
          selectedTagKeys: note.tagKeys || ["richang"],
          selectedTagNames: note.tagNames || ["日常"],
          audioPath: note.audioPath || "",
          image: note.image || "",
          isPublic: note.visibility === "public"
        })
      }
    }
    this.refreshTags()
    this.updateTagColors()
  },
  onUnload: function() {
    if (recorder) { recorder.stop(); recorder=null }
  },

  updateTagColors: function() {
    let keys = this.data.selectedTagKeys, tags = storage.getTags(), cs = []
    for (let i=0; i<keys.length; i++) {
      for (let j=0; j<tags.length; j++) {
        if (tags[j].key === keys[i]) { cs.push(COL[j % COL.length]); break }
      }
    }
    this.setData({ selectedTagColors:cs })
  },

  refreshTags: function() {
    let tags = storage.getTags(), list = [], sel = this.data.selectedTagKeys
    for (let i=0; i<tags.length; i++) {
      list.push({
        key:tags[i].key, name:tags[i].name, color:COL[i % COL.length],
        selected: sel.indexOf(tags[i].key) >= 0,
        canDelete: tags.length > 1
      })
    }
    this.setData({ allTags:list })
  },

  openTagPicker: function() { this.refreshTags(); this.setData({ showTagPicker:true, newTagName:"", inputFocus:false })
    let that = this; setTimeout(function(){ that.setData({ inputFocus:true }) }, 300) },
  closeTagPicker: function() { this.setData({ showTagPicker:false }) },

  toggleTag: function(e) {
    let key = e.currentTarget.dataset.key, name = e.currentTarget.dataset.name
    let keys = this.data.selectedTagKeys.slice(), names = this.data.selectedTagNames.slice()
    let idx = keys.indexOf(key)
    if (idx >= 0) { keys.splice(idx,1); names.splice(idx,1) }
    else { keys.push(key); names.push(name) }
    this.setData({ selectedTagKeys:keys, selectedTagNames:names })
    this.updateTagColors(); this.refreshTags()
  },

  onNewTagInput: function(e) { this.setData({ newTagName:e.detail.value }) },

  createTag: function() {
    let name = this.data.newTagName; if (!name || !name.trim || !name.trim()) return; name = name.trim()
    let key = "tag_"+Date.now(); storage.addTag(name, key)
    let keys = this.data.selectedTagKeys.slice(); keys.push(key)
    let names = this.data.selectedTagNames.slice(); names.push(name)
    this.setData({ selectedTagKeys:keys, selectedTagNames:names, showTagPicker:false, newTagName:"" })
    this.updateTagColors()
  },

  confirmDeleteTag: function(e) {
    let that = this, key = e.currentTarget.dataset.key
    wx.showModal({ title:"确认删除", content:"删除标签不会影响已有笔记", confirmText:"删除", confirmColor:"#c44", success:function(r){
      if (r.confirm) {
        storage.deleteTag(key); that.refreshTags()
        let keys = that.data.selectedTagKeys.slice(), names = that.data.selectedTagNames.slice(), idx = keys.indexOf(key)
        if (idx >= 0) { keys.splice(idx,1); names.splice(idx,1); that.setData({ selectedTagKeys:keys, selectedTagNames:names }); that.updateTagColors() }
      }
    }})
  },

  toggleVis: function() { this.setData({ isPublic:!this.data.isPublic }) },
  onInput: function(e) { this.setData({ content:e.detail.value }) },

  /* 语音录音 — 微信风格长按 */
  voiceStart: function() {
    let that = this
    let go = function() {
      that._voiceStartTime = Date.now()
      that.setData({ recording:true })
      recorder = wx.getRecorderManager()
      recorder.onStop(function(res){
        that.setData({ recording:false })
        // 录音太短（<1秒）视为取消
        if (Date.now() - that._voiceStartTime < 1000) return
        that.setData({ audioPath:res.tempFilePath })
      })
      recorder.onError(function(){
        that.setData({ recording:false })
        wx.showToast({ title:"录音失败", icon:"none" })
      })
      recorder.start({ duration:120000, format:"mp3" })
    }
    wx.getSetting({
      success: function(s) {
        if (s.authSetting["scope.record"]) { go() }
        else {
          wx.authorize({
            scope:"scope.record", success:go,
            fail: function() { wx.showToast({ title:"请开启麦克风权限", icon:"none" }) }
          })
        }
      }
    })
  },
  voiceEnd: function() {
    if (recorder && this.data.recording) {
      recorder.stop()
    }
  },

  removeAudio: function() {
    this.setData({ audioPath:"" })
  },

  save: function() {
    if (!this.data.content.trim() && !this.data.audioPath) { wx.showToast({title:"写点内容吧",icon:"none"}); return }
    let note = {
      id: this.data.editId || Date.now().toString(), date:this.data.date,
      time:("0"+new Date().getHours()).slice(-2)+":"+("0"+new Date().getMinutes()).slice(-2),
      tagKeys:this.data.selectedTagKeys.length>0 ? this.data.selectedTagKeys : ["richang"],
      tagNames:this.data.selectedTagNames.length>0 ? this.data.selectedTagNames : ["日常"],
      content:this.data.content.trim(), image:this.data.image||"", audioPath:this.data.audioPath,
      isFavorite: this.data.isFavorite || false,
      visibility: this.data.isPublic ? "public" : "private"
    }
    storage.save(note)
    wx.vibrateShort({ type:"light" })
    wx.showToast({title:"已保存",icon:"success"})
    let that = this; setTimeout(function(){ wx.reLaunch({ url:"/pages/index/index?from=save" }) }, 800)
  },
  cancel: function() { wx.navigateBack() },
  today: function() {
    let d = new Date(); return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2)
  }
})