import type { DbType, Parameter, ParameterPattern } from "./types";

export type ParameterOccurrence = {
  name: string;
  start: number;
  end: number;
  extractable: boolean;
};

// PostgreSQL accepts high-bit bytes in identifiers and dollar tags, including symbols.
const identifierBefore = /(?<=[a-zA-Z0-9_$\u0080-\u{10ffff}])/uy;
const identifier = /[a-zA-Z0-9_$\u0080-\u{10ffff}]+/uy;
const dollarQuote = /\$(?:[a-zA-Z_\u0080-\u{10ffff}][a-zA-Z0-9_\u0080-\u{10ffff}]*)?\$/uy;
const myBatisBody = /[^{}]+(?=\})/y;
const mysqlMyBatisBody = /[^{}\r\n]+(?=\})/y;
const myBatisPropertyWithOptions = /^[\p{ID_Continue}$]+(?:\.[\p{ID_Continue}$]+|\[[^\[\]]+\])*[ \t]*(?::[ \t]*([A-Z][A-Z_]*)[ \t]*)?(?:,[ \t]*[a-zA-Z_]\w*[ \t]*=[ \t]*[^,= \t][^,=]*)*$/u;
// MyBatis 3.5.19 resolves the colon type with case-sensitive JdbcType.valueOf.
const myBatisJdbcTypes = new Set([
  "ARRAY", "BIGINT", "BINARY", "BIT", "BLOB", "BOOLEAN",
  "CHAR", "CLOB", "CURSOR", "DATALINK", "DATE", "DATETIMEOFFSET",
  "DECIMAL", "DISTINCT", "DOUBLE", "FLOAT", "INTEGER", "JAVA_OBJECT",
  "LONGNVARCHAR", "LONGVARBINARY", "LONGVARCHAR", "NCHAR", "NCLOB", "NULL",
  "NUMERIC", "NVARCHAR", "OTHER", "REAL", "REF", "ROWID",
  "SMALLINT", "SQLXML", "STRUCT", "TIME", "TIMESTAMP", "TIMESTAMP_WITH_TIMEZONE",
  "TIME_WITH_TIMEZONE", "TINYINT", "UNDEFINED", "VARBINARY", "VARCHAR",
]);
const simpleName = /^[a-z_][a-z0-9_]*$/i;
const myBatisName = /^[a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)*$/i;
const logName = /^[1-9][0-9]*$/;
const prefixes = { mybatis: "#", jpa: ":", dapper: "@", log: "$" };
const lineBody = /[^\r\n]*/y;

function matchAt(pattern: RegExp, sql: string, index: number) {
  pattern.lastIndex = index;
  return pattern.exec(sql)?.[0];
}

function isMySqlMyBatisProperty(name: string) {
  const expression = myBatisPropertyWithOptions.exec(name.trim());
  if (!expression) {
    return false;
  }
  const [, jdbcType] = expression;
  return jdbcType === undefined || myBatisJdbcTypes.has(jdbcType);
}

function skipQuoted(sql: string, start: number, backslashEscapes: boolean) {
  const quote = sql[start];
  let index = start + 1;
  while (index < sql.length) {
    if (backslashEscapes && sql[index] === "\\") {
      index += 2;
    } else if (sql[index] !== quote) {
      index++;
    } else if (sql[index + 1] === quote) {
      index += 2;
    } else {
      return index + 1;
    }
  }
  return sql.length;
}

function skipBlockComment(sql: string, start: number, nested: boolean) {
  let depth = 1;
  let index = start + 2;
  while (index < sql.length && depth > 0) {
    if (sql.startsWith("*/", index)) {
      depth--;
      index += 2;
    } else if (nested && sql.startsWith("/*", index)) {
      depth++;
      index += 2;
    } else {
      index++;
    }
  }
  return index;
}

