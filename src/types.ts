export type DbType = "postgres" | "mysql";

export type ConnectInfo = {
  dbType: DbType,
  url: string,
  db: string,
  user: string,
  password: string,
};

export type Parameter = {
  name: string,
  value: string,
};

export type ParameterPattern = "mybatis" | "jpa" | "dapper" | "log";

export type Column = {
  ordinal: number,
  name: string,
  typeName: string,
};

export type Cell =
  | { kind: "value", value: string }
  | { kind: "null" }
  | { kind: "unavailable" };

export type ResultRows = {
  columns: Column[],
  rows: Cell[][],
};

export type QueryResult = ResultRows & {
  dbType: DbType,
  additionalRowGroups?: ResultRows[],
};

export type StatementWindowData = [ParameterPattern, Parameter[], string[], QueryResult];

