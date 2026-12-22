# 大阪入場性能計測

比較対象は #56 前の `2ccd8da`、#56 の `0d40df1`、可逆圧縮を導入した候補。いずれも同一の実 PLATEAU モデルを利用する。

## 再現

各 checkout で Node.js 24、`npm ci`、`npm test`、`npm run build` を実行する（実タイルの取得にはインターネット接続が必要）。候補の build は `node scripts/verify-osaka-pack.mjs` で確認できる。

Python Playwright と Chromium が必要。実 GPU搭載の Chromium で実行するのが望ましい。ソフトウェア描画環境では `--swiftshader` を指定する。直接通信ができない環境では `--proxy` を指定する。

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 scripts/bench-osaka.py \
  old=../sky-old/dist main=../sky-main/dist candidate=dist \
  --profiles fast 12:150 --quality low --repeat 3 \
  --output osaka-benchmark.json --screens osaka-screens
# 実GPUが利用できない環境の診断: --swiftshader
# GPU完了待ちは通常試験と分離: --sync-gpu
node scripts/bench-osaka-transfer.mjs ../sky-main ../sky-main/dist dist
```

`fast` は CDP による回線制限なし、`12:150` は 12 Mbps / 150 ms。毎回キャッシュ無効・新規コンテキスト・同じ viewport/品質/昼夜、位置共有なし。ローカルのビルドを HTTP サーバーから配信し、PLATEAU / GSI の外部通信は実際に行う。ルーム API は対象外。URL 指定なら公開ページも計測できる（ソース計装はローカルビルドのみ）。

- ナビゲーション開始、位置共有拒否、入場許可/エラーを別記録。タイムアウト/失敗は成功時間に含めない。
- CDP の request / response / dataReceived / loadingFinished / loadingFailed を記録し、入場判定時までの URL 別要求数・完了/失敗・受信本文・完了時の encodedDataLength を出力。通信量の推定は完了時の転送バイトと進行中リクエストの観測 encoded chunks の合算。TLS/TCP ヘッダーや観測できないバイト、プロキシでの圧縮を含む完全な回線バイトではない。キャッシュ無効なので再訪の immutable 効果は別途実機で確認する。
- 3Dモデルの GLTFLoader.parse と DRACOLoader.decodeGeometry の wall time は非同期タスクごとに計測。並列実行・DRACO を含む GLTF parse が重なるので加算不可。
- PMREM環境準備、コンテキスト構築、city.update、パイプライン render 呼び出し、反射プローブ呼び出しの wall time を別計測。通常の render は CPU側提出・ドライバー待ちを含むが GPU完遂時間ではない。`--sync-gpu` は最初の描画の gl.finish() 待ちを追加する（計測自体が性能に影響するため通常試験とは別扱い）。
- ローカル転送マイクロベンチは25件の圧縮→展開後のバイト一致と展開負荷を測り、4.2秒間の本文停止を与えて旧3.5秒/新6秒の再取得を比較。擬似ストリームであり、WAN実測ではない。

## 改善設計

25候補のモデル、タイル階層、画質・描画条件、入場時の必須近景判定は維持。可逆 gzip ファイルのみビルドに含め、展開上限24 MiB/タイル、元のサイズと b3dm ヘッダーを検査。破損/非対応ブラウザ/取得失敗は従来公式URLへ移行。圧縮バイトに基づくハッシュ名で長期キャッシュする。大阪の先読み上限4 MiBは圧縮転送形式で判定。必須近景を先にダウンロード/解析キューで選択し、通信停止判定は6秒、20秒以降は必須近景の実データ進捗に限って90秒まで待てるようにする。任意の通信で無期限に延長はしない。

GPUのハードウェア実測、モバイル実機、4G/5G実網、再訪キャッシュ、画質スクリーンショットの多方向・全品質比較は別の検証項目。
