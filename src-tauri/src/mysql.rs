use std::sync::Arc;

use sqlx::mysql::MySqlPoolOptions;
use sqlx::types::chrono::NaiveDate;
use sqlx::types::BigDecimal;
use sqlx::Column;
use sqlx::Error;
use sqlx::MySql;
use sqlx::Pool;
use sqlx::Row;
use sqlx::{error::UnexpectedNullError, Decode, TypeInfo, ValueRef};

use tokio::sync::Mutex;

use crate::model::{Cell, Column as ResultColumn, QueryRows};

pub async fn create_mysql_connection_pool(
    url: String,
    db: String,
    user: String,
    password: String,
) -> Result<Pool<MySql>, String> {
    let database_url = format!("mysql://{}:{}@{}/{}", user, password, url, db);

    let result = MySqlPoolOptions::new()
        .max_connections(1)
        .connect(&database_url)
        .await;

    let result = match result {
        Ok(r) => r,
        Err(e) => return Err(e.to_string()),
    };

    Ok(result)
}

pub async fn close_mysql_connection_pool(
    pool: Arc<Mutex<Option<Pool<MySql>>>>,
) -> Result<(), String> {
    let pool = pool.lock().await;
    pool.clone().unwrap().close().await;
    drop(pool);

    Ok(())
}

pub async fn query_to_mysql(
    pool: &Arc<Mutex<Option<Pool<MySql>>>>,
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
                        // SQLx also reports binary zero dates as null. The byte decoder
                        // returns UnexpectedNullError only when the value is absent.
                        return match <&[u8] as Decode<'_, MySql>>::decode(raw) {
                            Err(error) if error.is::<UnexpectedNullError>() => Cell::Null,
                            _ => Cell::Unavailable,
                        };
                    }
                    match column.type_info().name() {
                        "FLOAT" => Cell::from_decoded(row.try_get::<f32, _>(index)),
                        "DOUBLE" => Cell::from_decoded(row.try_get::<f64, _>(index)),
                        "DECIMAL" => Cell::from_decoded(row.try_get::<BigDecimal, _>(index)),
                        // MySQL BOOLEAN is TINYINT(1) and can hold values other than 0 and 1.
                        "BOOLEAN" => Cell::from_decoded(
                            row.try_get::<i8, _>(index)
                                .map(i16::from)
                                .or_else(|_| row.try_get::<u8, _>(index).map(i16::from)),
                        ),
                        "TINYINT" => Cell::from_decoded(row.try_get::<i8, _>(index)),
                        "SMALLINT" => Cell::from_decoded(row.try_get::<i16, _>(index)),
                        "INT" | "MEDIUMINT" => Cell::from_decoded(row.try_get::<i32, _>(index)),
                        "BIGINT" => Cell::from_decoded(row.try_get::<i64, _>(index)),
                        "TINYINT UNSIGNED" => Cell::from_decoded(row.try_get::<u8, _>(index)),
                        "SMALLINT UNSIGNED" => Cell::from_decoded(row.try_get::<u16, _>(index)),
                        "INT UNSIGNED" | "MEDIUMINT UNSIGNED" => {
                            Cell::from_decoded(row.try_get::<u32, _>(index))
                        }
                        "BIGINT UNSIGNED" => Cell::from_decoded(row.try_get::<u64, _>(index)),
                        "CHAR" | "VARCHAR" | "TINYTEXT" | "TEXT" | "MEDIUMTEXT" | "LONGTEXT" => {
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
