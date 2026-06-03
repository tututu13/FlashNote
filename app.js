App({
  globalData: { theme: "" },
  onLaunch: function() {
    let that = this
    wx.getSystemInfo({
      success: function(info) { that.updateTheme(info.theme) }
    })
    wx.onThemeChange(function(res) { that.updateTheme(res.theme) })

    wx.cloud.init({
      env: "cloud1-d0ge9kmzza9da7e38",
      traceUser: true
    })

  },
  updateTheme: function(theme) {
    let isDark = theme === "dark"
    this.globalData.theme = theme
    wx.setNavigationBarColor({
      frontColor: isDark ? "#ffffff" : "#000000",
      backgroundColor: isDark ? "#0d0d12" : "#f0ede8"
    })
    wx.setBackgroundColor({
      backgroundColor: isDark ? "#0d0d12" : "#f0ede8",
      backgroundColorTop: isDark ? "#0d0d12" : "#f0ede8",
      backgroundColorBottom: isDark ? "#0d0d12" : "#f0ede8"
    })
  }
})