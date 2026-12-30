import { ConnectInfo, Parameter, ParameterPattern, QueryResult } from "../types";

export interface Service {
  connect(connectInfo: ConnectInfo): Promise<void>;
  close(): Promise<void>;
  query(query: string): Promise<QueryResult>;
  findSelectStatement(query: string): Promise<[string[], string[]]>;
  openNewStatementWindow(parameterPattern: ParameterPattern, parameters: Parameter[], selectStatements: string[], queryResult: QueryResult): Promise<void>;
}

