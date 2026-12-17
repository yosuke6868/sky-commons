# COMMONS Osaka — isolated prototype

あべのハルカスを参考にした架空の展望空間。同接空間要件表 v0.1 の技術実証開始点。
旧 Playground の仮実装から独立したプロジェクト。Cloudflare Workers向けの公開構成を備える。要件の原本は [REQUIREMENTS.md](REQUIREMENTS.md)。

## ローカル起動（リポジトリルートから）

```sh
npm ci
npm run dev
```

`http://127.0.0.1:4178/` を開き、「入場する」を選ぶ。別タブで同じURLを開くと共有ルームに参加する。
友人の端末が同じ信頼できるLAN上にいる場合のみ `node server.mjs --lan` を使用し、起動PCのLANアドレスを共有する。認証を備えない試作のため、インターネットに直接公開しない。

## 現状

- 58F〜屋上の架空の展望施設。吹き抜け、ガラス、家具、カフェ、店員NPC。照明、反射、接触陰影と家具・植栽の立体形状を改善。
- 国土交通省 PLATEAU 2024年度の大阪府建物モデル（各区域の利用可能な最大LOD2）を実時間読み込み。阿倍野を基準としたWGS84の同一座標で描画する。建物の窓表現は一部補完。国土地理院の航空写真およびDEMを同座標で重ねる。屋内は実施設の正確な複製ではない。
- PC・スマホ操作、着席、階移動、カフェ注文、カップの取得・配置と簡易落下。
- WebSocket + Durable Object（Workers）またはSSE + HTTP（ローカル）。アカウント不要、一時ID、最後の退出で状態初期化。
- すべての家具の剛体物理、設備全般の破壊、音声・チャット、昇降アニメーション、時間・天候は未実装。景観は外部データ取得速度および各地区のLODに依存し、実写品質は保証しない。

出典：[PLATEAU配信サービス](https://docs.plateauview.mlit.go.jp/datasets/3d-tiles/)、[地理院タイル一覧](https://maps.gsi.go.jp/development/ichiran.html)。

## 構成

`world.mjs`：景観、建築、設備、床範囲。`controls.mjs`：入力。`main.mjs`：表示・操作統合。`room.mjs`：共有状態のみ。`network.mjs`：クライアント通信。`server.mjs`：ローカル通信・配信。既存ソースとの依存はThree.jsパッケージのみ。

## 検証

```sh
npm test
```

実際のブラウザでPC・スマホの視線、移動、着席、階移動、2端末同期、最後の退出後の状態復元を別途確認する。PLATEAUと地理院タイルのネットワーク読み込み・遠景の連続性を確認する。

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
