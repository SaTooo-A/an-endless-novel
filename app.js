// ==================================================
// 1. Firebaseの準備（講義と同じFirestoreのSDK）
// ==================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot,
  query,
  orderBy,
  doc,
  updateDoc,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAFb7tI57SG5nxi9-xJkIPEC2KrccQtIfo",
  authDomain: "an-endless-novel.firebaseapp.com",
  projectId: "an-endless-novel",
  storageBucket: "an-endless-novel.firebasestorage.app",
  messagingSenderId: "460470538175",
  appId: "1:460470538175:web:090d1b6d76f265b1bcdb0a"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// ==================================================
// 2. 入力欄と、今読んでいる物語
// ==================================================
const nameInput = document.querySelector("#author-name");
const textInput = document.querySelector("#story-text");
const form = document.querySelector("#story-form");
const saveButton = document.querySelector("#save-button");
const status = document.querySelector("#connection-status");
let messages = [];         // Firestoreから届いた投稿の配列
let currentId = "prologue"; // 今、どの一文の続きを読んでいるか
let editingId = null;
let deletingId = null;
let userId = "";
let saving = false;
let ready = false;

const prologue = {
  id: "prologue",
  name: "はじまりの一文",
  text: "その朝、私はいつもと違う道を歩くことにした。"
};

function findMessage(id) {
  return messages.find(message => message.id === id);
}

// ==================================================
// 3. Firestoreのデータを、投稿の配列にする（講義のchatDocuments）
// ==================================================
function chatDocuments(docs) {
  const messages = [];
  for (let i = 0; i < docs.length; i++) {
    // 保存中の日時も、端末の時刻で仮表示します。
    const data = docs[i].data({ serverTimestamps: "estimate" });
    messages.push({
      id: docs[i].id,
      name: data.name,
      text: data.text,
      time: data.time,
      uid: data.uid,
      parentId: data.parentId,
      updatedAt: data.updatedAt,
      hasChildren: data.hasChildren
    });
  }
  return messages;
}

function formatTime(time) {
  if (!time) return "保存中…";
  return time.toDate().toLocaleString("ja-JP", {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
  });
}

// ==================================================
// 4. 投稿の配列を、画面の部品にする（講義のchatElements）
// ==================================================
function chatElements(messages) {
  const elements = [];
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    const article = document.querySelector("#episode-template").content.cloneNode(true);
    const own = message.uid === userId;
    article.querySelector(".episode").dataset.id = message.id;
    article.querySelector(".author").textContent = message.name;
    // 入力した文章をHTMLとして実行しないよう、textContentで表示します。
    article.querySelector(".text").textContent = message.text;
    article.querySelector(".own-label").hidden = !own;

    const date = article.querySelector(".date");
    date.textContent = message.id === "prologue" ? "PROLOGUE" : formatTime(message.time);
    if (message.time && message.updatedAt && message.updatedAt.toMillis() > message.time.toMillis()) {
      date.textContent += " · 編集済み";
    }

    const branchButton = article.querySelector(".branch-button");
    branchButton.disabled = saving;
    branchButton.textContent = message.id === currentId ? "この一文の続きを書く" : "ここから分岐";
    branchButton.onclick = () => selectPage(message.id);

    const editButton = article.querySelector(".edit-button");
    editButton.hidden = !own;
    editButton.disabled = saving;
    editButton.onclick = () => {
      editingId = message.id;
      textInput.value = message.text;
      render();
      textInput.focus();
    };

    const deleteButton = article.querySelector(".delete-button");
    deleteButton.hidden = !own;
    deleteButton.disabled = saving || message.hasChildren;
    if (message.hasChildren) deleteButton.title = "続きが書かれた一文は削除できません";
    deleteButton.onclick = () => {
      deletingId = message.id;
      document.querySelector("#delete-dialog").showModal();
    };
    elements.push(article);
  }
  return elements;
}

