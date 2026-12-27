# Sql Divider

SQL のサブクエリを抽出し、それぞれの部分ごとにクエリの発行ができるツール。

![image](https://github.com/user-attachments/assets/e5e9cf25-1331-44cc-816d-32aed4e6e69e)

# Usage:

TODO:

直感で操作してください。

Parameters で記法を選び、「SQL から抽出」を押すと、SQL に現れた順に名前が登録されます。接続前でも使えます。登録済みの行は名前・値・順序を保持し、新しい行の値は空欄になります。値を入力すると Replaced SQL に反映されます。SQL の空文字列には `''` を入力してください。

| 記法 | 抽出例 |
| --- | --- |
| MyBatis | `#{id}`、`#{user.id}` |
| JPA | `:id` |
| Dapper | `@id` |
| log | `$1`、`$10` |

名前は大文字と小文字を区別し、英字または `_` で始まる英数字と `_` の並びを抽出します。MyBatis のドット区切り名では各要素に同じ規則を使います。log は先頭にゼロのない正の整数を抽出します。

MyBatis の `#{id:INTEGER}`、`#{id, jdbcType=INTEGER}`、`#{items[0]}` を置換する場合は、波括弧内の内容をそのまま手入力してください。`${…}` は対象外です。文字列、引用識別子、コメント内は読み飛ばします。DB 種別で引用とコメントの規則を選び、MySQL と PostgreSQL の既定の SQL モードを前提とします。構文が重なる場合は選択した記法を優先します。たとえば MySQL で Dapper を選ぶと、`@name` をパラメーターとして扱います。

MySQL で MyBatis を選んだ場合、同じ行で閉じる `#{…}` のうち、プロパティ式を置換対象にします。プロパティ名には添字を使え、名前の後に `:INTEGER` のような JDBC 型や `, jdbcType=INTEGER` のようなオプションを続けられます。コロン形式の型名は MyBatis 3.5.19 の `JdbcType` と大文字・小文字まで一致するものを認識します。それ以外の `#` から始まる範囲は行末までコメントとして扱います。 [MyBatis 3.5.19 の JdbcType](https://github.com/mybatis/mybatis-3/blob/mybatis-3.5.19/src/main/java/org/apache/ibatis/type/JdbcType.java)

パラメーター値の変更を抽出済みの SELECT 文に反映するには、「SELECT 文抽出」をもう一度押してください。

# Limitation:

JSON 型や位置型など、所々取得できないカラム型があります。
「この型が取得できない」等、 issue にあげていただけると幸いです。


# License:

Copyright (C) 2024 mikoto2000

This software is released under the MIT License, see LICENSE

このソフトウェアは MIT ライセンスの下で公開されています。 LICENSE を参照してください。

# Author:

mikoto2000 <mikoto2000@gmail.com>
