//! 本机托管（local host）：免 Docker 的便携 Postgres/Redis/MinIO + 内置 relay 一键启动。
//!
//! 组件二进制首次托管时下载到 `dirs::data_dir()/Buzz/runtimes/`（复用 managed_node 先例），
//! 数据落在 `dirs::data_local_dir()/Buzz/host/`（非漫游，避免 GB 级数据随 profile 同步）。

pub(crate) mod commands;
pub(crate) mod download;
mod firewall;
mod invite;
mod keys;
mod lan_ip;
mod manifest;
mod minio;
mod postgres;
mod redis;
mod relay;
pub(crate) mod supervisor;

pub use supervisor::LocalHostState;
