use std::net::UdpSocket;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use tauri::AppHandle;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::broadcast;
use tokio_tungstenite::tungstenite::Message;

pub const COMPANION_PORT: u16 = 1421;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionInfo {
    pub url: String,
    pub port: u16,
    pub clients: usize,
}

#[derive(Clone)]
pub struct CompanionHub {
    tx: broadcast::Sender<Arc<String>>,
    client_count: Arc<AtomicUsize>,
    last_theme: Arc<Mutex<Option<String>>>,
    last_origin: Arc<Mutex<Option<String>>>,
    last_lyric_origin: Arc<Mutex<Option<String>>>,
}

struct ClientGuard(Arc<AtomicUsize>);

impl Drop for ClientGuard {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::Relaxed);
    }
}

fn detect_lan_ipv4() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                let ip = addr.ip();
                if ip.is_ipv4() && !ip.is_loopback() {
                    return ip.to_string();
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

fn mime_for_path(rel_path: &str) -> &'static str {
    let lower = rel_path.to_ascii_lowercase();
    if lower.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if lower.ends_with(".js") || lower.ends_with(".mjs") {
        "application/javascript; charset=utf-8"
    } else if lower.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if lower.ends_with(".webmanifest") {
        "application/manifest+json; charset=utf-8"
    } else if lower.ends_with(".json") {
        "application/json; charset=utf-8"
    } else if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".ico") {
        "image/x-icon"
    } else if lower.ends_with(".ttf") {
        "font/ttf"
    } else if lower.ends_with(".otf") {
        "font/otf"
    } else if lower.ends_with(".woff2") {
        "font/woff2"
    } else {
        "application/octet-stream"
    }
}

fn resolve_asset_bytes(app_handle: &AppHandle, rel_path: &str) -> Option<Vec<u8>> {
    if let Some(asset) = app_handle.asset_resolver().get(rel_path.to_string()) {
        return Some(asset.bytes);
    }
    // Fallback to built dist/ on disk during local `tauri dev` runs
    for root in ["dist", "../dist"] {
        let candidate = Path::new(root).join(rel_path);
        if candidate.is_file() {
            if let Ok(bytes) = std::fs::read(candidate) {
                return Some(bytes);
            }
        }
    }
    None
}

fn is_websocket_upgrade(header_text: &str) -> bool {
    header_text
        .lines()
        .any(|line| {
            let lower = line.to_ascii_lowercase();
            lower.starts_with("upgrade:") && lower.contains("websocket")
        })
}

fn extract_request_path(header_text: &str) -> Option<String> {
    let first_line = header_text.lines().next()?;
    let mut parts = first_line.split_whitespace();
    let method = parts.next()?;
    if method != "GET" && method != "HEAD" {
        return None;
    }
    let raw_target = parts.next()?;
    let without_query = raw_target.split('?').next().unwrap_or("/");
    let trimmed = without_query.trim_start_matches('/');
    if trimmed.contains("..") || trimmed.contains('\\') || trimmed.contains('\0') {
        return None;
    }
    if trimmed.is_empty() || trimmed.ends_with('/') {
        Some("index.html".to_string())
    } else {
        Some(trimmed.to_string())
    }
}

async fn handle_http_request(mut stream: TcpStream, app_handle: AppHandle) {
    let mut buf = [0u8; 4096];
    let n = match stream.read(&mut buf).await {
        Ok(n) if n > 0 => n,
        _ => return,
    };
    let req_text = String::from_utf8_lossy(&buf[..n]);
    let Some(rel_path) = extract_request_path(&req_text) else {
        let resp = "HTTP/1.1 400 Bad Request\r\nContent-Length: 11\r\nConnection: close\r\n\r\nBad Request";
        let _ = stream.write_all(resp.as_bytes()).await;
        return;
    };

    if let Some(bytes) = resolve_asset_bytes(&app_handle, &rel_path) {
        let mime = mime_for_path(&rel_path);
        let head = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
            bytes.len()
        );
        let _ = stream.write_all(head.as_bytes()).await;
        let _ = stream.write_all(&bytes).await;
    } else {
        let resp = "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot Found";
        let _ = stream.write_all(resp.as_bytes()).await;
    }
}

