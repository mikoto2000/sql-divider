import { useEffect, useState } from "react";
import { Statements } from "../components/Statements";
import { Service } from "../services/Service";
import { TauriService } from "../services/TauriService";
import { emit, emitTo } from "@tauri-apps/api/event";
import { StatementWindowData } from "../types";
import { SELECT_RUN_EVENT } from "../resultComparison";
import { QueryResultView } from "../components/QueryResultView";
import { CssBaseline, Divider, ThemeProvider, Typography } from "@mui/material";

import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { createStore } from "@tauri-apps/plugin-store";

import { theme } from "../theme";

export function StatementPage() {
  const service: Service = new TauriService();

  const [currentDisplayMode, setCurrentDisplayMode] = useState<"light" | "dark">("light");
  const [data, setData] = useState<StatementWindowData>();
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");

  useEffect(() => {
    let active = true;
    const current = getCurrentWebviewWindow();
    const subscription = current.listen<StatementWindowData>("data", ({ payload }) => {
      if (active) setData(payload);
    });
    void subscription.then(async () => {
      if (active) await emit(`ready-${current.label}`);
    }).catch((error) => {
      if (active) setError(`実行結果を受信できません。 ${String(error)}`);
    });

    void createStore("store.dat").then((store) => store.get<"light" | "dark">("displayMode"))
      .then((mode) => { if (active && mode) setCurrentDisplayMode(mode); })
      .catch(console.error);
    return () => {
      active = false;
      void subscription.then((unlisten) => unlisten()).catch(console.error);
    };
  }, []);

  return (
    <ThemeProvider theme={theme(currentDisplayMode)}>
      <CssBaseline />
      {data && (
        <Statements
          service={service}
          show={true}
          parameterPattern={data[0]}
          parameters={data[1]}
          withStatements={[]}
          selectStatements={data[2]}
          onRun={(run) => {
            setHistoryError("");
            void emitTo("main", SELECT_RUN_EVENT, run).catch((error) => {
              setHistoryError(`メイン画面に実行履歴を送信できません。 ${String(error)}`);
            });
          }}
          onError={setError}
        />
      )}
      {error && <Typography color="error">{error}</Typography>}
      {historyError && <Typography color="error">{historyError}</Typography>}
      <Divider sx={{ marginTop: "1em" }} />
      <QueryResultView result={data?.[3] ?? null} />
    </ThemeProvider>
  )
}
