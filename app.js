// ==================================================
// 1. Firebaseの準備（授業で使うSDK）
// ==================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getDatabase, ref, push, onValue, update, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAFb7tI57SG5nxi9-xJkIPEC2KrccQtIfo",
  authDomain: "an-endless-novel.firebaseapp.com",
  databaseURL: "", // Realtime Database画面に表示されるURLを貼ります。
  projectId: "an-endless-novel",
  storageBucket: "an-endless-novel.firebasestorage.app",
  messagingSenderId: "460470538175",
  appId: "1:460470538175:web:090d1b6d76f265b1bcdb0a"
};

// databaseURLが空の間は、ブラウザ内に保存するお試しモードです。
const demoMode = firebaseConfig.databaseURL === "";
let database = null;
const databasePath = "stories/main";
const storageKey = "an-endless-novel:episodes:v2";

// ==================================================
// 2. 画面で使う変数と、物語のはじまり
// ==================================================
const nameInput = document.querySelector("#author-name");
const textInput = document.querySelector("#story-text");
const saveButton = document.querySelector("#save-button");
const status = document.querySelector("#connection-status");
let episodes = {};       // Firebaseから届いた、すべての投稿
let currentId = "prologue"; // 今、どの一文の続きを見ているか
let editingId = null;     // 編集中の投稿。通常はnull
let deletingId = null;    // 削除を確認している投稿
let userId = "";          // 自分の投稿を見分けるためのID
let saving = false;
let ready = demoMode;
let online = demoMode;

const prologue = {
  id: "prologue",
  authorName: "はじまりの一文",
  body: "その朝、私はいつもと違う道を歩くことにした。"
};

