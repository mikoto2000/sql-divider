import { Divider, Link, Stack, Typography } from "@mui/material";
import { Service } from "../services/Service";
import { Parameter, ParameterPattern, QueryResult } from "../types";
import { savedResult, SelectRun } from "../resultComparison";

type StatementsProps = {
  service: Service,
  show: boolean,
  parameterPattern: ParameterPattern,
  parameters: Parameter[],
  withStatements: string[],
  selectStatements: string[],
  onRun: (run: SelectRun) => void,
  onError: (error: string) => void,
};

export const Statements: React.FC<StatementsProps> = ({
  service,
  show,
  parameterPattern,
  parameters,
  withStatements,
  selectStatements,
  onRun,
  onError,
}) => {


  return (
    <>
      <Typography>Select statements:</Typography>
      {
        show ?
          <>
            <Stack spacing={2}>
              {
                selectStatements.map((sql, i) => {
                  return <Link component="button" type="button" key={i} sx={{ textAlign: "left" }} onClick={async () => {
                    onError("");
                    const id = crypto.randomUUID();
                    const query = withStatements.length > 0 ? `${withStatements} ${sql}` : sql;
                    let result: QueryResult;
                    try {
                      result = await service.query(query);
                    } catch (e) {
                      const error = String(e);
                      onRun({ id, completedAt: Date.now(), sql: query, status: "failure", error });
                      onError(error);
                      return;
                    }
                    onRun(savedResult({ id, completedAt: Date.now(), sql: query }, result));
                    try {
                      await service.openNewStatementWindow(parameterPattern, parameters, [sql], result);
                    } catch (e) {
                      onError(`個別ウィンドウを表示できませんでした。 ${String(e)}`);
                    }
                  }}>{sql}</Link>
                })}
            </Stack>
            <Divider />
          </>
          :
          <>結果無し</>
      }
    </>
  )
}
