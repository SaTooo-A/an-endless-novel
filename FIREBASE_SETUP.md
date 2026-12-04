# Firestoreの設定と、講義のコードとの対応

このアプリはCloud Firestoreを使います。Realtime Databaseの作成や`databaseURL`の入力は不要です。

## Firebase Consoleで設定すること

1. [プロジェクトのFirestore画面](https://console.firebase.google.com/project/an-endless-novel/firestore/databases/-default-/data?hl=ja)を開きます。未作成ならCloud Firestoreのデフォルトデータベース`(default)`を作成します。エディションを聞かれたらStandard、セキュリティルールは本番環境モードを選びます。
2. Firestoreの「ルール」タブに、このフォルダの`firestore.rules`の内容をすべて貼り付け、「公開」します。このルールは、認証した利用者の閲覧・投稿と、本人の投稿の編集・削除を許可します。
3. 「Authentication」→「Sign-in method」で「匿名」を有効にします。名前やメールアドレスの登録なしで投稿者を見分けるために使います。
4. VS CodeのLive Serverなど、HTTPサーバー経由で`index.html`を開きます。Firebase SDKを読み込むため、インターネット接続が必要です。

`chat`コレクションは最初の投稿時に自動作成されます。初期データを手入力する必要はありません。画面に「リアルタイム共有中」と表示され、投稿できれば接続できています。

## 講義と同じ処理

| 講義で習ったもの | このアプリでの役割 |
| --- | --- |
| `getFirestore(app)` | Firestoreを使う準備 |
| `sendMessage()` | 入力欄の内容を送る |
| `addDoc(collection(db, "chat"), postData)` | 投稿を1件追加する |
| `serverTimestamp()` | 投稿日時をFirebase側で付ける |
| `query(collection(db, "chat"), orderBy("time", "desc"))` | 新しい投稿から取得する |
| `onSnapshot(q, ...)` | 投稿・編集・削除をリアルタイムに受け取る |
| `chatDocuments(querySnapshot.docs)` | Firestoreのデータを投稿の配列にする |
| `chatElements(messages)` | 配列から表示用の部品を作る |
| `formatTime(time)` | Firestoreの日時を読みやすくする |

取得順は講義と同じ新しい順です。選択中の物語の本文は、`parentId`をたどって始まりから順に表示します。分岐の選択肢には新しい続きから並びます。

Firestoreの受信処理では、接続状態の変化も受け取るために`includeMetadataChanges: true`を追加しています。サーバーからの読み込みが確認できるまで、投稿ボタンを無効にします。

## 画面のHTMLとの対応

| 講義のHTML | このアプリのHTML |
| --- | --- |
| `<form>` | `<form id="story-form">` |
| `#name` | `#author-name`（ペンネーム） |
| `#text` | `#story-text`（物語の本文） |
| `#send` | `#save-button`（続きをつむぐ） |
| `#output` | `#episode-list`（選んだ物語の表示先） |

フォーム、名前欄、本文欄、送信ボタン、表示先は、すでに`index.html`にあります。`fieldset`と`legend`は入力欄をまとめて見出しを付けるHTMLで、Firebaseへの接続に必須ではありません。

画面操作は、もともとの標準JavaScriptを使っています。講義の`$("#send").on("click", ...)`と同じ役割を、フォームの`addEventListener("submit", ...)`が担います。送信ボタンでもキー入力でも、同じ`sendMessage()`を呼びます。

本文には改行が必要なので、Enterだけなら改行、Ctrl＋Enter（Macでは⌘＋Enter）なら投稿にしています。日本語の変換確定では投稿しません。文章の表示には`textContent`を使い、入力されたHTMLをそのまま実行しないようにしています。

## 講義の投稿データに追加した項目

名前・本文・日時は、講義と同じ`name`・`text`・`time`です。物語の分岐と編集・削除のために、次の項目を追加しています。

| 項目 | 用途 |
| --- | --- |
| `uid` | 自分の投稿かどうか見分ける |
| `parentId` | どの一文の続きか記録する。始まりは`prologue` |
| `updatedAt` | 編集した日時を記録する |
| `hasChildren` | 続きを書く処理が始まった投稿を削除から守る |

続きを追加する前に、分岐元の`hasChildren`を`true`にします。Firestoreのルールでも、保護された分岐元にだけ続きを追加でき、保護済みの投稿は削除できないようにしています。同時に投稿と削除が行われても、途中の一文が失われることを防ぐためです。

**この印は一度付けたら戻しません。** 続きが削除された場合や、印を付けた後に続きの保存が失敗した場合も、分岐元は削除できません。本文の編集は引き続きできます。

匿名認証のため、別のブラウザ・端末やブラウザデータの消去後は、以前の投稿を編集・削除できない場合があります。以前のお試しモードの投稿は自動移行しません。

## 接続後の確認

1. アプリを2つの別のブラウザで開き、片方で投稿すると、もう片方にも続きの選択肢が表示されることを確認します。
2. 自分の投稿だけに編集・削除ボタンが表示されることを確認します。
3. 同じ一文から2つの続きを投稿し、それぞれを選んで読めることを確認します。
4. 続きのない自分の投稿を削除でき、続きが書かれた投稿は削除できないことを確認します。
5. Enterで改行でき、日本語の変換確定では送信されず、Ctrl／⌘＋Enterで投稿できることを確認します。

ローカルの検証と、実際のFirebaseプロジェクトへの接続確認は別です。上の設定を公開した後に、複数ブラウザで共有を確認してください。

参考：[データの追加](https://firebase.google.com/docs/firestore/manage-data/add-data?hl=ja)、[リアルタイム更新](https://firebase.google.com/docs/firestore/query-data/listen)、[セキュリティルール](https://firebase.google.com/docs/firestore/security/rules-conditions?hl=ja)、[匿名認証](https://firebase.google.com/docs/auth/web/anonymous-auth?hl=ja)

## 設定・接続の確認状況（2026年12月4日）

- 既存のデフォルトFirestoreデータベースを確認しました。場所は`asia-northeast1`（東京）です。
- このフォルダの`firestore.rules`をFirebase Consoleから公開しました。
- Authenticationを開始し、匿名ログインを有効にしました。
- ローカルHTTPサーバーでアプリを開き、匿名認証とFirestoreからの読み込みが成功し、「リアルタイム共有中」と表示されることを確認しました。
- 確認用の投稿は追加していません。実プロジェクトでの投稿・編集・削除と複数ブラウザ間の反映は未確認です。