// ==================================================
// 3. 投稿を表示する
// ==================================================
function render() {
  const all = Object.entries(episodes).map(([id, episode]) => ({ id, ...episode }));
  if (currentId !== "prologue" && !episodes[currentId]) currentId = "prologue";
  if (editingId && !episodes[editingId]) editingId = null;

  // 選んだ投稿からparentIdをたどり、読む順番に並べ直します。
  const path = [];
  const visited = new Set();
  let id = currentId;
  while (episodes[id] && !visited.has(id)) {
    visited.add(id);
    path.unshift({ id, ...episodes[id] });
    id = episodes[id].parentId;
  }
  path.unshift(prologue);

  const list = document.querySelector("#episode-list");
  list.replaceChildren();
  for (const episode of path) {
    const article = document.querySelector("#episode-template").content.cloneNode(true);
    const own = episode.uid === userId;
    article.querySelector(".episode").dataset.id = episode.id;
    article.querySelector(".author").textContent = episode.authorName;
    article.querySelector(".text").textContent = episode.body;
    article.querySelector(".own-label").hidden = !own;

    const date = article.querySelector(".date");
    if (episode.id === "prologue") date.textContent = "PROLOGUE";
    else {
      date.textContent = new Date(episode.createdAt).toLocaleString("ja-JP", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
      if (episode.updatedAt > episode.createdAt) date.textContent += " · 編集済み";
    }

    const branchButton = article.querySelector(".branch-button");
    branchButton.disabled = saving;
    branchButton.textContent = episode.id === currentId ? "この一文の続きを書く" : "ここから分岐";
    branchButton.onclick = () => selectPage(episode.id);

    const editButton = article.querySelector(".edit-button");
    editButton.hidden = !own;
    editButton.disabled = saving;
    editButton.onclick = () => {
      editingId = episode.id;
      textInput.value = episode.body;
      render();
      textInput.focus();
    };

    const deleteButton = article.querySelector(".delete-button");
    const hasChildren = all.some(child => child.parentId === episode.id);
    deleteButton.hidden = !own;
    deleteButton.disabled = saving || hasChildren;
    if (hasChildren) deleteButton.title = "続きがある一文は削除できません";
    deleteButton.onclick = () => {
      deletingId = episode.id;
      document.querySelector("#delete-dialog").showModal();
    };
    list.append(article); // 授業で学んだappend()で、投稿を追加します。
  }

  // 同じparentIdを持つ投稿が、別の「続き」の選択肢になります。
  const choices = document.querySelector("#choice-list");
  choices.replaceChildren();
  const children = all.filter(episode => episode.parentId === currentId);
  for (const child of children) {
    const button = document.createElement("button");
    button.className = "choice";
    button.disabled = saving;
    const text = document.createElement("span");
    text.className = "choice-text";
    text.textContent = child.body.replaceAll("\n", " ");
    const author = document.createElement("span");
    author.className = "choice-author";
    author.textContent = `${child.authorName} の続きをひらく`;
    button.append(text, author);
    button.onclick = () => selectPage(child.id);
    choices.append(button);
  }
  if (children.length === 0) {
    const blank = document.createElement("p");
    blank.className = "empty-page";
    blank.textContent = "この先は、まだ白紙。次の一文を、あなたから。";
    choices.append(blank);
  }

  // 集計と、入力欄の状態も更新します。
  document.querySelector("#episode-count").textContent = all.length;
  document.querySelector("#branch-count").textContent = Math.max(1, all.filter(episode => !all.some(child => child.parentId === episode.id)).length);
  document.querySelector("#author-count").textContent = new Set(all.map(episode => episode.uid)).size;
  document.querySelector("#reading-position").textContent = path.length === 1 ? "はじまりのページ" : `${path.length - 1}つの一文を読んでいます`;
  document.querySelector("#writing-target").textContent = editingId ? "あなたの一文を編集しています" : `${path.at(-1).authorName}の続き`;
  document.querySelector("#cancel-edit").hidden = !editingId;
  document.querySelector("#cancel-edit").disabled = saving;
  document.querySelector("#back-button").disabled = saving || currentId === "prologue";
  document.querySelector("#first-button").disabled = saving;
  document.querySelector("#character-count").textContent = textInput.value.length;
  saveButton.textContent = saving ? "保存しています…" : editingId ? "書き直しを保存" : "続きをつむぐ";
  saveButton.disabled = saving || !ready || !online || !textInput.value.trim();
  textInput.disabled = saving;
  nameInput.disabled = saving;
}

function selectPage(id) {
  currentId = id;
  if (editingId) textInput.value = "";
  editingId = null;
  showNotice("");
  render();
}

function showNotice(message, isError = false) {
  const notice = document.querySelector("#notice");
  notice.textContent = message;
  notice.classList.toggle("error", isError);
}

// ==================================================
// 4. 投稿する・編集する（Firebaseのpushとupdate）
// ==================================================
document.querySelector("#story-form").onsubmit = async event => {
  event.preventDefault();
  if (saving || !ready || !online) return;
  const authorName = nameInput.value.trim();
  const body = textInput.value.trim();
  if (!authorName || authorName.length > 20 || !body || body.length > 300) {
    showNotice("名前は20文字以内、本文は300文字以内で入力してください。", true);
    return;
  }
  saving = true;
  render();
  try {
    if (editingId) {
      // 本文だけを変更。親IDや投稿者IDは変えません。
      if (episodes[editingId].uid !== userId) throw new Error("自分の投稿だけ編集できます。");
      if (demoMode) {
        saveDemo({ ...episodes, [editingId]: { ...episodes[editingId], body, updatedAt: Date.now() } });
      } else {
        await update(ref(database, `${databasePath}/episodes/${editingId}`), { body, updatedAt: serverTimestamp() });
      }
    } else {
      // Firebaseのpush()で、他の人と重ならない投稿IDを作ります。
      const id = demoMode ? crypto.randomUUID() : push(ref(database, `${databasePath}/episodes`)).key;
      const time = demoMode ? Date.now() : serverTimestamp();
      const episode = { parentId: currentId, uid: userId, authorName, body, createdAt: time, updatedAt: time };
      if (demoMode) saveDemo({ ...episodes, [id]: episode });
      else {
        // 本文と親子関係の索引を、まとめて保存します。
        await update(ref(database, databasePath), {
          [`episodes/${id}`]: episode,
          [`children/${currentId}/${id}`]: true
        });
      }
      currentId = id;
    }
    editingId = null;
    textInput.value = "";
    showNotice("あなたの一文を、次の誰かに手渡しました。");
  } catch (error) {
    console.error(error);
    showNotice("保存できませんでした。接続、投稿者の権限、分岐元の存在を確認してください。入力内容は残っています。", true);
  }
  saving = false;
  render();
};

// ==================================================
// 5. 自分の投稿を削除する（updateにnullを渡す）
// ==================================================
async function deleteEpisode(id) {
  const episode = episodes[id];
  if (!episode || episode.uid !== userId || saving) return;
  if (Object.values(episodes).some(child => child.parentId === id)) return;
  const wasCurrent = currentId === id;
  saving = true;
  document.querySelector("#delete-dialog").close();
  render();
  try {
    if (demoMode) {
      const next = { ...episodes };
      delete next[id];
      saveDemo(next);
    } else {
      // nullを保存すると、その場所のデータが削除されます。
      await update(ref(database, databasePath), {
        [`episodes/${id}`]: null,
        [`children/${episode.parentId}/${id}`]: null
      });
    }
    if (wasCurrent) currentId = episode.parentId;
    if (editingId === id) { editingId = null; textInput.value = ""; }
    showNotice("一文を削除しました。");
  } catch (error) {
    console.error(error);
    showNotice("削除できませんでした。続きが追加されていないか、接続が切れていないか確認してください。", true);
  }
  saving = false;
  render();
}

// ==================================================
// 6. ボタンと、文字数の更新
// ==================================================
textInput.oninput = () => {
  document.querySelector("#character-count").textContent = textInput.value.length;
  saveButton.disabled = saving || !ready || !online || !textInput.value.trim();
};
document.querySelector("#first-button").onclick = () => selectPage("prologue");
document.querySelector("#back-button").onclick = () => selectPage(episodes[currentId]?.parentId || "prologue");
document.querySelector("#cancel-edit").onclick = () => { editingId = null; textInput.value = ""; render(); };
document.querySelector("#cancel-delete").onclick = () => document.querySelector("#delete-dialog").close();
document.querySelector("#confirm-delete").onclick = () => deleteEpisode(deletingId);

// ==================================================
// 7. データを読み込む（FirebaseのonValue）
// ==================================================
render();
try {
  if (demoMode) {
    userId = localStorage.getItem("an-endless-novel:demo-uid:v1") || crypto.randomUUID();
    localStorage.setItem("an-endless-novel:demo-uid:v1", userId);
    const saved = localStorage.getItem(storageKey);
    episodes = saved ? JSON.parse(saved) : {
      "sample-1": { parentId: "prologue", uid: "sample-shiori", authorName: "栞", body: "角を曲がったところで、紙袋を抱えた人とぶつかった。\n転がったりんごを拾いながら、その人は「ちょうど、誰かに手伝ってほしかったんです」と笑った。", createdAt: 1796304600000, updatedAt: 1796304600000 },
      "sample-2": { parentId: "sample-1", uid: "sample-saku", authorName: "朔", body: "手伝うだけのつもりだったのに、気づけば私は、小さな喫茶店のカウンターに立っていた。\n「今日だけ、店主になってもらえませんか」\n差し出された鍵は、まだ少し温かかった。", createdAt: 1796305200000, updatedAt: 1796305200000 },
      "sample-3": { parentId: "sample-1", uid: "sample-nagi", authorName: "凪", body: "「すみません、急いでいるので」\nそう言って立ち去ったはずなのに、ポケットには、拾った覚えのない手紙が一通入っていた。", createdAt: 1796305800000, updatedAt: 1796305800000 }
    };
    currentId = episodes["sample-1"] ? "sample-1" : "prologue";
    nameInput.value = "名もなき作家";
    status.textContent = "お試しモード";
    render();
  } else {
    const app = initializeApp(firebaseConfig);
    database = getDatabase(app);
    const auth = getAuth(app);
    const result = await signInAnonymously(auth);
    userId = result.user.uid;
    nameInput.value = "名もなき作家";
    document.querySelector("#storage-note").textContent = "みんなで書いている一冊です。あなたの続きが、いま誰かのページに届きます。";
    onValue(ref(database, ".info/connected"), snapshot => {
      online = snapshot.val() === true;
      status.textContent = online ? "リアルタイム共有中" : "再接続を待っています";
      render();
    });
    onValue(ref(database, `${databasePath}/episodes`), snapshot => {
      episodes = snapshot.val() || {};
      ready = true;
      render(); // 追加・編集・削除があるたびに、画面を更新します。
    }, error => {
      ready = false;
      status.textContent = "データを読み込めません";
      showNotice("Realtime DatabaseのURLとルールを確認してください。", true);
      console.error(error);
      render();
    });
  }
} catch (error) {
  ready = false;
  status.textContent = "設定を確認してください";
  status.classList.add("error");
  showNotice(demoMode ? "ブラウザの保存機能を使用できません。保存設定を確認してください。" : "Firebaseに接続できません。URL・匿名認証・ルールの設定を確認してください。", true);
  console.error(error);
  render();
}

// お試しモードだけで使用。Firebaseの学習時は、上のonValue・push・updateを読みます。
function saveDemo(next) {
  localStorage.setItem(storageKey, JSON.stringify(next));
  episodes = next;
}
