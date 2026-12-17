# COMMONS Osaka — isolated prototype

あべのハルカスを参考にした架空の展望空間。同接空間要件表 v0.1 の技術実証開始点。
旧 Playground の仮実装から独立したプロジェクト。現時点で本番サービスは未公開。要件の原本は [REQUIREMENTS.md](REQUIREMENTS.md)。

## ローカル起動（リポジトリルートから）

```sh
npm ci
node server.mjs
```

`http://127.0.0.1:4178/` を開き、「入場する」を選ぶ。別タブで同じURLを開くと共有ルームに参加する。
友人の端末が同じ信頼できるLAN上にいる場合のみ `node server.mjs --lan` を使用し、起動PCのLANアドレスを共有する。認証を備えない試作のため、インターネットに直接公開しない。

## 現状

- 58F～屋上の架空の立体空間。吹き抜け、ガラス、木製デッキ、家具、カフェ、店員NPC。連続した手続き生成の夜景を仮モデルとして使用。
- PCのWASD・マウス、タッチ用スティック・ドラッグ。注視した設備のみ操作が表示される。着席、階の切替、カフェで簡易注文、カップの取得・配置と簡易落下。
- アカウントなしの一時ID、SSE + HTTPによる複数クライアント同期。最後の接続が消えた時にサーバーの設備状態を初期化。ネットワーク断絶は切断検知または失効後に処理。
- 移動の簡易コリジョン、物の位置・破損状態の同期。一般的な剛体物理、すべての設備の可動・破壊、同じ物の排他的所有権は未実装。
- 実際のPLATEAU大阪市モデル、実写級内装、太陽・天候、音声/チャット、アバター高精細化、実際の昇降アニメーション、招待URLによるアクセス制御は未実装。性能最適化は後工程。現時点で完成版の品質を保証しない。
- 通信方式は試作上の判断。Cloudflare等の本番構成に移植する際は接続管理を交換する。

## 構成

`world.mjs`：景観、建築、設備、床範囲。`controls.mjs`：入力。`main.mjs`：表示・操作統合。`room.mjs`：共有状態のみ。`network.mjs`：クライアント通信。`server.mjs`：ローカル通信・配信。既存ソースとの依存はThree.jsパッケージのみ。

## 検証

```sh
npm test
```

実際のブラウザでPC・スマホの視線、移動、着席、階移動、2端末同期、最後の退出後の状態復元を別途確認する。景観PoCの次の段階はPLATEAU取得・地理座標化・近中景のモデル差替え・遠景の連続性確認。

参照：[ハルカス300施設案内](https://www.abenoharukas-300.jp/observatory/guide.html)、[大阪市PLATEAU VIEW](https://www.city.osaka.lg.jp/toshikeikaku/page/0000676393.html)。現物の設計図ではない。

## Cloudflare Workers Builds への公開

公開用は Node ローカルサーバーではなく、Worker + Durable Object で単一の共有ルームを提供する。会員登録は不要。招待URLのクエリ `?invite=<招待キー>` を使用。招待キーは GitHub にコミットせず、Cloudflare の Worker ランタイムの Secret `SKY_INVITE` として設定する。未設定時はルーム接続不可。認証済みの Cloudflare アカウントで以下を実行：

```sh
npm ci
npm run build
npx --yes wrangler@4.170.0 deploy
npx --yes wrangler@4.170.0 secret put SKY_INVITE
```

Git 連携で作成する場合は Cloudflare Dashboard → Workers & Pages → Create → Import a repository → `yosuke6868/sky-commons`。Worker 名 `sky-commons`、ルート `/`、Build command `npm run build`、Deploy command `npx --yes wrangler@4.170.0 deploy`。デプロイ後に `SKY_INVITE` を暗号化 Secret として設定し、公開 URL に `?invite=...` を付けて友人にのみ渡す。

WebSocket が切断されると共有状態から退出し、最後の接続が切れた時点で設備状態を初期化する。通信断の遅延検知・再デプロイ時の状態消失は試作の制約。Cloudflareの本番実行・複数端末確認は初回デプロイ後に実施する。
