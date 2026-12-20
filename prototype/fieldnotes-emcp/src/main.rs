mod git;
use emcp::{AppBuilder, AppIdentity, Marketplace};
use std::process::ExitCode;

fn main() -> ExitCode {
    let mut market =
        Marketplace::from_directory(concat!(env!("CARGO_MANIFEST_DIR"), "/../reference-plugins"));
    if let Ok(origin) = std::env::var("FIELDNOTES_MARKETPLACE_ORIGIN") {
        market = market.public_origin(origin);
    }

    let app = AppBuilder::new(AppIdentity {
        name: "fieldnotes-local",
        version: env!("CARGO_PKG_VERSION"),
        env_prefix: "FIELDNOTES_MARKET",
        config_file: concat!(env!("CARGO_MANIFEST_DIR"), "/market.yaml"),
        data_dir: concat!(env!("CARGO_MANIFEST_DIR"), "/target/data"),
    })
    .marketplace(market)
    .http_router(|ctx| git::router(&ctx.config().framework.server.rest.bind))
    .build()
    .expect("valid Fieldnotes marketplace");
    emcp::run(app)
}
