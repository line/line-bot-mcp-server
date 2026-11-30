# LINE Bot MCP Server

[![npmjs](https://badge.fury.io/js/%40line%2Fline-bot-mcp-server.svg)](https://www.npmjs.com/package/@line/line-bot-mcp-server)

LINE公式アカウントとAI Agentを接続するために、LINE Messaging APIを統合する[Model Context Protocol (MCP)](https://github.com/modelcontextprotocol) Server

![](/assets/demo.ja.png)

> [!NOTE]
> このリポジトリはプレビュー版として提供されています。実験的な目的で提供されており、完全な機能や包括的なサポートが含まれていないことにご注意ください。

## Tools

1. **push_text_message**
   - LINEでユーザーにシンプルなテキストメッセージを送信する。
   - **入力:**
     - `userId` (string?): メッセージ受信者のユーザーID。デフォルトはDESTINATION_USER_ID。`userId`または`DESTINATION_USER_ID`のどちらか一方は必ず設定する必要があります。
     - `message.text` (string): ユーザーに送信するテキスト。
2. **push_flex_message**
   - LINEでユーザーに高度にカスタマイズ可能なフレックスメッセージを送信する。
   - **入力:**
     - `userId` (string?): メッセージ受信者のユーザーID。デフォルトはDESTINATION_USER_ID。`userId`または`DESTINATION_USER_ID`のどちらか一方は必ず設定する必要があります。
     - `message.altText` (string): フレックスメッセージが表示できない場合に表示される代替テキスト。
     - `message.contents` (any): フレックスメッセージの内容。メッセージのレイアウトとコンポーネントを定義するJSONオブジェクト。
     - `message.contents.type` (enum): コンテナのタイプ。'bubble'は単一コンテナ、'carousel'は複数のスワイプ可能なバブルを示す。
3. **broadcast_text_message**
   - LINE公式アカウントと友だちになっているすべてのユーザーに、LINEでシンプルなテキストメッセージを送信する。
   - **入力:**
     - `message.text` (string): ユーザーに送信するテキスト。
4. **broadcast_flex_message**
   - LINE公式アカウントと友だちになっているすべてのユーザーに、LINEで高度にカスタマイズ可能なフレックスメッセージを送信する。
   - **入力:**
     - `message.altText` (string): フレックスメッセージが表示できない場合に表示される代替テキスト。
     - `message.contents` (any): フレックスメッセージの内容。メッセージのレイアウトとコンポーネントを定義するJSONオブジェクト。
     - `message.contents.type` (enum): コンテナのタイプ。'bubble'は単一コンテナ、'carousel'は複数のスワイプ可能なバブルを示す。
5. **get_profile**
   - LINEユーザーの詳細なプロフィール情報を取得する。表示名、プロフィール画像URL、ステータスメッセージ、言語を取得できる。
   - **入力:**
      - `userId` (string?): プロフィールを取得したいユーザーのユーザーID。デフォルトはDESTINATION_USER_ID。`userId`または`DESTINATION_USER_ID`のどちらか一方は必ず設定する必要があります。
6. **get_message_quota**
   - LINE公式アカウントのメッセージ容量と消費量を取得します。月間メッセージ制限と現在の使用量が表示されます。
   - **入力:**
     - なし
7. **get_rich_menu_list**
   - LINE公式アカウントに登録されているリッチメニューの一覧を取得する。
   - **入力:**
     - なし
8. **delete_rich_menu**
   - LINE公式アカウントからリッチメニューを削除する。
   - **入力:**
     - `richMenuId` (string): 削除するリッチメニューのID。
9. **set_rich_menu_default**
    - リッチメニューをデフォルトとして設定する。
    - **入力:**
      - `richMenuId` (string): デフォルトとして設定するリッチメニューのID。
10. **cancel_rich_menu_default**
    - デフォルトのリッチメニューを解除する。
    - **入力:**
      - なし
11. **create_rich_menu**
    - 指定されたアクションに基づいてリッチメニューを作成。画像を生成してアップロード。デフォルトとして設定する。
    - **入力:**
      - `chatBarText` (string): チャットバー表示、リッチメニュー名にされるテキスト。
      - `actions` (array): リッチメニューのアクション。最小1つから最大6つのアクションを指定できる。各アクションは以下のいずれかのタイプを指定できる：
        - `postback`: ポストバックアクションを送信する
        - `message`: テキストメッセージを送信する
        - `uri`: URLを開く
        - `datetimepicker`: 日付/時間選択ツールを開く
        - `camera`: カメラを開く
        - `cameraRoll`: カメラロールを開く
        - `location`: 現在位置を送信する
        - `richmenuswitch`: 別のリッチメニューに切り替える
        - `clipboard`: テキストをクリップボードにコピーする

12. **create_rich_menu_from_image**
    - 用意した画像とタップ領域からリッチメニューを作成する。作成のみを行い、デフォルトには設定しない。ユーザーに表示するには `set_rich_menu_default` を使う。
    - LINEに送信する前に画像を検証する: PNGまたはJPEG、`size` と同じピクセルサイズ、幅800〜2500px、高さ250px以上、アスペクト比（幅÷高さ）1.45以上、最大1MB。
    - 使えるレイアウトと画像の作り方は `line-rich-menu` スキルを参照。
    - **入力:**
      - `imagePath` (string): ローカルのPNGまたはJPEGファイルの絶対パス。Dockerで実行する場合は、画像のあるディレクトリをマウントする。
      - `chatBarText` (string): チャットバーに表示されるテキスト。リッチメニュー名としても使用される。
      - `size` (object): リッチメニューの `width` と `height`（ピクセル）。例: 2500x1686、2500x843。画像はこのサイズと一致している必要がある。
      - `areas` (array): リッチメニューのタップ領域。最小1つ、最大20個まで指定できる。各領域は `size` の中に収まっている必要がある。
        - `bounds` (object): 領域の `x`、`y`、`width`、`height`（ピクセル）。
        - `action` (object): 領域をタップしたときのアクション。`create_rich_menu` と同じアクションタイプを指定できる。
13. **get_rich_menu_assignment**
    - どのリッチメニューが誰に割り当てられているかを表示する。全ユーザー向けのデフォルトのリッチメニュー、特定のユーザーにリンクされたリッチメニュー、そのユーザーに実際に表示されるリッチメニューを返す。LINEアプリを開かずに `set_rich_menu_default` の結果を確認できる。
    - **入力:**
      - `userId` (string?): リンクされたリッチメニューを確認するユーザーのID。デフォルトはDESTINATION_USER_ID。どちらも設定されていない場合は、デフォルトのリッチメニューのみを返す。
14. **set_rich_menu_alias**
    - リッチメニューエイリアスをリッチメニューに向ける。エイリアスが無ければ作成し、別のリッチメニューを指していれば付け替える。エイリアスは `richmenuswitch` アクションが参照するもので、タブ型のリッチメニューをつなぐのに使う。
    - **入力:**
      - `richMenuAliasId` (string): エイリアスID。LINE公式アカウント内で一意。最大32文字。
      - `richMenuId` (string): エイリアスが指すリッチメニューのID。
15. **get_rich_menu_alias_list**
    - リッチメニューエイリアスの一覧と、それぞれが指すリッチメニューを取得する。
    - **入力:**
      - なし
16. **delete_rich_menu_alias**
    - リッチメニューエイリアスを削除する。エイリアスが指すリッチメニューは削除されない。
    - **入力:**
      - `richMenuAliasId` (string): 削除するリッチメニューエイリアスのID。
17. **get_follower_ids**
    - LINE公式アカウントを友だち追加しているユーザーのユーザーIDリストを取得する。これにより、DESTINATION_USER_IDを手動で準備せずにユーザーIDを取得できる。
    - **入力:**
      - `start` (string?): 次のユーザーID配列を取得するための継続トークン。前回のレスポンスの`next`プロパティから取得できる。
      - `limit` (number?): 1回のリクエストで取得するユーザーIDの最大数。
18. **get_group_summary**
    - グループIDを使用して、グループID、グループ名、グループアイコンURLを含むグループチャットの概要情報を取得する。
    - **入力:**
      - `groupId` (string): 対象グループチャットのグループID。

## スキル

このサーバーは、MCP経由で[Agent Skills](https://agentskills.io/)も提供する（[Skills拡張](https://skills.extensions.modelcontextprotocol.io/)）。拡張に対応したクライアントは、スキルを見つけて読むことができる。

- **line-rich-menu**: リッチメニューのデザインと公開の手順。使えるサイズとレイアウト、画像の描き方とPNGへの変換、メニューの作成・デフォルト設定・誰に表示されるかの確認を扱う。

スキルは[`skills`](./skills)ディレクトリにあり、エージェントに直接インストールすることもできる。

## インストール (npxを使用)

要件:
- Node.js v22 以上

### Step 1: LINE公式アカウントを作成

このMCP ServerはLINE公式アカウントを利用しています。公式アカウントをお持ちでない場合は、[こちらの手順](https://developers.line.biz/ja/docs/messaging-api/getting-started/#create-oa)に従って作成してください。

LINE公式アカウントをお持ちであれば、[こちらの手順](https://developers.line.biz/ja/docs/messaging-api/getting-started/#using-oa-manager)に従ってMessaging APIを有効にしてください。

### Step 2: AI Agentを設定

Claude DesktopやClaudeなどのAI Agentに次の設定を追加してください。

環境変数や引数は次のように設定してください:

- `CHANNEL_ACCESS_TOKEN`: (必須) チャネルアクセストークン。これを取得するには、[こちらの手順](https://developers.line.biz/ja/docs/basics/channel-access-token/#long-lived-channel-access-token)に従ってください。
- `DESTINATION_USER_ID`: (オプション) デフォルトのメッセージ受信者のユーザーID。Toolの入力に`userId`が含まれていない場合、`DESTINATION_USER_ID`は必ず設定する必要があります。これを確認するには、[こちらの手順](https://developers.line.biz/ja/docs/messaging-api/getting-user-ids/#get-own-user-id)に従ってください。

```json
{
  "mcpServers": {
    "line-bot": {
      "command": "npx",
      "args": [
        "@line/line-bot-mcp-server"
      ],
      "env": {
        "NPM_CONFIG_IGNORE_SCRIPTS": "true",
        "CHANNEL_ACCESS_TOKEN" : "FILL_HERE",
        "DESTINATION_USER_ID" : "FILL_HERE"
      }
    }
  }
}
```

## インストール (Dockerを使用)

### Step 1: LINE公式アカウントを作成

このMCP ServerはLINE公式アカウントを利用しています。公式アカウントをお持ちでない場合は、[こちらの手順](https://developers.line.biz/ja/docs/messaging-api/getting-started/#create-oa)に従って作成してください。

LINE公式アカウントをお持ちであれば、[こちらの手順](https://developers.line.biz/ja/docs/messaging-api/getting-started/#using-oa-manager)に従ってMessaging APIを有効にしてください。

### Step 2: line-bot-mcp-serverをインストール

このリポジトリをクローンします:

```
git clone git@github.com:line/line-bot-mcp-server.git
```

Dockerイメージをビルドします:
```
docker build -t line/line-bot-mcp-server .
```

### Step 3: AI Agentを設定

Claude DesktopやClaudeなどのAI Agentに次の設定を追加してください。

環境変数や引数は次のように設定してください:

- `mcpServers.args`: (必須) `line-bot-mcp-server`へのパス。
- `CHANNEL_ACCESS_TOKEN`: (必須) チャネルアクセストークン。これを取得するには、[こちらの手順](https://developers.line.biz/ja/docs/basics/channel-access-token/#long-lived-channel-access-token)に従ってください。
- `DESTINATION_USER_ID`: (オプション) デフォルトのメッセージ受信者のユーザーID。Toolの入力に`userId`が含まれていない場合、`DESTINATION_USER_ID`は必ず設定する必要があります。これを確認するには、[こちらの手順](https://developers.line.biz/ja/docs/messaging-api/getting-user-ids/#get-own-user-id)に従ってください。

```json
{
  "mcpServers": {
    "line-bot": {
      "command": "docker",
      "args": [
        "run",
        "-i",
        "--rm",
        "-e",
        "CHANNEL_ACCESS_TOKEN",
        "-e",
        "DESTINATION_USER_ID",
        "line/line-bot-mcp-server"
      ],
      "env": {
        "CHANNEL_ACCESS_TOKEN" : "FILL_HERE",
        "DESTINATION_USER_ID" : "FILL_HERE"
      }
    }
  }
}
```

## Inspector を使用したローカル開発

MCP Inspector を使用して、サーバーをローカルでテストおよびデバッグできます。

### 前提条件

1. リポジトリをクローンする：
```bash
git clone git@github.com:line/line-bot-mcp-server.git
cd line-bot-mcp-server
```

2. 依存関係をインストールする：
```bash
npm install
```

3. プロジェクトをビルドする：
```bash
npm run build
```

### Inspector の実行

プロジェクトをビルドした後、MCP Inspector を起動できます：

```bash
npx @modelcontextprotocol/inspector node dist/index.js \
  -e CHANNEL_ACCESS_TOKEN="YOUR_CHANNEL_ACCESS_TOKEN" \
  -e DESTINATION_USER_ID="YOUR_DESTINATION_USER_ID"
```

これにより、MCP Inspector インターフェースが起動し、LINE Bot MCP Server のツールを操作して機能をテストできます。
