import assert from "node:assert/strict";
import test from "node:test";
import { addExtractedParameters, replaceParameters, scanParameters } from "../src/utils.ts";

function scan(sql, pattern, dialect = "postgres") {
  return scanParameters(sql, pattern, dialect);
}

function names(sql, pattern, dialect) {
  return addExtractedParameters([], scan(sql, pattern, dialect)).parameters.map(({ name }) => name);
}

function replace(sql, pattern, entries, dialect) {
  const parameters = entries.map(([name, value]) => ({ name, value }));
  return replaceParameters(sql, scan(sql, pattern, dialect), parameters);
}

test("selected notation, case, and first appearance across the whole editor", () => {
  const sql = "WITH cte AS (SELECT #{user.id}, :id2, @D, $10) SELECT :id, :id2, :ID, @d, $1, $10; SELECT #{x}, #{user.id}, @D";
  assert.deepEqual(names(sql, "mybatis"), ["user.id", "x"]);
  assert.deepEqual(names(sql, "jpa"), ["id2", "id", "ID"]);
  assert.deepEqual(names(sql, "dapper"), ["D", "d"]);
  assert.deepEqual(names(sql, "log"), ["10", "1"]);
});

test("PostgreSQL quotes, comments, operators, and Unicode boundaries", () => {
  const sql = `SELECT ':a'':b', "x"":c", $tag$:d$tag$, $$:e$$, E'escaped\\':f', :id::int,
    x:=1, x:skip, 雪:skip, :skip雪, :skip𐐀, 𐐀:skip, :NEXT /* :g /* :h */ :i */ -- :j\r\n, :end`;
  assert.deepEqual(names(sql, "jpa"), ["id", "NEXT", "end"]);
  assert.deepEqual(names("SELECT @@ignored, @>ignored, @?ignored, <@ignored, x@ignored, @found, @skip雪", "dapper"), ["found"]);
  assert.deepEqual(names("SELECT x$1, $0, $01, $1x, $1雪, $tag$ $3 $tag$, $$ $2 $$, $10, $1", "log"), ["10", "1"]);
});

test("MySQL quoting, comments, and selected notation precedence", () => {
  const sql = "SELECT :one # don't scan :skip\r\n, 4--2, :two, `t``:skip`, 'x\\':skip', \"x\\\":skip\" -- :skip\n, :three /*! :skip */";
  assert.deepEqual(names(sql, "jpa", "mysql"), ["one", "two", "three"]);
  assert.deepEqual(names("SELECT #{x} # #{ignored}\r\n, #{y}", "mybatis", "mysql"), ["x", "y"]);
  assert.deepEqual(names("SELECT #{x} :skip\r\n, :found", "jpa", "mysql"), ["found"]);
  assert.deepEqual(names("SELECT @user, @@system", "dapper", "mysql"), ["user"]);
});

test("PostgreSQL dollar tags and identifier boundaries include non-ASCII symbols", () => {
  const sql = "SELECT $☃$ :hidden $☃$, :real, :id☃, ☃:skip, :id, $🦉$ :hidden $🦉$";
  assert.deepEqual(names(sql, "jpa"), ["real", "id"]);
  assert.equal(replace(sql, "jpa", [["hidden", "0"], ["real", "1"], ["id", "2"], ["skip", "0"]]),
    "SELECT $☃$ :hidden $☃$, 1, :id☃, ☃:skip, 2, $🦉$ :hidden $🦉$");
});

test("an unclosed PostgreSQL dollar quote with a Unicode tag protects the remainder", () => {
  const sql = "SELECT $2, $☃$ $1";
  assert.deepEqual(names(sql, "log"), ["2"]);
  assert.equal(replace(sql, "log", [["1", "0"], ["2", "2"]]), "SELECT 2, $☃$ $1");
});

test("an unfinished MySQL hash comment cannot consume the next line as MyBatis content", () => {
  const sql = "SELECT 1 #{review note\n, '} #{hidden}', #{real}";
  assert.deepEqual(names(sql, "mybatis", "mysql"), ["real"]);
  assert.equal(replace(sql, "mybatis", [["hidden", "0"], ["real", "7"]], "mysql"),
    "SELECT 1 #{review note\n, '} #{hidden}', 7");
});

test("invalid MyBatis-shaped MySQL hash comments take precedence over tokens on that line", () => {
  const sql = "SELECT 1 #{review note} #{hidden}\n, #{real}, #{id, jdbcType=INTEGER}, #{items[0]}, #{雪}";
  assert.deepEqual(names(sql, "mybatis", "mysql"), ["real"]);
  assert.equal(replace(sql, "mybatis",
    [["review note", "0"], ["hidden", "0"], ["real", "7"], ["id, jdbcType=INTEGER", "8"], ["items[0]", "9"], ["雪", "10"]], "mysql"),
    "SELECT 1 #{review note} #{hidden}\n, 7, 8, 9, 10");
});

