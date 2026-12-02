use std::{
    net::Ipv4Addr,
    sync::{Arc, Mutex, MutexGuard, OnceLock},
    time::Duration,
};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use reqwest::{redirect::Policy, Client, Response, StatusCode, Url};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::{watch, Semaphore},
    time::timeout,
};

const AUTH_URL: &str = "https://openrouter.ai/auth";
const EXCHANGE_URL: &str = "https://openrouter.ai/api/v1/auth/keys";
const COMPLETIONS_URL: &str = "https://openrouter.ai/api/v1/chat/completions";
const MODEL: &str = "openrouter/free";
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(120);
const CALLBACK_IO_TIMEOUT: Duration = Duration::from_secs(2);
const MAX_CALLBACK_BYTES: usize = 16 * 1024;
const MAX_RESPONSE_BYTES: usize = 128 * 1024;
const MAX_PROMPT_CHARS: usize = 4_000;

#[derive(Default)]
pub(crate) struct AiState {
    inner: Mutex<SessionState>,
    client: OnceLock<Result<Client, String>>,
}

#[derive(Default)]
struct SessionState {
    pending: Option<PendingSignIn>,
    session: Option<Arc<Session>>,
}

struct PendingSignIn {
    id: String,
    cancel: watch::Sender<bool>,
}

struct Session {
    key: String,
    cancel: watch::Sender<bool>,
    request_slot: Semaphore,
}

impl Session {
    fn new(key: String) -> Self {
        Self {
            key,
            cancel: watch::channel(false).0,
            request_slot: Semaphore::new(1),
        }
    }
}

impl SessionState {
    fn status(&self) -> AiStatus {
        AiStatus {
            connected: self.session.is_some(),
        }
    }

    fn cancel_sign_in(&mut self) {
        if let Some(pending) = self.pending.take() {
            pending.cancel.send_replace(true);
        }
    }

    fn disconnect(&mut self) {
        if let Some(session) = self.session.take() {
            session.cancel.send_replace(true);
        }
    }
}

impl AiState {
    fn lock(&self) -> Result<MutexGuard<'_, SessionState>, String> {
        self.inner
            .lock()
            .map_err(|_| "Не удалось обновить состояние ИИ. Перезапусти редактор.".into())
    }

    fn client(&self) -> Result<&Client, String> {
        self.client
            .get_or_init(|| {
                Client::builder()
                    .https_only(true)
                    .redirect(Policy::none())
                    .connect_timeout(Duration::from_secs(8))
                    .timeout(Duration::from_secs(30))
                    .build()
                    .map_err(|_| "Не удалось настроить соединение с OpenRouter.".into())
            })
            .as_ref()
            .map_err(Clone::clone)
    }
}

#[derive(Serialize)]
pub(crate) struct AiStatus {
    connected: bool,
}

#[tauri::command]
pub(crate) fn ai_status(state: State<'_, AiState>) -> Result<AiStatus, String> {
    Ok(state.lock()?.status())
}

#[tauri::command]
pub(crate) fn ai_cancel_sign_in(state: State<'_, AiState>) -> Result<AiStatus, String> {
    let mut inner = state.lock()?;
    inner.cancel_sign_in();
    Ok(inner.status())
}

#[tauri::command]
pub(crate) fn ai_sign_out(state: State<'_, AiState>) -> Result<AiStatus, String> {
    let mut inner = state.lock()?;
    inner.cancel_sign_in();
    inner.disconnect();
    Ok(inner.status())
}

#[tauri::command]
pub(crate) async fn ai_sign_in(
    app: AppHandle,
    state: State<'_, AiState>,
) -> Result<AiStatus, String> {
    let id = random_token()?;
    let verifier = random_token()?;
    let mut cancelled = {
        let mut inner = state.lock()?;
        if inner.session.is_some() {
            return Ok(inner.status());
        }
        if inner.pending.is_some() {
            return Err("Вход уже запущен. Проверь открывшееся окно браузера.".into());
        }
        let (cancel, receiver) = watch::channel(false);
        inner.pending = Some(PendingSignIn {
            id: id.clone(),
            cancel,
        });
        receiver
    };

    let result = tokio::select! {
        biased;
        _ = cancelled.changed() => Ok(None),
        result = timeout(SIGN_IN_TIMEOUT, sign_in(&app, &state, &id, &verifier)) => {
            match result {
                Ok(result) => result.map(Some),
                Err(_) => Err("Время ожидания истекло. Нажми «Войти» и подтверди вход в браузере.".into()),
            }
        }
    };

    let mut inner = state.lock()?;
    if !inner
        .pending
        .as_ref()
        .is_some_and(|pending| pending.id == id)
    {
        return Ok(inner.status());
    }
    inner.pending = None;
    if let Some(key) = result? {
        inner.session = Some(Arc::new(Session::new(key)));
    }
    Ok(inner.status())
}

