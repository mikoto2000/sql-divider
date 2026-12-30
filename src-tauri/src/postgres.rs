use std::sync::Arc;

use sqlx::types::chrono::NaiveDate;
use sqlx::types::BigDecimal;
use sqlx::Column;
use sqlx::Error;
use sqlx::Row;
use sqlx::{postgres::PgPoolOptions, Pool, Postgres};
use sqlx::{TypeInfo, ValueRef};

use tokio::sync::Mutex;

use crate::model::{Cell, Column as ResultColumn, QueryRows};

pub async fn create_postgres_connection_pool(
    url: String,
    db: String,
    user: String,
    password: String,
) -> Result<Pool<Postgres>, String> {
    let database_url = format!("postgres://{}:{}@{}/{}", user, password, url, db);

    let result = PgPoolOptions::new()
        .max_connections(1)
        .connect(&database_url)
        .await;

    let result = match result {
        Ok(r) => r,
        Err(e) => return Err(e.to_string()),
    };

    Ok(result)
}

pub async fn close_postgres_connection_pool(
    pool: Arc<Mutex<Option<Pool<Postgres>>>>,
) -> Result<(), String> {
    let pool = pool.lock().await;
    pool.clone().unwrap().close().await;
    drop(pool);

    Ok(())
}

pub async fn query_to_postgres(
    pool: &Arc<Mutex<Option<Pool<Postgres>>>>,
    query: String,
) -> Result<QueryRows, Error> {
    let pool = pool.lock().await.clone().ok_or(Error::PoolClosed)?;
    let query_result = sqlx::query(&query).fetch_all(&pool).await?;
    let columns = query_result.first().map_or_else(Vec::new, |row| {
        row.columns().iter().map(ResultColumn::from_sqlx).collect()
    });
    let rows = query_result
        .iter()
        .map(|row| {
            row.columns()
                .iter()
                .map(|column| {
                    let index = column.ordinal();
                    let Ok(raw) = row.try_get_raw(index) else {
                        return Cell::Unavailable;
                    };
                    if raw.is_null() {
                        return Cell::Null;
                    }
                    match column.type_info().name() {
                        "FLOAT4" => Cell::from_decoded(row.try_get::<f32, _>(index)),
                        "FLOAT8" => Cell::from_decoded(row.try_get::<f64, _>(index)),
                        "NUMERIC" => Cell::from_decoded(row.try_get::<BigDecimal, _>(index)),
                        "BOOL" => Cell::from_decoded(row.try_get::<bool, _>(index)),
                        "INT1" => Cell::from_decoded(row.try_get::<i8, _>(index)),
                        "INT2" => Cell::from_decoded(row.try_get::<i16, _>(index)),
                        "INT4" => Cell::from_decoded(row.try_get::<i32, _>(index)),
                        "INT8" => Cell::from_decoded(row.try_get::<i64, _>(index)),
                        "CHAR" | "VARCHAR" | "TEXT" | "BPCHAR" => {
                            Cell::from_decoded(row.try_get::<String, _>(index))
                        }
                        "DATE" => Cell::from_decoded(row.try_get::<NaiveDate, _>(index)),
                        _ => Cell::Unavailable,
                    }
                })
                .collect()
        })
        .collect();
    Ok((columns, rows))
}
