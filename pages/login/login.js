let PROFILE_KEY = "inspire_profile"

function profilePath() { return wx.env.USER_DATA_PATH + "/profile.json" }
let fs = null
function rf() { return JSON.parse((fs||wx.getFileSystemManager()).readFileSync(profilePath(),"utf8")) }
function wf(d) { (fs||wx.getFileSystemManager()).writeFileSync(profilePath(), JSON.stringify(d), "utf8") }
function rp() { try { fs=wx.getFileSystemManager(); return rf() } catch(e) { return wx.getStorageSync(PROFILE_KEY) || {} } }

Page({
  data: { avatarUrl:"", nickname:"", noteCount:0 },
  onShow: function() {
    let app = getApp()
    if (app && app.updateTheme) app.updateTheme(app.globalData.theme)
    let profile = rp()
    let notes = wx.getStorageSync("inspire_notes") || []
    try { notes=JSON.parse(wx.getFileSystemManager().readFileSync(wx.env.USER_DATA_PATH+"/notes.json","utf8")) } catch(e){}
    this.setData({ avatarUrl:profile.avatarUrl||"", nickname:profile.nickname||"", noteCount:notes.length })
  },
  onChooseAvatar: function(e) { this.setData({ avatarUrl:e.detail.avatarUrl }); this.saveLocal() },
  onNickInput: function(e) { this.setData({ nickname:e.detail.value }); this.saveLocal() },
  ensureUserId: function() {
    let p = wx.getStorageSync(PROFILE_KEY) || {}
    if (!p.userId) { p.userId = "u"+Date.now().toString(36)+Math.random().toString(36).substring(2,5) }
    return p
  },
  saveLocal: function() {
    let p = this.ensureUserId()
    p.avatarUrl = this.data.avatarUrl
    p.nickname = this.data.nickname
    try { wf(p) } catch(e){}
    wx.setStorageSync(PROFILE_KEY, p)
    // 标签也存进云端 profile（去掉 _openid/_id 防止报错）
    p.tags = wx.getStorageSync("inspire_tags") || null
    let cp = { userId:p.userId, avatarUrl:p.avatarUrl, nickname:p.nickname, tags:p.tags }
    try {
      wx.cloud.database().collection("profiles").where({}).get().then(function(res){
        if (res.data.length > 0) {
          wx.cloud.database().collection("profiles").doc(res.data[0]._id).set({ data: cp })
        } else {
          wx.cloud.database().collection("profiles").add({ data: cp })
        }
      })
    } catch(e) {}
  },
  saveProfile: function() {
    this.saveLocal()
    wx.showToast({ title:"已保存", icon:"success" })
    setTimeout(function(){ wx.navigateBack() }, 600)
  }
})