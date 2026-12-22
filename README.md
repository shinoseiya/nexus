# NEXUS ― 失われた観測所

基本設計書 Ver1.0 を基に制作した、ブラウザで動作するゲーム版です。日本語UI、縦持ちスマートフォンを想定したレスポンシブ設計です。

## 起動

`index.html` を Chrome、Edge などのブラウザで開いてください。全ファイルを同じフォルダ構成のまま展開すれば、追加インストールやサーバーは不要です。静的Webサーバーにも配置できます。単体版 `NEXUS.html` にも同一のゲームを収録しています。

タイトルから年齢確認、導入、区画への入室、操作練習、端末起動、復旧、次区画への移動へ続きます。数字課題は練習中に音量を確認してください。PCでは数字キーによる操作にも対応しています。演出音は初期状態で無音です。必要に応じてタイトル上部の音声設定を切り替えてください。

## 実装した固定版

| 部屋 | 課題 | 本試行の規定（α版） |
|---|---|---|
| 暗号解析室 | 行列推理 | 30問、450秒まで |
| 立体制御室 | 立体回転 | 12問、180秒まで |
| 記録保管庫 | 順唱 | 3〜8桁、各2試行、応答16秒まで |
| 信号処理室 | 逆唱 | 2〜7桁、各2試行、応答18秒まで |
| 動力制御室 | 記号照合 | 固定対応表、90秒、300項目の列 |
| 中央演算室 | 条件推理 | 12問、240秒まで |

本試行の前に正しく操作できるまで練習します。記号照合では2連続正答を確認します。順唱・逆唱は同じ桁数で2試行とも失敗した場合に終了します。数字刺激は固定日本語音声、読み上げ開始間隔1000ms、最後の開始から750ms後に入力を開きます。既存の知能検査教材の移植は行っていません。

制限時間のある本試行では、モノトニック時計による経過時間を使用します。中断中の時間は除きます。画面の非表示、向き・大幅な表示条件の変化、アプリ終了、音声中断、手動中断によって影響を受けた試行は技術中断として記録し、採点から除外します。同一試行の再提示は行いません。時間切れは無回答として記録し、未提示問題数と区別します。

技術的理由や練習未通過時にはその課題をスキップし、共通の復旧演出を経て次室へ進めます。正誤にかかわらず全員が共通のエンディングに到達できます。

## 結果

全6課題を完了すると、4領域のゲーム内得点と概算IQ、各課題の素点を表示します。年齢は開始時の確認に使用します。ゲーム中の記録は採点のためにブラウザメモリ内で使用し、タイトルへ戻ると破棄します。ネットワーク送信、研究参加画面、端末への永続保存、データ書き出しは現在のゲームUIで実施していません。

### ゲーム内概算IQの計算

この版で独自に設定した暫定的なゲーム得点の換算です。各課題を0〜1の得点へ変換し、4領域を同じ重みで平均します。

- 行列推理・立体回転・条件推理　正答数 ÷（問題数 − 技術的除外数）
- 順唱・逆唱　最大正答桁数 ÷ 最大提示桁数を75%、正答系列数 ÷（問題数 − 技術的除外数）を25%とした加重平均
- 記号照合　min(正答数 ÷ 60, 1) × 回答正確率
- 推理・論理は行列推理と条件推理、記憶は順唱と逆唱の平均。視空間は立体回転、処理速度は記号照合の得点
- 概算IQ = 70 + 60 × 4領域の平均得点（5刻みに丸める）

この換算では100がゲーム内の計算上の中央、70〜130が得点範囲です。60問の照合基準と各係数はゲーム設計上の暫定値です。年齢別の標準化や正式知能検査との比較は未実施です。スキップ・有効試行なしの課題がある場合は、概算IQの算出を保留します。

### 版管理

検査版 `nexus-original-alpha-1.0.0`、採点版 `nexus-scoring-alpha-1.0.0`、ゲーム内概算換算版 `nexus-game-score-1.0.0`。基準値版は未設定です。項目は固定シードによって決定的に生成されます。規定、生成ロジック、刺激、音声、解答方式の変更時には検査版を更新してください。

## ソース構成