function render() {
  if (currentId !== "prologue" && !findMessage(currentId)) currentId = "prologue";
  if (editingId && !findMessage(editingId)) editingId = null;

  // 今読んでいる投稿からparentIdをたどり、物語の順番に並べます。
  const path = [];
  const visited = new Set();
  let message = findMessage(currentId);
  while (message && !visited.has(message.id)) {
    visited.add(message.id);
    path.unshift(message);
    message = findMessage(message.parentId);
  }
  path.unshift(prologue);

  const list = document.querySelector("#episode-list");
  const elements = chatElements(path);
  list.replaceChildren();
  list.append(...elements);

  // 取得順は新しい順。同じparentIdを持つ投稿が、別の続きの選択肢です。
  const choices = document.querySelector("#choice-list");
  choices.replaceChildren();
  const children = messages.filter(message => message.parentId === currentId);
  for (const child of children) {
    const button = document.createElement("button");
    button.className = "choice";
    button.disabled = saving;
    const text = document.createElement("span");
    text.className = "choice-text";
    text.textContent = child.text.replaceAll("\n", " ");
    const author = document.createElement("span");
    author.className = "choice-author";
    author.textContent = `${child.name} の続きをひらく`;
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

  document.querySelector("#episode-count").textContent = messages.length;
  document.querySelector("#branch-count").textContent = Math.max(1, messages.filter(message => !messages.some(child => child.parentId === message.id)).length);
  document.querySelector("#author-count").textContent = new Set(messages.map(message => message.uid)).size;
  document.querySelector("#reading-position").textContent = path.length === 1 ? "はじまりのページ" : `${path.length - 1}つの一文を読んでいます`;
  document.querySelector("#writing-target").textContent = editingId ? "あなたの一文を編集しています" : `${path.at(-1).name}の続き`;
  document.querySelector("#cancel-edit").hidden = !editingId;
  document.querySelector("#cancel-edit").disabled = saving;
  document.querySelector("#back-button").disabled = saving || currentId === "prologue";
  document.querySelector("#first-button").disabled = saving;
  document.querySelector("#character-count").textContent = textInput.value.length;
  saveButton.textContent = saving ? "保存しています…" : editingId ? "書き直しを保存" : "続きをつむぐ";
  saveButton.disabled = saving || !ready || !navigator.onLine || !textInput.value.trim();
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
// 5. 入力されたnameとtextをFirestoreに送る（講義のsendMessage）
// ==================================================
async function sendMessage() {
  if (saving || !ready || !navigator.onLine) return;
  const name = nameInput.value.trim();
  const text = textInput.value.trim();
  if (!name || name.length > 20 || !text || text.length > 300) {
    showNotice("名前は20文字以内、本文は300文字以内で入力してください。", true);
    return;
  }
  const parentId = currentId;
  const editId = editingId;
  saving = true;
  render();
  try {
    if (editId) {
      if (findMessage(editId)?.uid !== userId) throw new Error("自分の投稿だけ編集できます。");
      await updateDoc(doc(db, "chat", editId), {
        text: text,
        updatedAt: serverTimestamp()
      });
    } else {
      // 続きを保存する前に、分岐元を削除できないようにします。
      // 保存に失敗した場合も、この印は残して物語のつながりを守ります。
      if (parentId !== "prologue") {
        await updateDoc(doc(db, "chat", parentId), { hasChildren: true });
      }
      const postData = {
        name: name,
        text: text,
        time: serverTimestamp(),
        uid: userId,
        parentId: parentId,
        updatedAt: serverTimestamp(),
        hasChildren: false
      };
      const docRef = await addDoc(collection(db, "chat"), postData);
      currentId = docRef.id;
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
}

// 自分の投稿で、まだ続きが書かれていないものだけ削除します。
async function deleteEpisode(id) {
  const message = findMessage(id);
  if (!message || message.uid !== userId || message.hasChildren || saving || !ready || !navigator.onLine) return;
  const wasCurrent = currentId === id;
  const wasEditing = editingId === id;
  saving = true;
  document.querySelector("#delete-dialog").close();
  render();
  try {
    await deleteDoc(doc(db, "chat", id));
    if (wasCurrent) currentId = message.parentId;
    if (wasEditing) { editingId = null; textInput.value = ""; }
    showNotice("一文を削除しました。");
  } catch (error) {
    console.error(error);
    showNotice("削除できませんでした。続きが追加されていないか、接続が切れていないか確認してください。", true);
  }
  saving = false;
  render();
}

// ==================================================
// 6. 送信ボタンとキー入力（どちらもsendMessageを呼びます）
// ==================================================
form.addEventListener("submit", event => {
  event.preventDefault();
  sendMessage();
});
textInput.addEventListener("keydown", event => {
  // 日本語の変換確定では投稿しません。Enterだけなら本文の改行です。
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    form.requestSubmit();
  }
});
textInput.addEventListener("input", render);
window.addEventListener("online", render);
window.addEventListener("offline", render);
document.querySelector("#first-button").onclick = () => selectPage("prologue");
document.querySelector("#back-button").onclick = () => selectPage(findMessage(currentId)?.parentId || "prologue");
document.querySelector("#cancel-edit").onclick = () => { editingId = null; textInput.value = ""; render(); };
document.querySelector("#cancel-delete").onclick = () => document.querySelector("#delete-dialog").close();
document.querySelector("#confirm-delete").onclick = () => deleteEpisode(deletingId);

// ==================================================
// 7. データが変わるたびに受け取り、画面を更新する（講義のonSnapshot）
// ==================================================
render();
try {
  // 入力なしの匿名認証で、自分の投稿だけを編集・削除できるようにします。
  const auth = getAuth(app);
  const result = await signInAnonymously(auth);
  userId = result.user.uid;
  nameInput.value = "名もなき作家";
  document.querySelector("#storage-note").textContent = "次の誰かに、あなたの一文を。投稿はCtrl／⌘＋Enterでもできます。";

  const q = query(collection(db, "chat"), orderBy("time", "desc"));
  onSnapshot(q, { includeMetadataChanges: true }, function (querySnapshot) {
    // ① Firestoreのデータを「配列の中にオブジェクト」の形にする。
    messages = chatDocuments(querySnapshot.docs);
    ready = !querySnapshot.metadata.fromCache;
    status.textContent = ready ? "リアルタイム共有中" : "再接続を待っています";
    // ② chatElementsで画面の部品を作り、③ appendで表示する。
    render();
  }, function (error) {
    ready = false;
    status.textContent = "データを読み込めません";
    status.classList.add("error");
    showNotice("Firestoreの作成とルールの設定を確認してください。", true);
    console.error(error);
    render();
  });
} catch (error) {
  ready = false;
  status.textContent = "設定を確認してください";
  status.classList.add("error");
  showNotice("Firebaseに接続できません。プロジェクト設定と匿名認証を確認してください。", true);
  console.error(error);
  render();
}