test("MySQL MyBatis colon JDBC types preserve manual replacement and following extraction", () => {
  const sql = "SELECT #{id:INTEGER}, #{tail}";
  assert.deepEqual(names(sql, "mybatis", "mysql"), ["tail"]);
  assert.equal(replace(sql, "mybatis", [["id:INTEGER", "7"]], "mysql"), "SELECT 7, #{tail}");
  const property = "items[0].id : INTEGER, mode=IN";
  const withOptions = `SELECT #{${property}}, #{tail}`;
  assert.deepEqual(names(withOptions, "mybatis", "mysql"), ["tail"]);
  assert.equal(replace(withOptions, "mybatis", [[property, "8"]], "mysql"), "SELECT 8, #{tail}");
  assert.deepEqual(names("SELECT 1 #{id: review note} #{hidden}\n, #{tail}", "mybatis", "mysql"), ["tail"]);
});

test("MySQL MyBatis colon JDBC types use the case-sensitive MyBatis enum names", () => {
  const cases = [
    ["id:INTEGER", true],
    ["id : VARCHAR", true],
    ["id:JAVA_OBJECT", true],
    ["id:TIME_WITH_TIMEZONE", true],
    ["id:TIMESTAMP_WITH_TIMEZONE", true],
    ["id:DATETIMEOFFSET", true],
    ["id:CURSOR", true],
    ["id:UNDEFINED", true],
    ["review:pending", false],
    ["review:PENDING", false],
    ["id:integer", false],
    ["id:Integer", false],
    ["id:INTEGER2", false],
    ["id:TIMESTAMP_WITH_TIME_ZONE", false],
    ["id:", false],
  ];
  for (const [body, valid] of cases) {
    const sql = `SELECT 1, #{${body}} #{hidden}\n, #{tail}`;
    const expected = valid ? "SELECT 1, 7 8\n, 9" : `SELECT 1, #{${body}} #{hidden}\n, 9`;
    assert.deepEqual(names(sql, "mybatis", "mysql"), valid ? ["hidden", "tail"] : ["tail"], body);
    assert.equal(replace(sql, "mybatis", [[body, "7"], ["hidden", "8"], ["tail", "9"]], "mysql"), expected, body);
  }
});

test("MySQL MyBatis preserves an inline hash comment with an unknown colon type", () => {
  const sql = "SELECT 1 #{review:pending} #{hidden}\n, #{tail}";
  assert.deepEqual(names(sql, "mybatis", "mysql"), ["tail"]);
  assert.equal(replace(sql, "mybatis", [["review:pending", "7"], ["hidden", "8"], ["tail", "9"]], "mysql"),
    "SELECT 1 #{review:pending} #{hidden}\n, 9");
});

test("incomplete input keeps earlier occurrences", () => {
  for (const tail of ["'", '"', "/*", "$tag$", "E'"]) {
    assert.deepEqual(names(`SELECT :first, ${tail}:skip`, "jpa"), ["first"]);
  }
  assert.deepEqual(names("SELECT :first, `:skip", "jpa", "mysql"), ["first"]);
  assert.deepEqual(names("", "jpa"), []);
});

test("filling empty rows and appending preserve manual rows and are idempotent", () => {
  const manualRows = [
    { name: "id", value: "7" },
    { name: "", value: "keep this" },
    { name: "", value: "" },
    { name: "manual", value: "9" },
    { name: "id", value: "8" },
  ];
  Object.freeze(manualRows);
  manualRows.forEach(Object.freeze);
  const occurrences = scan("SELECT :id, :next, :tail, :next", "jpa");
  const result = addExtractedParameters(manualRows, occurrences);
  assert.equal(result.added, 2);
  assert.deepEqual(result.parameters, [manualRows[0], manualRows[1], { name: "next", value: "" }, manualRows[3], manualRows[4], { name: "tail", value: "" }]);
  const repeat = addExtractedParameters(result.parameters, occurrences);
  assert.equal(repeat.added, 0);
  assert.strictEqual(repeat.parameters, result.parameters);
});

test("replacement uses whole occurrences and inserts each value literally once", () => {
  const sql = "SELECT :id2, ':id', :id, :id /* :id */, :id::int";
  assert.equal(replace(sql, "jpa", [["", "ignore"], ["id2", ""], ["id", ""], ["id", "$& :id2"], ["id", "wrong"]]),
    "SELECT :id2, ':id', $& :id2, $& :id2 /* :id */, $& :id2::int");
  assert.equal(replace("SELECT $10, $1, $10, $1", "log", [["1", "$10"], ["10", "42"]]),
    "SELECT 42, $10, 42, $10");
  assert.equal(replace("SELECT @id, @id2, @@id", "dapper", [["id", "7"]]), "SELECT 7, @id2, @@id");
});

test("manual MyBatis options, indexes, and Unicode names use exact content", () => {
  const option = "id, jdbcType=INTEGER";
  const sql = `SELECT #{id}, #{${option}}, #{items[0]}, #{雪}, '#{${option}}', \${id}`;
  assert.deepEqual(names(sql, "mybatis"), ["id"]);
  assert.equal(replace(sql, "mybatis", [[option, "7"], ["items[0]", "8"], ["雪", "9"]]),
    `SELECT #{id}, 7, 8, 9, '#{${option}}', \${id}`);
  assert.equal(replace("SELECT #{id}, #{id, jdbcType=INTEGER} # #{id}", "mybatis", [["id", "1"], [option, "2"]], "mysql"),
    "SELECT 1, 2 # #{id}");
  assert.equal(replace("SELECT :雪, :雪山, @雪", "jpa", [["雪", "3"]]), "SELECT 3, :雪山, @雪");
});
