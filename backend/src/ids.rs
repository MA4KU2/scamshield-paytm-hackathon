use rand::RngCore;
use std::time::{SystemTime, UNIX_EPOCH};

const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

fn encode_b32(mut value: u128, length: usize) -> String {
    let mut out = vec![b'0'; length];
    for i in (0..length).rev() {
        out[i] = ALPHABET[(value & 31) as usize];
        value >>= 5;
    }
    String::from_utf8(out).unwrap_or_default()
}

pub fn ulid() -> String {
    let ts_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let mut bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut bytes[6..]);
    let rnd = u128::from_be_bytes(bytes);
    format!("{}{}", encode_b32(ts_ms, 10), encode_b32(rnd, 16))
}

pub fn txn_id() -> String {
    format!("t_{}", ulid())
}

pub fn complaint_id() -> String {
    format!("c_{}", ulid())
}