async fn sign_in(
    app: &AppHandle,
    state: &AiState,
    id: &str,
    verifier: &str,
) -> Result<String, String> {
    let client = state.client()?;
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .await
        .map_err(|_| "Не удалось открыть локальный порт для входа в OpenRouter.".to_owned())?;
    let port = listener
        .local_addr()
        .map_err(|_| "Не удалось узнать адрес для возврата из браузера.".to_owned())?
        .port();
    let callback_host = format!("localhost:{port}");
    let callback_url = Url::parse(&format!("http://{callback_host}/callback"))
        .map_err(|_| "Не удалось создать адрес для возврата из браузера.".to_owned())?;
    let mut authorization = Url::parse(AUTH_URL)
        .map_err(|_| "Не удалось открыть страницу входа OpenRouter.".to_owned())?;
    authorization.query_pairs_mut().extend_pairs([
        ("callback_url", callback_url.as_str()),
        ("code_challenge", challenge(verifier).as_str()),
        ("code_challenge_method", "S256"),
        ("key_label", "MiroXcut"),
        ("expiration", "1-hour"),
        ("state", id),
    ]);

    app.opener()
        .open_url(authorization.as_str(), None::<&str>)
        .map_err(|_| "Не удалось открыть браузер. Проверь приложение по умолчанию.".to_owned())?;

    let code = wait_for_code(listener, &callback_host, &callback_url, id).await?;
    exchange_code(client, &code, verifier).await
}

fn random_token() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes)
        .map_err(|_| "Не удалось создать параметры безопасного входа.".to_owned())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

async fn wait_for_code(
    listener: TcpListener,
    callback_host: &str,
    callback_url: &Url,
    expected_state: &str,
) -> Result<String, String> {
    loop {
        let (mut stream, _) = listener
            .accept()
            .await
            .map_err(|_| "Не удалось получить ответ от браузера.".to_owned())?;
        let Ok(Ok(head)) = timeout(CALLBACK_IO_TIMEOUT, read_callback_headers(&mut stream)).await
        else {
            continue;
        };
        let code = callback_code(&head, callback_host, callback_url, expected_state);
        let _ = timeout(
            CALLBACK_IO_TIMEOUT,
            reply_to_browser(&mut stream, code.is_some()),
        )
        .await;
        if let Some(code) = code {
            return Ok(code);
        }
    }
}

async fn read_callback_headers(stream: &mut TcpStream) -> std::io::Result<String> {
    let mut headers = Vec::with_capacity(1024);
    let mut block = [0u8; 1024];
    loop {
        let amount = stream.read(&mut block).await?;
        if amount == 0 || headers.len() + amount > MAX_CALLBACK_BYTES {
            break;
        }
        headers.extend_from_slice(&block[..amount]);
        if let Some(end) = headers.windows(4).position(|window| window == b"\r\n\r\n") {
            headers.truncate(end);
            return String::from_utf8(headers).map_err(std::io::Error::other);
        }
    }
    Err(std::io::Error::other("Missing callback headers"))
}

fn callback_code(
    head: &str,
    callback_host: &str,
    callback_url: &Url,
    expected_state: &str,
) -> Option<String> {
    let mut lines = head.split("\r\n");
    let mut request = lines.next()?.split_ascii_whitespace();
    if request.next()? != "GET" {
        return None;
    }
    let target = request.next()?;
    if !target.starts_with("/callback?")
        || !matches!(request.next()?, "HTTP/1.1" | "HTTP/1.0")
        || request.next().is_some()
    {
        return None;
    }

    let mut hosts = lines.filter_map(|line| {
        let (field, value) = line.split_once(':')?;
        field.eq_ignore_ascii_case("host").then_some(value.trim())
    });
    if !hosts.next()?.eq_ignore_ascii_case(callback_host) || hosts.next().is_some() {
        return None;
    }

    let url = callback_url.join(target).ok()?;
    let mut code = None;
    let mut state = None;
    for (name, value) in url.query_pairs() {
        let field = match name.as_ref() {
            "code" => &mut code,
            "state" => &mut state,
            _ => continue,
        };
        if field.replace(value.into_owned()).is_some() {
            return None;
        }
    }
    if state.as_deref() != Some(expected_state) {
        return None;
    }
    code.filter(|value| {
        !value.is_empty()
            && value.len() <= 2_000
            && value.bytes().all(|byte| byte.is_ascii_graphic())
    })
}

