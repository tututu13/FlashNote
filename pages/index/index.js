let storage = require("../../utils/storage")
let COL = ["#f8bbd0","#ffcc80","#fff59d","#a5d6a7","#81d4fa","#ce93d8","#f48fb1","#80cbc4","#bcaaa4","#ffab91"]

function tagColors(keys) {
  let tags = storage.getTags()
  let cs = []
  for (let i=0; i<keys.length; i++) {
    for (let j=0; j<tags.length; j++) {
      if (tags[j].key === keys[i]) { cs.push(COL[j % COL.length]); break }
    }
  }
  if (cs.length===0) cs.push("#8a857c")
  return cs
}

Page({
  data: {
    week:[], today:"", selected:"", notes:[], searchQuery:"", weekOffset:0,
    showMonth:false, monthTitle:"", monthDays:[], monthYear:0, monthMonth:0,
    showTagList:false, allTagList:[], filterTag:"",
    avatarUrl:"", flashContent:"", recording:false, flashOpen:true, flashFullscreen:true, focusKey:1
  },
  onLoad: function(options) {
    if (options && options.from === "save") {
      this.setData({ flashOpen:false, flashFullscreen:false })
    }
  },
  onShow: async function() {
    this.setData({ today: this.todayStr() })
    this.loadAllNotes()
    // 首次进入弹键盘
    if (this.data.flashOpen) this.setData({ focusKey:this.data.focusKey+1 })
    let app=getApp(); if(app.updateTheme) app.updateTheme(app.globalData.theme)
    // 等云就绪后同步
    let that = this
    setTimeout(function(){
      storage.initSync().then(function(ok){
        if (ok) { that.loadAllNotes(that.data.selected) }
      }).catch(function(){})
    }, 1500)
    let profile = wx.getStorageSync("inspire_profile") || {}
    if (!profile.avatarUrl) {
      // 本地没有，从云恢复
      try {
        let res = await wx.cloud.database().collection("profiles").where({}).get()
        if (res.data && res.data.length > 0) {
          profile = res.data[0]
          wx.setStorageSync("inspire_profile", profile)
          if (profile.tags) wx.setStorageSync("inspire_tags", profile.tags)
          await storage.syncFromCloud()
        }
      } catch(e) {}
    }
    let avatarUrl = profile.avatarUrl || ""
    this.setData({ avatarUrl:avatarUrl })
    if (!avatarUrl && !profile._shown) {
      profile._shown = true
      wx.setStorageSync("inspire_profile", profile)
      let that = this
      setTimeout(function(){ wx.navigateTo({ url:"/pages/login/login" }) }, 1000)
    }
  },
  focusTextarea: function() { this.setData({ flashOpen:true, focusKey:this.data.focusKey+1 }) },
  openFlash: function() { this.setData({ flashOpen:true, focusKey:this.data.focusKey+1 }) },
  closeFlash: function() { this.setData({ flashOpen:false, flashFullscreen:false }) },
  _touchY: 0,
  todayStr: function() { let d=new Date(); return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2) },
  onTouchStart: function(e) { this._touchY = e.touches[0].clientY },
  onTouchEnd: function(e) {
    let dy = e.changedTouches[0].clientY - this._touchY
    if (dy < -80) { this.setData({ flashOpen:false }) }
    else if (dy > 80) { this.setData({ flashOpen:true }) }
  },
  goProfile: function() { wx.navigateTo({ url:"/pages/login/login" }) },
  onFlashInput: function(e) { this.setData({ flashContent:e.detail.value }) },
  saveFlash: function() {
    let content = this.data.flashContent.replace("[📷 已拍照，写点文字...]","").trim()
    if (!content && !this._pendingImage) { wx.showToast({title:"写点什么吧",icon:"none"}); return }
    storage.save({
      id:Date.now().toString(), date:this.data.today,
      time:("0"+new Date().getHours()).slice(-2)+":"+("0"+new Date().getMinutes()).slice(-2),
      tagKeys:["linggan"], tagNames:["灵感"], content:content||"[图片]",
      image:this._pendingImage||"", visibility:"public", isFavorite:false
    })
    this._pendingImage = null
    this.setData({ flashContent:"", flashOpen:false })
    wx.vibrateShort({ type:"light" })
    wx.showToast({title:"已保存",icon:"success"})
    this.loadAllNotes()
  },
  startRecord: function() {
    let that = this
    if (this.data.recording) return
    wx.authorize({ scope:"scope.record", success:function(){
      that.setData({ recording:true })
      that._rec = wx.getRecorderManager()
      that._rec.onStop(function(res){
        that.setData({ recording:false })
        storage.save({
          id:Date.now().toString(), date:that.data.today,
          time:("0"+new Date().getHours()).slice(-2)+":"+("0"+new Date().getMinutes()).slice(-2),
          tagKeys:["linggan"], tagNames:["灵感"], content:"[语音灵感]",
          image:"", visibility:"public", isFavorite:false, audioPath:res.tempFilePath
        })
        wx.vibrateShort({ type:"light" })
        wx.showToast({title:"语音已保存",icon:"success"})
        that.loadAllNotes(that.data.today)
      })
      that._rec.onError(function(){ that.setData({recording:false}) })
      that._rec.start({ duration:120000, format:"mp3" })
    }, fail:function(){ wx.showToast({title:"请开启麦克风权限",icon:"none"}) }})
  },
  stopRecord: function() {
    if (this._rec && this.data.recording) { this._rec.stop() }
  },
  buildWeek: function() {
    let now = new Date(), today = this.fmt(now), noteDates = storage.getDates(), week = []
    let base = new Date(now); base.setDate(base.getDate()+this.data.weekOffset)
    let start = new Date(base); start.setDate(base.getDate()-base.getDay())
    for (let i=0; i<7; i++) {
      let d = new Date(start); d.setDate(start.getDate()+i); let date = this.fmt(d)
      week.push({ date:date, day:d.getDate(), dow:["日","一","二","三","四","五","六"][d.getDay()], hasNote: noteDates.indexOf(date)>=0 })
    }
    this.setData({ week:week, today:today, selected:today }); this.loadAllNotes(today)
  },
  selectDate: function(e) { this.setData({ selected:e.currentTarget.dataset.date, searchQuery:"" }); this.loadAllNotes(this.data.selected) },
  loadAllNotes: function() {
    let q = this.data.searchQuery, notes
    if (q) {
      notes = storage.getAll().filter(function(n){ return n.content.indexOf(q)>=0 || (n.tagNames||[]).join(",").indexOf(q)>=0 })
    } else {
      notes = storage.getAll()
    }
    notes.sort(function(a,b){ return a.date<b.date?1:a.date>b.date?-1:0 })
    for (let i=0; i<notes.length; i++) notes[i].tagColors = tagColors(notes[i].tagKeys||["richang"])
    this.setData({ notes:notes })
  },
  onSearch: function(e) { this.setData({searchQuery:e.detail.value}); this.loadAllNotes() },
  clearSearch: function() { this.setData({searchQuery:""}); this.loadAllNotes() },
  prevWeek: function() { this.setData({weekOffset:this.data.weekOffset-7}); this.buildWeek() },
  nextWeek: function() { this.setData({weekOffset:this.data.weekOffset+7}); this.buildWeek() },
  goToday: function() { this.setData({weekOffset:0}); this.buildWeek() },
  openCamera: function() {
    let that = this
    wx.showActionSheet({ itemList:["拍照","从相册选择"], success:function(r){
      let srcType = r.tapIndex===0 ? ["camera"] : ["album"]
      wx.chooseMedia({ count:1, mediaType:["image"], sourceType:srcType, success:function(res){
        // 拍照后跳到编辑页
        let img = res.tempFiles[0].tempFilePath
        wx.navigateTo({ url:"/pages/edit/edit?date="+that.data.today+"&image="+encodeURIComponent(img) })
      }})
    }})
  },
  newNote: function() { wx.navigateTo({ url:"/pages/edit/edit?date="+this.data.today }) },
  openNote: function(e) { wx.navigateTo({ url:"/pages/detail/detail?id="+e.currentTarget.dataset.id }) },
  doImportExport: function() {
    let that = this
    wx.showActionSheet({ itemList:["导入笔记","导出笔记"], success:function(r){ if(r.tapIndex===0) that.doImport(); else that.doExport() }})
  },
  doImport: function() {
    let that = this
    wx.showActionSheet({ itemList:["从微信文件导入 (JSON)","从剪贴板导入"], success:function(r){
      if (r.tapIndex===0) {
        wx.chooseMessageFile({ count:1, type:"file", extension:["json"], success:function(res){
          try {
            let imported = JSON.parse(wx.getFileSystemManager().readFileSync(res.tempFiles[0].path,"utf8")), list = Array.isArray(imported)?imported:[imported], count=0
            for (let i=0; i<list.length; i++) {
              let n = list[i]; if (!n.content && !n.image) continue
              if (!n.id) n.id = Date.now().toString()+"_"+i; if (!n.tagKeys) n.tagKeys = ["richang"]; if (!n.tagNames) n.tagNames = ["日常"]
              if (!n.date) n.date = that.data.selected; if (!n.time) n.time = ""; if (!n.bold) n.bold = false; if (!n.textColor) n.textColor = "#e8e4dc"
              storage.save(n); count++
            }
            wx.showToast({title:"导入了 "+count+" 条",icon:"success"}); that.buildWeek()
          } catch(e) { wx.showToast({title:"JSON 格式错误",icon:"none"}) }
        }})
      } else {
        wx.getClipboardData({ success:function(r){
          try {
            let imported = JSON.parse(r.data), list = Array.isArray(imported)?imported:[imported], count=0
            for (let i=0; i<list.length; i++) {
              let n = list[i]; if (!n.id) n.id = Date.now().toString()+"_"+i; if (!n.tagKeys) n.tagKeys = ["richang"]; if (!n.tagNames) n.tagNames = ["日常"]
              if (!n.date) n.date = that.data.selected; if (!n.time) n.time = ""; if (!n.bold) n.bold = false; if (!n.textColor) n.textColor = "#e8e4dc"
              storage.save(n); count++
            }
            wx.showToast({title:"导入了 "+count+" 条",icon:"success"}); that.buildWeek()
          } catch(e) { wx.showToast({title:"剪贴板内容不是有效 JSON",icon:"none"}) }
        }})
      }
    }})
  },
  doExport: function() {
    let notes = this.data.notes; if (notes.length===0) { wx.showToast({title:"没有可导出的笔记",icon:"none"}); return }
    let out = { _format:"灵感笔记 v1", _exported: new Date().toISOString(), notes:[] }
    for (let i=0; i<notes.length; i++) out.notes.push({ date:notes[i].date, time:notes[i].time, tags:notes[i].tagNames, content:notes[i].content, image:notes[i].image||"" })
    let json = JSON.stringify(out,null,2)
    wx.showActionSheet({ itemList:["复制到剪贴板","保存为文件","查看格式说明"], success:function(r){
      if (r.tapIndex===0) { wx.setClipboardData({ data:json, success:function(){ wx.showToast({title:"已复制",icon:"success"}) }}) }
      else if (r.tapIndex===1) { let path = wx.env.USER_DATA_PATH+"/notes_"+Date.now()+".json"; wx.getFileSystemManager().writeFileSync(path,json,"utf8"); wx.shareFileMessage({ filePath:path, fileName:"灵感笔记_导出.json" }) }
      else { wx.showModal({ title:"导入导出格式", content:"导出格式为 JSON：\n{ _format, _exported, notes:[{date,time,tags:[],content,image}] }\n\n从其他笔记软件导入时，每条笔记需要包含 content(内容) 和 date(日期 YYYY-MM-DD)，其他字段可选。\n\n支持：文件导入(.json) 或 复制JSON到剪贴板后导入。", showCancel:false, confirmText:"知道了" }) }
    }})
  },
  /* 标签筛选 */
  openTagFilter: function() {
    let tags = storage.getTags(), all = storage.getAll(), list = []
    for (let i=0; i<tags.length; i++) {
      let count = 0
      for (let j=0; j<all.length; j++) {
        if (all[j].tagKeys && all[j].tagKeys.indexOf(tags[i].key)>=0) count++
      }
      list.push({ key:tags[i].key, name:tags[i].name, color:COL[i%COL.length], count:count })
    }
    this.setData({ showTagList:true, allTagList:list })
  },
  closeTagFilter: function() { this.setData({ showTagList:false }) },
  pickTagFilter: function(e) {
    let key = e.currentTarget.dataset.key, name = e.currentTarget.dataset.name
    this.setData({ filterTag:key, showTagList:false, searchQuery:"" })
    let all = storage.getAll(), notes = []
    for (let i=0; i<all.length; i++) {
      if (all[i].tagKeys && all[i].tagKeys.indexOf(key)>=0) notes.push(all[i])
    }
    notes.sort(function(a,b){ return a.date<b.date?1:a.date>b.date?-1:0 })
    for (let i=0; i<notes.length; i++) notes[i].tagColors = tagColors(notes[i].tagKeys||["richang"])
    this.setData({ notes:notes, selected:"标签: "+name })
    wx.setNavigationBarTitle({ title:"灵感笔记 · "+name })
  },
  clearTagFilter: function() {
    this.setData({ filterTag:"", showTagList:false })
    this.loadAllNotes(this.data.selected)
    wx.setNavigationBarTitle({ title:"灵感笔记" })
  },

  openMonth: function() { let ds = this.data.today || this.todayStr(); let d = new Date(ds); this.setData({ monthYear:d.getFullYear(), monthMonth:d.getMonth() }); this.buildMonth(); this.setData({ showMonth:true }) },
  closeMonth: function() { this.setData({ showMonth:false }) },
  prevMonth: function() { let m=this.data.monthMonth-1,y=this.data.monthYear; if(m<0){m=11;y--}; this.setData({ monthYear:y, monthMonth:m }); this.buildMonth() },
  nextMonth: function() { let m=this.data.monthMonth+1,y=this.data.monthYear; if(m>11){m=0;y++}; this.setData({ monthYear:y, monthMonth:m }); this.buildMonth() },
  buildMonth: function() {
    let y=this.data.monthYear, m=this.data.monthMonth, first=new Date(y,m,1), startDow=first.getDay(), daysInMonth=new Date(y,m+1,0).getDate(), today=this.fmt(new Date()), all=storage.getAll(), countMap={}
    for (let i=0; i<all.length; i++) countMap[all[i].date] = (countMap[all[i].date]||0)+1
    let days = []
    for (let i=0; i<startDow; i++) days.push({ day:"", date:"", outMonth:true, count:0, isToday:false })
    for (let d=1; d<=daysInMonth; d++) { let ds=y+"-"+("0"+(m+1)).slice(-2)+"-"+("0"+d).slice(-2); days.push({ day:d, date:ds, outMonth:false, count:countMap[ds]||0, isToday:ds===today }) }
    this.setData({ monthTitle:y+"年"+(m+1)+"月", monthDays:days })
  },
  pickMonthDay: function(e) { let date=e.currentTarget.dataset.date; if(!date)return; this.setData({ selected:date, showMonth:false, searchQuery:"" }); this.loadAllNotes(date) },
  fmt: function(d) { return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2) }
})