async fn handle_ws_connection(stream: TcpStream, hub: CompanionHub) {
    let Ok(ws_stream) = tokio_tungstenite::accept_async(stream).await else {
        return;
    };
    hub.client_count.fetch_add(1, Ordering::Relaxed);
    let _guard = ClientGuard(Arc::clone(&hub.client_count));

    let (mut sink, mut source) = ws_stream.split();
    let mut rx = hub.tx.subscribe();

    // Replay latest cached theme/origin state immediately on connect
    let initial_msgs: Vec<String> = [
        hub.last_theme.lock().ok().and_then(|g| g.clone()),
        hub.last_origin.lock().ok().and_then(|g| g.clone()),
        hub.last_lyric_origin.lock().ok().and_then(|g| g.clone()),
    ]
    .into_iter()
    .flatten()
    .collect();

    for msg in initial_msgs {
        if sink.send(Message::Text(msg)).await.is_err() {
            return;
        }
    }

    loop {
        tokio::select! {
            recv = rx.recv() => {
                match recv {
                    Ok(payload) => {
                        if sink.send(Message::Text((*payload).clone())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
            incoming = source.next() => {
                match incoming {
                    Some(Ok(Message::Ping(data))) => {
                        if sink.send(Message::Pong(data)).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                    Some(Ok(_)) => {}
                }
            }
        }
    }
}

impl CompanionHub {
    pub fn new() -> Self {
        let (tx, _) = broadcast::channel(32);
        Self {
            tx,
            client_count: Arc::new(AtomicUsize::new(0)),
            last_theme: Arc::new(Mutex::new(None)),
            last_origin: Arc::new(Mutex::new(None)),
            last_lyric_origin: Arc::new(Mutex::new(None)),
        }
    }

    pub fn info(&self) -> CompanionInfo {
        let ip = detect_lan_ipv4();
        CompanionInfo {
            url: format!("http://{ip}:{COMPANION_PORT}"),
            port: COMPANION_PORT,
            clients: self.client_count.load(Ordering::Relaxed),
        }
    }

    pub fn broadcast_tick<F: Serialize, B: Serialize>(&self, frame: &F, bands: &B) {
        if self.client_count.load(Ordering::Relaxed) == 0 {
            return;
        }
        #[derive(Serialize)]
        struct TickEnvelope<'a, F: Serialize, B: Serialize> {
            #[serde(rename = "type")]
            kind: &'static str,
            frame: &'a F,
            bands: &'a B,
        }
        if let Ok(json) = serde_json::to_string(&TickEnvelope {
            kind: "tick",
            frame,
            bands,
        }) {
            let _ = self.tx.send(Arc::new(json));
        }
    }

    pub fn broadcast_theme<T: Serialize>(&self, theme: &T) {
        #[derive(Serialize)]
        struct Envelope<'a, T: Serialize> {
            #[serde(rename = "type")]
            kind: &'static str,
            payload: &'a T,
        }
        if let Ok(json) = serde_json::to_string(&Envelope {
            kind: "theme-profile",
            payload: theme,
        }) {
            if let Ok(mut g) = self.last_theme.lock() {
                *g = Some(json.clone());
            }
            if self.client_count.load(Ordering::Relaxed) > 0 {
                let _ = self.tx.send(Arc::new(json));
            }
        }
    }

    pub fn broadcast_origin<O: Serialize>(&self, origin: &O) {
        #[derive(Serialize)]
        struct Envelope<'a, O: Serialize> {
            #[serde(rename = "type")]
            kind: &'static str,
            payload: &'a O,
        }
        if let Ok(json) = serde_json::to_string(&Envelope {
            kind: "theme-origin",
            payload: origin,
        }) {
            if let Ok(mut g) = self.last_origin.lock() {
                *g = Some(json.clone());
            }
            if self.client_count.load(Ordering::Relaxed) > 0 {
                let _ = self.tx.send(Arc::new(json));
            }
        }
    }

    pub fn broadcast_lyric_origin(&self, is_youtube_transcript: bool) {
        let json = serde_json::json!({
            "type": "lyric-origin",
            "payload": { "isYoutubeTranscript": is_youtube_transcript }
        })
        .to_string();
        if let Ok(mut g) = self.last_lyric_origin.lock() {
            *g = Some(json.clone());
        }
        if self.client_count.load(Ordering::Relaxed) > 0 {
            let _ = self.tx.send(Arc::new(json));
        }
    }

    pub fn start(&self, app_handle: AppHandle) {
        let hub = self.clone();
        tauri::async_runtime::spawn(async move {
            let addr = format!("0.0.0.0:{COMPANION_PORT}");
            let listener = match TcpListener::bind(&addr).await {
                Ok(l) => {
                    let info = hub.info();
                    eprintln!("[companion] listening on {} (bind {addr})", info.url);
                    l
                }
                Err(e) => {
                    eprintln!("[companion] failed to bind {addr}: {e}");
                    return;
                }
            };

            loop {
                let Ok((stream, _peer)) = listener.accept().await else {
                    continue;
                };
                let hub_c = hub.clone();
                let handle_c = app_handle.clone();
                tauri::async_runtime::spawn(async move {
                    let mut peek_buf = [0u8; 2048];
                    let n = match stream.peek(&mut peek_buf).await {
                        Ok(n) if n > 0 => n,
                        _ => return,
                    };
                    let header_text = String::from_utf8_lossy(&peek_buf[..n]);
                    if is_websocket_upgrade(&header_text) {
                        handle_ws_connection(stream, hub_c).await;
                    } else {
                        handle_http_request(stream, handle_c).await;
                    }
                });
            }
        });
    }
}