async fn reply_to_browser(stream: &mut TcpStream, accepted: bool) -> std::io::Result<()> {
    let (status, message) = if accepted {
        (
            "200 OK",
            "Код получен. Вернись в MiroXcut, чтобы проверить подключение.",
        )
    } else {
        (
            "400 Bad Request",
            "Этот ответ не подходит. Если вход не завершился, повтори его из MiroXcut.",
        )
    };
    let body = format!("<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\"><title>MiroXcut</title><p>{message}</p></html>");
    let headers = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; frame-ancestors 'none'\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(headers.as_bytes()).await?;
    stream.write_all(body.as_bytes()).await?;
    stream.shutdown().await
}

#[derive(Deserialize)]
struct KeyResponse {
    key: String,
}

async fn exchange_code(client: &Client, code: &str, verifier: &str) -> Result<String, String> {
    let response = client
        .post(EXCHANGE_URL)
        .json(&json!({ "code": code, "code_verifier": verifier, "code_challenge_method": "S256" }))
        .send()
        .await
        .map_err(network_error)?;
    if !response.status().is_success() {
        return Err("OpenRouter не подтвердил вход. Попробуй войти заново.".into());
    }
    let credentials: KeyResponse = read_json(response).await?;
    if credentials.key.is_empty()
        || credentials.key.len() > 512
        || !credentials.key.bytes().all(|byte| byte.is_ascii_graphic())
    {
        return Err("OpenRouter не вернул действующий ключ доступа.".into());
    }
    Ok(credentials.key)
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct EditorContext {
    duration: f64,
    fps: f64,
    playhead: f64,
    aspect: String,
    aspects: Vec<String>,
    clips: Vec<EditorClip>,
    effects: Vec<EditorEffect>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct EditorClip {
    id: String,
    start: f64,
    duration: f64,
    kind: String,
    locked: bool,
    muted: bool,
    selected: bool,
    volume: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct EditorEffect {
    #[serde(rename = "type")]
    kind: String,
    name: String,
}

fn valid_editor_context(context: &EditorContext) -> bool {
    const ASPECTS: [&str; 6] = ["orig", "9:16", "16:9", "1:1", "4:5", "21:9"];
    const CLIP_KINDS: [&str; 7] = ["video", "audio", "image", "text", "effect", "comp", "clip"];
    context.duration.is_finite()
        && context.duration > 0.0
        && context.fps.is_finite()
        && context.fps > 0.0
        && context.playhead.is_finite()
        && context.playhead >= 0.0
        && context.playhead <= context.duration
        && ASPECTS.contains(&context.aspect.as_str())
        && context.aspects.len() <= ASPECTS.len()
        && context
            .aspects
            .iter()
            .all(|aspect| ASPECTS.contains(&aspect.as_str()))
        && context.clips.len() <= 32
        && context.clips.iter().all(|clip| {
            clip.id.strip_prefix('c').is_some_and(|index| {
                (1..=10).contains(&index.len()) && index.bytes().all(|byte| byte.is_ascii_digit())
            }) && CLIP_KINDS.contains(&clip.kind.as_str())
                && (0.0..=context.duration).contains(&clip.start)
                && clip.duration.is_finite()
                && clip.duration > 0.0
        })
        && context.effects.len() <= 64
        && context.effects.iter().all(|effect| {
            (1..=32).contains(&effect.kind.len())
                && effect.kind.bytes().all(|byte| {
                    byte.is_ascii_lowercase()
                        || byte.is_ascii_digit()
                        || byte == b'_'
                        || byte == b'-'
                })
                && effect.name.chars().count() <= 64
                && !effect.name.chars().any(char::is_control)
        })
}

const EDIT_INSTRUCTIONS: &str = r#"Ты предлагаешь план монтажа для MiroXcut. Сообщение пользователя содержит request (запрос) и editor (метаданные текущего таймлайна). Медиа недоступны. Отвечай только одним JSON-объектом вида {"actions":[...]}, без пояснений и Markdown. Поддерживаются только такие объекты действий:
{"type":"set_aspect","aspect":"9:16"}
{"type":"split","clipId":"c1","time":2.5}
{"type":"add_effect","effect":"example","start":0,"duration":2,"strength":65}
{"type":"set_volume","clipId":"c1","volume":85}
{"type":"set_marker","time":3}
Выбирай aspect из editor.aspects, clipId из editor.clips и effect из editor.effects[].type. strength необязателен, от 0 до 100; volume от 0 до 200. Время в секундах таймлайна внутри editor.duration. Длительность эффекта от одного кадра (1 / editor.fps) до 30 секунд, целиком в пределах таймлайна. Разрез делай внутри незаблокированного клипа, оставив хотя бы один кадр с каждой стороны. Меняй громкость только у незаблокированных клипов с volume: true. Если меняешь громкость и режешь один клип, выставь громкость перед разрезом. Один разрез на клип. До 12 действий. Если запрос невыполним доступными действиями, верни {"actions":[]}."#;

#[tauri::command]
pub(crate) async fn ai_suggest(
    state: State<'_, AiState>,
    prompt: String,
    mode: String,
    editor_context: Option<EditorContext>,
) -> Result<String, String> {
    let prompt = prompt.trim();
    if prompt.is_empty() {
        return Err("Напиши пару слов о своём ролике.".into());
    }
    if prompt.chars().take(MAX_PROMPT_CHARS + 1).count() > MAX_PROMPT_CHARS {
        return Err(format!("Сократи описание до {MAX_PROMPT_CHARS} символов."));
    }
    let (system_message, user_message, max_tokens) = if mode == "edit" {
        let context = editor_context
            .filter(valid_editor_context)
            .ok_or("Не удалось прочитать текущий таймлайн.")?;
        (
            EDIT_INSTRUCTIONS.to_owned(),
            json!({"request": prompt, "editor": context}).to_string(),
            1_500,
        )
    } else {
        let instructions = mode_instructions(&mode).ok_or("Выбери тип подсказки.")?;
        (
            format!("Ты помощник видеоредактора MiroXcut. {instructions} Отвечай на языке запроса простым текстом. Ты видишь только описание, которое ввёл пользователь."),
            prompt.to_owned(),
            700,
        )
    };
    let (session, mut cancelled) = {
        let inner = state.lock()?;
        let session = inner.session.clone().ok_or("Сначала войди в OpenRouter.")?;
        let cancelled = session.cancel.subscribe();
        (session, cancelled)
    };
    let _slot = session
        .request_slot
        .try_acquire()
        .map_err(|_| "Предыдущий запрос ещё выполняется.")?;

    let client = state.client()?;
    let result = tokio::select! {
        biased;
        _ = cancelled.changed() => return Err("Запрос отменён после выхода из OpenRouter.".into()),
        result = request_suggestion(client, &session.key, &system_message, &user_message, max_tokens) => result,
    };
    match result {
        Ok(text) => Ok(text),
        Err(SuggestionError::InvalidKey) => {
            let mut inner = state.lock()?;
            if inner
                .session
                .as_ref()
                .is_some_and(|current| Arc::ptr_eq(current, &session))
            {
                inner.disconnect();
            }
            Err("Доступ к OpenRouter истёк. Войди заново.".into())
        }
        Err(SuggestionError::Message(message)) => Err(message),
    }
}

fn mode_instructions(mode: &str) -> Option<&'static str> {
    match mode {
        "ideas" => Some("Предложи три идеи монтажа и по одному короткому плану для каждой идеи."),
        "titles" => Some("Предложи пять коротких названий и одну подпись для публикации видео."),
        "captions" => Some("Подготовь короткий черновик текста для субтитров. Используй только данные из запроса. Не выдумывай таймкоды или расшифровку."),
        _ => None,
    }
}

enum SuggestionError {
    InvalidKey,
    Message(String),
}

#[derive(Deserialize)]
struct Completion {
    choices: Vec<Choice>,
}

#[derive(Deserialize)]
struct Choice {
    message: Message,
}

#[derive(Deserialize)]
struct Message {
    content: Option<String>,
}

async fn request_suggestion(
    client: &Client,
    key: &str,
    system_message: &str,
    user_message: &str,
    max_tokens: usize,
) -> Result<String, SuggestionError> {
    let response = client
        .post(COMPLETIONS_URL)
        .bearer_auth(key)
        .json(&json!({
            "model": MODEL,
            "max_tokens": max_tokens,
            "messages": [
                {"role": "system", "content": system_message},
                {"role": "user", "content": user_message},
            ],
        }))
        .send()
        .await
        .map_err(|error| SuggestionError::Message(network_error(error)))?;

    let error = match response.status() {
        StatusCode::UNAUTHORIZED => return Err(SuggestionError::InvalidKey),
        StatusCode::TOO_MANY_REQUESTS => "Бесплатный лимит OpenRouter исчерпан. Попробуй позже.",
        StatusCode::PAYMENT_REQUIRED => {
            "Бесплатный запрос недоступен для этого аккаунта OpenRouter."
        }
        StatusCode::FORBIDDEN => "В настройках этого аккаунта OpenRouter запрос недоступен.",
        StatusCode::BAD_GATEWAY | StatusCode::SERVICE_UNAVAILABLE | StatusCode::NOT_FOUND => {
            "Сейчас нет доступной бесплатной модели. Попробуй чуть позже."
        }
        status if status.is_success() => "",
        _ => "OpenRouter не смог обработать запрос. Попробуй ещё раз.",
    };
    if !error.is_empty() {
        return Err(SuggestionError::Message(error.into()));
    }

    let completion: Completion = read_json(response)
        .await
        .map_err(SuggestionError::Message)?;
    completion
        .choices
        .into_iter()
        .next()
        .and_then(|choice| choice.message.content)
        .map(|text| text.trim().to_owned())
        .filter(|text| !text.is_empty())
        .ok_or_else(|| {
            SuggestionError::Message(
                "Модель вернула пустой ответ. Попробуй изменить описание.".into(),
            )
        })
}

fn network_error(error: reqwest::Error) -> String {
    if error.is_timeout() {
        "OpenRouter не ответил вовремя. Попробуй ещё раз.".into()
    } else {
        "Не удалось связаться с OpenRouter. Проверь подключение к интернету.".into()
    }
}

async fn read_json<T: DeserializeOwned>(mut response: Response) -> Result<T, String> {
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(network_error)? {
        if chunk.len() > MAX_RESPONSE_BYTES - body.len() {
            return Err("Ответ OpenRouter слишком большой.".into());
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| "Ответ OpenRouter имеет неизвестный формат.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_matches_rfc_7636_example() {
        assert_eq!(
            challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
    }

    #[test]
    fn callback_accepts_only_expected_host_path_and_state() {
        let host = "localhost:43210";
        let url = Url::parse(&format!("http://{host}/callback")).unwrap();
        let matching = format!("GET /callback?code=c%2D1&state=token HTTP/1.1\r\nHost: {host}");
        assert_eq!(
            callback_code(&matching, host, &url, "token").as_deref(),
            Some("c-1")
        );
        assert!(callback_code(&matching, host, &url, "another").is_none());
        assert!(callback_code(
            &matching.replace(host, "rebind.invalid"),
            host,
            &url,
            "token"
        )
        .is_none());
        assert!(callback_code(
            &matching.replace("/callback?", "/unexpected?"),
            host,
            &url,
            "token"
        )
        .is_none());
        assert!(callback_code(
            &matching.replace("state=token", "state=token&state=token"),
            host,
            &url,
            "token"
        )
        .is_none());
        assert!(callback_code(
            &matching.replace("code=c%2D1", "code=%0D%0A"),
            host,
            &url,
            "token"
        )
        .is_none());
    }

    #[tokio::test]
    async fn loopback_ignores_invalid_requests_before_accepting_callback() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let address = listener.local_addr().unwrap();
        let host = format!("localhost:{}", address.port());
        let url = Url::parse(&format!("http://{host}/callback")).unwrap();
        let browser = async {
            for (state, status) in [("invalid", "400 Bad Request"), ("token", "200 OK")] {
                let mut stream = TcpStream::connect(address).await.unwrap();
                let head = format!(
                    "GET /callback?code=sample&state={state} HTTP/1.1\r\nHost: {host}\r\n\r\n"
                );
                stream.write_all(head.as_bytes()).await.unwrap();
                let mut response = String::new();
                stream.read_to_string(&mut response).await.unwrap();
                assert!(response.starts_with(&format!("HTTP/1.1 {status}\r\n")));
                assert!(!response.contains("sample"));
            }
        };
        let code = wait_for_code(listener, &host, &url, "token");
        let (_, received) = timeout(Duration::from_secs(5), async {
            tokio::join!(browser, code)
        })
        .await
        .unwrap();
        assert_eq!(received.as_deref(), Ok("sample"));
    }

    #[test]
    fn sign_out_cancels_existing_requests_and_drops_local_session() {
        let session = Arc::new(Session::new("example-key".into()));
        let receiver = session.cancel.subscribe();
        let mut inner = SessionState {
            session: Some(Arc::clone(&session)),
            ..SessionState::default()
        };
        assert!(inner.status().connected);
        inner.disconnect();
        assert!(*receiver.borrow());
        assert!(!inner.status().connected);
    }
}