export function scanParameters(sql: string, pattern: ParameterPattern, dbType: DbType) {
  const occurrences: ParameterOccurrence[] = [];
  const mysql = dbType === "mysql";
  const prefix = prefixes[pattern];

  let index = 0;
  while (index < sql.length) {
    const char = sql[index];
    const previous = sql[index - 1];
    const next = sql[index + 1];

    // Only a same-line MyBatis property expression can take precedence over a MySQL # comment.
    if (pattern === "mybatis" && (char === "#" || char === "$") && next === "{") {
      const mysqlHash = mysql && char === "#";
      const name = matchAt(mysqlHash ? mysqlMyBatisBody : myBatisBody, sql, index + 2);
      if (name !== undefined && (!mysqlHash || isMySqlMyBatisProperty(name))) {
        const end = index + name.length + 3;
        if (char === "#") {
          occurrences.push({ name, start: index, end, extractable: myBatisName.test(name) });
        }
        index = end;
        continue;
      }
    }

    const dashComment = char === "-" && next === "-"
      && (!mysql || /[\x00-\x20\x7f]/.test(sql[index + 2] ?? ""));
    if (dashComment || (mysql && char === "#")) {
      const body = matchAt(lineBody, sql, index);
      index += body?.length ?? 1;
      continue;
    }
    if (char === "/" && next === "*") {
      index = skipBlockComment(sql, index, !mysql);
      continue;
    }
    if (char === "'" || char === '"' || (mysql && char === "`")) {
      const escapeString = char === "'" && /[Ee]/.test(previous ?? "")
        && matchAt(identifierBefore, sql, index - 1) === undefined;
      index = skipQuoted(sql, index, mysql ? char !== "`" : escapeString);
      continue;
    }

    if (char === "$" && !mysql && matchAt(identifierBefore, sql, index) === undefined) {
      const delimiter = matchAt(dollarQuote, sql, index);
      if (delimiter !== undefined) {
        const close = sql.indexOf(delimiter, index + delimiter.length);
        index = close === -1 ? sql.length : close + delimiter.length;
        continue;
      }
    }

    if (char === prefix && pattern !== "mybatis"
      && matchAt(identifierBefore, sql, index) === undefined
      && previous !== prefix && !(pattern === "dapper" && previous === "<")) {
      const name = matchAt(identifier, sql, index + 1);
      if (name !== undefined && (pattern !== "log" || logName.test(name))) {
        const end = index + name.length + 1;
        occurrences.push({ name, start: index, end, extractable: pattern === "log" || simpleName.test(name) });
        index = end;
        continue;
      }
    }
    index++;
  }
  return occurrences;
}

export function addExtractedParameters(parameters: Parameter[], occurrences: ParameterOccurrence[]) {
  const names = new Set(occurrences.filter(({ extractable }) => extractable).map(({ name }) => name));
  const existing = new Set(parameters.map(({ name }) => name));
  const additions = [...names].filter((name) => !existing.has(name)).map((name) => ({ name, value: "" }));
  if (additions.length === 0) {
    return { parameters, added: 0, found: names.size > 0 };
  }

  let next = 0;
  const filled = parameters.map((parameter) => {
    if (parameter.name === "" && parameter.value === "" && next < additions.length) {
      return additions[next++];
    }
    return parameter;
  });
  return { parameters: [...filled, ...additions.slice(next)], added: additions.length, found: true };
}

export function replaceParameters(sql: string, occurrences: ParameterOccurrence[], parameters: Parameter[]) {
  const values = new Map<string, string>();
  for (const { name, value } of parameters) {
    if (name !== "" && value !== "" && !values.has(name)) {
      values.set(name, value);
    }
  }

  const parts: string[] = [];
  let lastEnd = 0;
  for (const { name, start, end } of occurrences) {
    const value = values.get(name);
    if (value !== undefined) {
      parts.push(sql.slice(lastEnd, start), value);
      lastEnd = end;
    }
  }
  parts.push(sql.slice(lastEnd));
  return parts.join("");
}