- `index.html` — アプリ入口
- `style.css` — 日本語UI、タッチ向けレイアウト、復旧・開窓演出
- `items.js` — 独自問題セット、24通りの立方体の正回転、解答キー、項目自動検証
- `engine.js` — セッション、タイミング記録、採点、終了条件、4領域とゲーム内概算IQの計算
- `app.js` — 年齢確認、入室・端末起動・復旧演出、操作、音声、タイマー、中断処理、結果表示
- `audio.js` — 16kHzモノラル固定数字音声を収録。Windows日本語合成音声 Haruka を使用し、無音区間の調整と音量正規化を実施
- `assets/audio/` — 音声生成時の元WAV
- `assets/scenes/` — シーン背景8点（JPEG）

## 背景素材の制作

内蔵 imagegen を利用し、下記の共通指定とシーン指定で8枚を生成しました。JPEGに圧縮して `assets/scenes/` に保存しました。

共通指定　“Use case: stylized-concept. Asset type: original cinematic environment background for NEXUS, a Japanese sci-fi puzzle game. Photorealistic high-budget grounded cinematic science fiction, highly detailed matte and brushed metal, deep midnight navy, restrained luminous cyan and subtle accent amber, realistic light, restrained atmospheric haze. Wide landscape composition, camera eye level, suitable as static background with dark UI overlay, no people, no words or lettering, no logos, no puzzle diagrams, no watermarks.”

| ファイル | シーン指定 |
|---|---|
| title.jpg | An immense abandoned orbital observatory suspended above a blue planet, massive circular aperture and radial habitat arms, tiny distant stars, the structure across center and right with dark negative space lower left. |
| matrix.jpg | Inside an abandoned orbital observatory cryptanalysis chamber; huge dark analytical monitors and layered circuit consoles on both sides, a distant cyan-lit wall of instruments. |
| rotation.jpg | An orbital observatory lens hangar with a vast suspended circular optical lens, mechanical robotic gantry, concentric metallic rings and industrial walkway. |
| forward.jpg | A deep archival vault in an orbital observatory, rows of tall data-media racks, dense metal drawers and long perspective through a cyan-lit aisle. |
| backward.jpg | An orbital observatory signal processing chamber, long communication control consoles, antenna waveguide ducts and a towering receiver array. |
| matching.jpg | The power chamber of an orbital observatory, immense dormant cylindrical fusion reactor surrounded by heavy circular support struts, a little amber light. |
| logic.jpg | The central computing chamber of an orbital observatory, enormous cylindrical mainframe core surrounded by glass and metal, intricate circuitry architecture, symmetric cathedral-like space. |
| ending.jpg | The awakened orbital observatory's huge circular observation window with a breathtaking luminous blue-violet galaxy and glowing nebula beyond, warm cyan lights along its rim, hopeful cinematic panorama. |

## 検証状況

実施済み

- 396項目（練習18項目を含む）のID、選択肢重複、基本的な正答一意性、行列・立体・論理の刺激重複、数字列重複の自動検証
- 立体回転の正回転による同値判定、鏡像の区別と候補の投影形状検証
- 論理問題の全順列による正答の一意性検証
- JavaScript構文検査、採点・途中中断・時間切れのロジック検証
- 模擬DOMと模擬時計での年齢確認・入室・練習・端末起動・6課題完走・数字入力・90秒タイマー・ゲーム内概算IQ表示の統合検証

今後の検証項目

- 現物のブラウザ・スマートフォン上の実プレイ検証（今回の環境ではローカルファイルへのブラウザ自動アクセスが制限されていました）
- 日本語数字音声の聴き取りやすさ、端末ごとの正確な提示間隔と反応時間、旧型端末やアクセシビリティ
- 児童、成人双方による問題の目視・理解確認、難易度順、曖昧さ、表面的手掛かり、所要時間のレビュー
- 公開配布前の合成音声利用条件の確認
- 将来的な年齢別の基準値や外部標準化検査との比較を行う場合は、別途検証計画と実測データが必要

実測の完走時間と年齢別の妥当性は未検証です。概算IQはゲーム内の換算値であり、診断や選別のための正式な知能検査結果として扱うことはできません。
