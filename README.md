# Sql Divider

SQL からサブクエリの SELECT 文を抽出し、個別に実行できるデスクトップアプリです。実行履歴から2件を選び、行や値の違いを調べられます。

## v0.1.0 のインストール

[v0.1.0 のリリースページ](https://github.com/mikoto2000/sql-divider/releases/tag/v0.1.0) の Assets から、OS と CPU に合ったファイルをダウンロードします。

| OS・CPU | ファイル | インストールと起動 |
| --- | --- | --- |
| Windows x64 | `sql-divider_0.1.0_x64-setup.exe` または `sql-divider_0.1.0_x64_en-US.msi` | インストーラーを実行し、`sql-divider` を起動します。Microsoft Edge WebView2 Runtime が必要です。 |
| macOS Apple Silicon | `sql-divider_0.1.0_aarch64.dmg` または `sql-divider_aarch64.app.tar.gz` | DMG を開くかアーカイブを展開し、アプリを Applications に移して起動します。 |
| macOS Intel | `sql-divider_0.1.0_x64.dmg` または `sql-divider_x64.app.tar.gz` | DMG を開くかアーカイブを展開し、アプリを Applications に移して起動します。 |
| Linux x86_64 | `sql-divider_0.1.0_amd64.deb`、`sql-divider-0.1.0-1.x86_64.rpm`、`sql-divider_0.1.0_amd64.AppImage` | Debian 系では DEB、RPM 系では RPM をパッケージマネージャーでインストールして起動します。AppImage は `chmod +x sql-divider_0.1.0_amd64.AppImage` で実行権限を付け、`./sql-divider_0.1.0_amd64.AppImage` で起動します。 |

Linux 版は Ubuntu 22.04 の CI 環境でビルドしています。DEB と RPM は WebKitGTK 4.1 系などの依存関係を満たす環境で使ってください。AppImage もディストリビューションやランタイムとの互換性を確認してください。[Tauri の WebView2 要件](https://v2.tauri.app/distribute/windows-installer/#webview2-installation-options) · [Linux の依存関係](https://v2.tauri.app/distribute/debian/) · [AppImage の互換性](https://v2.tauri.app/distribute/appimage/)

接続先は PostgreSQL（画面では `postgres`）と MySQL（`mysql(alpha)`）です。以下の例は PostgreSQL 用です。

## Usage

### 合成データで SELECT を分割する

1. `接続情報` を開き、`postgres` を選びます。読み取り専用の検証用アカウントで、`サーバーアドレス`、`データベース名`、`ユーザー名`、`パスワード` を入力し、`接続` を押します。接続に成功すると欄が閉じます。
2. `SQL` に次の文を貼り付けます。サンプルの3行は `VALUES` で作るため、テーブル作成やデータ投入は不要です。

   ```sql
   SELECT id, label
   FROM (
     SELECT id, label
     FROM (VALUES (1, 'alpha'::text), (2, ''::text), (3, NULL::text))
       AS demo(id, label)
   ) AS candidate
   WHERE id >= #{min_id};
   ```

3. `Parameters:` で `MyBatis(#{name})` を選び、`SQL から抽出` を押します。追加された `min_id` 行の `value` に `2` を入力し、`Replaced SQL:` の末尾が `WHERE id >= 2;` になることを確認します。
4. `SELECT 文抽出` を押します。`Select statements:` に表示されるうち、`WHERE` のない内側の SELECT と、末尾に `WHERE id >= 2` がある外側の SELECT をそれぞれクリックします。クリックするたびにその SELECT が実行され、個別ウィンドウの `Result:` に内側は3行、外側は2行が表示されます。SQL やパラメーターを編集したら、`SELECT 文抽出` を押し直します。
5. メイン画面の `SELECT 結果比較（履歴 2 件）` を開き、`左の実行結果` に内側、`右の実行結果` に外側を選びます。表示件数は、このセッションで上の2件だけを実行した場合の例です。

| id | label の表示 | 左（内側） | 右（外側） |
| --- | --- | --- | --- |
| 1 | `alpha` | あり | なし |
| 2 | 空文字 | あり | あり |
| 3 | SQL NULL | あり | あり |

既定の `キーなし（行順を無視して比較）` では、`左のみ 1 件`、`右のみ 0 件`、`変更 0 件` と表示されます。`比較キー` に `id` を選んでも、この組み合わせの件数は同じです。

![合成データの比較画面。左は取得3件、右は取得2件で、左のみ1件。空文字と SQL NULL は別の表示](docs/readme-select-comparison.png)

合成データを使った画面例です。

### 比較結果を読む

- 左右の結果には、取得完了時刻、実行 SQL、取得件数、比較用に保存した件数、列名と型が表示されます。比較画面での結果選択、`比較キー` の変更、`左右を入れ替え` は履歴を使い、DB への問い合わせは発行しません。
- 履歴には、抽出した SELECT の手動実行を成功・失敗ともにセッション中の直近20件まで保持します。`SQL 発行` は `Replaced SQL:` の内容を実行してメイン画面に結果を表示する操作で、比較履歴には入りません。
- 比較には同じ DB 種別と、重複のない同じ列名・型が必要です。列名の大文字・小文字は区別し、列順が違っても名前で対応付けます。キーなしでは行順を無視し、同じ行が何件あるかも比較します。空文字と SQL NULL は別の値です。
- キーありでは1列で行を対応付け、同じキーの行で変わったセルを示します。キーは両側で一意である必要があり、重複、SQL NULL、取得不能な値があると行・値を比較できません。

**変更セルを調べる。** 合成例の `(2, ''::text)` を `(2, 'beta'::text)` に変え、再抽出して外側の SELECT だけを実行します。左右に変更前後の外側の結果を選び、`比較キー` を `id` にすると、`id = 2` の `label` が強調され、`変更 1 件` と表示されます。キーなしでは旧行と新行がそれぞれ `左のみ 1 件` と `右のみ 1 件` になります。

**列構成が違う結果を選ぶ。** 合成例で先頭行だけを `SELECT id, label AS other_label` に変え、再抽出して外側の SELECT を実行します。変更前後の外側の結果を選ぶと、表や件数は引き続き確認でき、行・値は列名の構成が異なるため比較不可と表示されます。型の不一致、同名列、列情報を取得できない0件の結果、異なる列構成が混在する結果、欠損セル、取得不能なセル、実行失敗なども比較不可の理由になります。

### 全結果と部分結果を見分ける

PostgreSQL で次の2文を1つずつ `SQL` に貼り付け、`SELECT 文抽出` のあとに表示された SELECT をクリックします。

```sql
SELECT id FROM generate_series(1, 1000) AS demo(id);
```

```sql
SELECT id FROM generate_series(1, 1001) AS demo(id);
```

| 実行結果 | 比較画面での表示 |
| --- | --- |
| 1,000行 | `取得 1000 件`、`比較用に 1000 件保存`。取得した全行が履歴にあります。 |
| 1,001行 | `取得 1001 件`、`比較用に 1000 件保存`。`保存した先頭 1000 件を表示しています。` と警告が出ます。 |

この2件を選ぶと、2件目が保存上限を超えているため、行・値は比較不可と表示されます。1,000行は取得後の履歴保存上限です。DB からは全行を取得し、個別ウィンドウには取得結果全体が渡ります。

### パラメーター記法

`Parameters:` で記法を選び、`SQL から抽出` を押すと、SQL に現れた順に名前が登録されます。接続前でも使えます。登録済みの行は名前・値・順序を保持し、新しい行の値は空欄になります。入力した値は SQL 断片として `Replaced SQL:` に反映されます。文字列は `'alpha'` のように引用符で囲み、空文字列には `''` を入力してください。

| 記法 | 抽出例 |
| --- | --- |
| MyBatis | `#{id}`、`#{user.id}` |
| JPA | `:id` |
| Dapper | `@id` |
| log | `$1`、`$10` |

名前は大文字と小文字を区別し、英字または `_` で始まる英数字と `_` の並びを抽出します。MyBatis のドット区切り名では各要素に同じ規則を使います。log は先頭にゼロのない正の整数を抽出します。

MyBatis の `#{id:INTEGER}`、`#{id, jdbcType=INTEGER}`、`#{items[0]}` を置換する場合は、波括弧内の内容をそのまま手入力してください。`${…}` は対象外です。文字列、引用識別子、コメント内は読み飛ばします。DB 種別で引用とコメントの規則を選び、MySQL と PostgreSQL の既定の SQL モードを前提とします。構文が重なる場合は選択した記法を優先します。たとえば MySQL で Dapper を選ぶと、`@name` をパラメーターとして扱います。

MySQL で MyBatis を選んだ場合、同じ行で閉じる `#{…}` のうち、プロパティ式を置換対象にします。プロパティ名には添字を使え、名前の後に `:INTEGER` のような JDBC 型や `, jdbcType=INTEGER` のようなオプションを続けられます。コロン形式の型名は MyBatis 3.5.19 の `JdbcType` と大文字・小文字まで一致するものを認識します。それ以外の `#` から始まる範囲は行末までコメントとして扱います。 [MyBatis 3.5.19 の JdbcType](https://github.com/mybatis/mybatis-3/blob/mybatis-3.5.19/src/main/java/org/apache/ibatis/type/JdbcType.java)

## 制約

- メイン画面の抽出リンクは、表示された SELECT を実行します。`WITH` 句が抽出されている場合は、SELECT の前にその `WITH` 句を付けて実行します。元のクエリ全体の `ORDER BY` や `LIMIT` が抽出文に引き継がれない場合があります。外側の列を参照する相関サブクエリは、単独で実行できない場合があります。
- 個別ウィンドウでの `WITH` 句の確認は未実装です。[Issue #6](https://github.com/mikoto2000/sql-divider/issues/6)
- JSON 型や位置型など、取得できないカラム型があります。取得できないセルは `取得不能` と表示されます。

## License

Copyright (C) 2024 mikoto2000

このソフトウェアは MIT ライセンスの下で公開されています。[LICENSE](LICENSE)

## Author

mikoto2000 <mikoto2000@gmail.com>
