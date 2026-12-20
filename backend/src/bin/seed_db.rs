use scamshield_backend::config::Config;
use scamshield_backend::db;

fn main() {
    let cfg = Config::from_env();
    match db::seed_database(&cfg.db_path, true) {
        Ok(flagged) => {
            println!("seeded {}", cfg.db_path.display());
            println!("  users: 3 demo + 20 reporters");
            println!("  mule accounts: {}", flagged.join(", "));
        }
        Err(err) => {
            eprintln!("seed_db failed: {err}");
            std::process::exit(1);
        }
    }
}
