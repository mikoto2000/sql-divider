use std::sync::atomic::{AtomicU64, Ordering};

use tauri::webview::WebviewWindowBuilder;
use tauri::{AppHandle, Emitter, Listener, State};

use crate::{
    model::{Parameter, QueryResult},
    mysql, postgres, sql_parser, AppState,
};

#[tauri::command]
pub async fn connect_command(
    state: State<'_, AppState>,
    db_type: String,
    url: String,
    db: String,
    user: String,
    password: String,
) -> Result<(), String> {
    println!("connect_command!");

    if db_type == String::from("postgres") {
        let pool = postgres::create_postgres_connection_pool(url, db, user, password).await?;

        *state.db_type.lock().await = Some(String::from("postgres"));
        *state.pg_pool.lock().await = Some(pool);
    } else if db_type == String::from("mysql") {
        let pool = mysql::create_mysql_connection_pool(url, db, user, password).await?;

        *state.db_type.lock().await = Some(String::from("mysql"));
        *state.mysql_pool.lock().await = Some(pool);
    } else {
        return Err(String::from("Unknown db_type."));
    }

    Ok(())
}

#[tauri::command]
pub async fn close_command(state: State<'_, AppState>) -> Result<(), String> {
    println!("close_command!");
    let state = state.clone();
    let db_type = state.db_type.lock().await.clone();

    if let Some(db_type) = &db_type {
        if db_type == &String::from("postgres") {
            let pool = state.pg_pool.clone();

            postgres::close_postgres_connection_pool(pool).await?;

            *state.pg_pool.lock().await = None;
        } else if db_type == &String::from("mysql") {
            let pool = state.mysql_pool.clone();

            mysql::close_mysql_connection_pool(pool).await?;

            *state.mysql_pool.lock().await = None;
        } else {
            return Err(String::from("Unknown db_type."));
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn query_command(
    state: State<'_, AppState>,
    query: String,
) -> Result<QueryResult, String> {
    println!("query_command!");
    let state = state.clone();
    let db_type = state.db_type.lock().await.clone();

    let (db_type, result) = match db_type.as_deref() {
        Some("postgres") => (
            "postgres",
            postgres::query_to_postgres(&state.pg_pool, query).await,
        ),
        Some("mysql") => (
            "mysql",
            mysql::query_to_mysql(&state.mysql_pool, query).await,
        ),
        _ => return Err(String::from("Unknown database type")),
    };
    let (columns, rows) = result.map_err(|error| error.to_string())?;
    Ok(QueryResult {
        db_type: db_type.into(),
        columns,
        rows,
    })
}

#[tauri::command]
pub async fn find_select_statement_command(
    state: State<'_, AppState>,
    query: String,
) -> Result<(Vec<String>, Vec<String>), String> {
    println!("find_select_statement_command!");

    let state = state.clone();
    let db_type = state.db_type.lock().await.clone();

    let select_statements = if db_type == Some(String::from("postgres")) {
        sql_parser::find_postgres_select_statement(&query).await
    } else if db_type == Some(String::from("mysql")) {
        sql_parser::find_mysql_select_statement(&query).await
    } else {
        return Err(String::from("Unknown db_type."));
    };

    let result = match select_statements {
        Ok(r) => r,
        Err(e) => return Err(e.to_string()),
    };

    Ok(result)
}

#[tauri::command]
pub async fn open_new_statement_window_command(
    app: AppHandle,
    parameter_pattern: String,
    parameters: Vec<Parameter>,
    select_statements: Vec<String>,
    query_result: QueryResult,
) -> Result<(), String> {
    println!("open_new_statement_window_command!");

    static NEXT_WINDOW: AtomicU64 = AtomicU64::new(0);
    let title = select_statements
        .first()
        .ok_or("SELECT statement is missing")?
        .clone();
    let window_label = format!("select_{}", NEXT_WINDOW.fetch_add(1, Ordering::Relaxed));
    let ready = format!("ready-{window_label}");

    // Register before building the webview so its first ready event cannot be lost.
    let recipient = window_label.clone();
    let emitter = app.clone();
    let listener = app.once(ready, move |_| {
        if let Err(error) = emitter.emit_to(
            recipient,
            "data",
            (
                parameter_pattern,
                parameters,
                select_statements,
                query_result,
            ),
        ) {
            eprintln!("Statement window data: {error}");
        }
    });

    let builder = WebviewWindowBuilder::new(
        &app,
        &window_label,
        tauri::WebviewUrl::App("statement.html".into()),
    );

    let new_webview = builder.title(title).build().map_err(|error| {
        app.unlisten(listener);
        error.to_string()
    })?;
    new_webview.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            app.unlisten(listener);
        }
    });

    Ok(())
}
