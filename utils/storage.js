let DEFAULT_TAGS = [
  { key:"linggan", name:"灵感" }, { key:"mengjing", name:"梦境" },
  { key:"chihe", name:"吃喝" }, { key:"xuexi", name:"学习" },
  { key:"richang", name:"日常" }, { key:"jizhang", name:"记账" }
]

/* === 本地读写 === */
function localGet(key) { return wx.getStorageSync(key) || null }
function localSet(key, data) { wx.setStorageSync(key, data) }

/* === 云端读写 === */
function db() { return wx.cloud.database() }

async function cloudGet(collection) {
  try {
    // 权限"仅创建者可读写"自动过滤，不需要 _openid
    let res = await db().collection(collection).get()
    return res.data
  } catch(e) { return null }
}

async function cloudUpdate(collection, id, data) {
  try {
    await db().collection(collection).doc(id).set({ data: data })
  } catch(e) {
    console.log("cloud set failed:", e.message)
  }
}

async function cloudRemove(collection, id) {
  try { await db().collection(collection).doc(id).remove() } catch(e) {}
}

/* === 笔记 === */
let NOTES_KEY = "inspire_notes"

function myUserId() {
  let p = wx.getStorageSync("inspire_profile") || {}
  return p.userId || "unknown"
}

function norm(note) {
  if (!note.tagKeys) note.tagKeys = note.tagKey ? [note.tagKey] : ["richang"]
  if (!note.tagNames) note.tagNames = note.tagName ? [note.tagName] : ["日常"]
  if (!note.visibility) note.visibility = "public"
  if (!note.userId) note.userId = myUserId()
  return note
}

function getAll() {
  let notes = localGet(NOTES_KEY) || []
  for (let i=0; i<notes.length; i++) norm(notes[i])
  return notes
}

function getByDate(date) { return getAll().filter(function(n){ return n.date===date }) }
function getById(id) { return getAll().find(function(n){ return n.id===id }) }

function save(note) {
  norm(note)
  let notes = getAll(), idx=-1
  for (let i=0; i<notes.length; i++) { if (notes[i].id===note.id) { idx=i; break } }
  if (idx>=0) notes[idx]=note; else notes.unshift(note)
  localSet(NOTES_KEY, notes)

  // 上传图片到云存储（本地临时路径→ cloud:// fileID）
  let doSync = function(imgPath) {
    if (imgPath) { note.image = imgPath }
    cloudUpdate("notes", note.id, note)
    if (note.visibility === "public") {
      cloudUpdate("public_feed", note.id, {
        noteId: note.id,
        userId: note.userId, date: note.date, time: note.time,
        content: note.content, image: note.image || "",
        tagNames: note.tagNames || []
      })
    } else {
      cloudRemove("public_feed", note.id)
    }
  }

  if (note.image && note.image.indexOf("cloud://") !== 0 && note.image.indexOf("http") !== 0) {
    wx.cloud.uploadFile({
      cloudPath: "notes/images/" + note.id + ".jpg",
      filePath: note.image,
      success: function(res) {
        // 更新本地存储的图片路径为 cloud://
        let all = getAll()
        for (let i=0; i<all.length; i++) {
          if (all[i].id === note.id) { all[i].image = res.fileID; break }
        }
        localSet(NOTES_KEY, all)
        doSync(res.fileID)
      },
      fail: function() { doSync("") }
    })
  } else {
    doSync()
  }
}

function remove(id) {
  let notes = getAll().filter(function(n){ return n.id!==id })
  localSet(NOTES_KEY, notes)
  cloudRemove("notes", id)
}

function getDates() {
  let all=getAll(), dates=[]
  for (let i=0; i<all.length; i++) { if (dates.indexOf(all[i].date)<0) dates.push(all[i].date) }
  return dates
}

/* 云端→本地同步 */
async function syncFromCloud() {
  let cloudNotes = await cloudGet("notes")
  if (cloudNotes && cloudNotes.length > 0) {
    for (let i=0; i<cloudNotes.length; i++) norm(cloudNotes[i])
    let local = localGet(NOTES_KEY) || []
    // 合并云端 + 本地（以云端为准，本地独有追加）
    let localIds = {}
    for (let i=0; i<local.length; i++) localIds[local[i].id] = true
    for (let i=0; i<cloudNotes.length; i++) {
      if (!localIds[cloudNotes[i].id]) local.push(cloudNotes[i])
    }
    // 云端覆盖本地（按日期+时间倒序）
    cloudNotes.sort(function(a,b){
      return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.time||"") < (b.time||"") ? 1 : (a.time||"") > (b.time||"") ? -1 : 0
    })
    localSet(NOTES_KEY, cloudNotes)
    return true
  }
  return false
}

/* === 标签 === */
let TAGS_KEY = "inspire_tags"
function getTags() { return localGet(TAGS_KEY) || DEFAULT_TAGS.slice() }
function saveTags(tags) {
  localSet(TAGS_KEY, tags)
  // 同步到云端 profile
  try {
    wx.cloud.database().collection("profiles").where({}).get().then(function(res){
      if (res.data.length > 0) {
        wx.cloud.database().collection("profiles").doc(res.data[0]._id).update({ data: { tags: tags } })
      }
    })
  } catch(e) {}
}
function addTag(name, key) { let tags=getTags(); tags.push({key:key,name:name}); saveTags(tags); return tags }
function deleteTag(key) { let tags=getTags().filter(function(t){ return t.key!==key }); saveTags(tags); return tags }

/* === 同步 === */
async function initSync() {
  let local = localGet(NOTES_KEY)
  if (!local || local.length===0) {
    // 本地无数据，从云端拉
    let ok = await syncFromCloud()
    if (ok) return true
  }
  return false
}

module.exports = {
  getAll:getAll, getByDate:getByDate, getById:getById,
  save:save, remove:remove, getDates:getDates,
  getTags:getTags, saveTags:saveTags, addTag:addTag, deleteTag:deleteTag,
  initSync:initSync, syncFromCloud:syncFromCloud
}
