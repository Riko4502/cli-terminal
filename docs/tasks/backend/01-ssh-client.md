# SSH Клиент — Реальные удалённые подключения

## Описание

Заменить локальный PTY на настоящий SSH-клиент, который подключается к удалённым серверам по протоколу SSH. Это ключевая функция — без неё терминал не может работать с реальными машинами.

## Приоритет

🔴 **Критический** — без этого проект не имеет смысла

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Добавить SSH-клиент в Go

Использовать `golang.org/x/crypto/ssh` — официальный пакет Go для SSH.

**Что реализовать:**
- Подключение к удалённому хосту по SSH
- Аутентификация по паролю (базовый вариант)
- Создание удалённой PTY сессии
- Двусторонний поток данных (клиент → сервер, сервер → клиент)
- Обработка ошибок (неверный пароль, хост недоступен, таймаут)

### 2. Изменить session/ssh.go

Текущая реализация запускает локальный `bash` через PTY. Нужно заменить на SSH-подключение.

**Файл:** `apps/backend/internal/session/ssh.go`

**Изменения:**
```go
// Вместо exec.Command("bash")
// Нужно:
config := &ssh.ClientConfig{
    User: s.Session.User,
    Auth: []ssh.AuthMethod{ssh.Password(s.Session.Password)},
    HostKeyCallback: ssh.InsecureIgnoreHostKey(), // Временно, потом заменить
}

client, err := ssh.Dial("tcp", fmt.Sprintf("%s:%d", s.Session.Host, s.Session.Port), config)
if err != nil {
    return nil, errors.ConnectionError(s.Session.Host, err)
}

sess, err := client.NewSession()
if err != nil {
    return nil, errors.SessionError(s.Session.ID, err)
}

// Запросить PTY
modes := ssh.TerminalModes{
    ssh.ECHO:          1,
    ssh.TTY_OP_ISPEED: 14400,
    ssh.TTY_OP_OSPEED: 14400,
}
if err := sess.RequestPty("xterm-256color", 24, 80, modes); err != nil {
    return nil, errors.SessionError(s.Session.ID, err)
}

stdin, _ := sess.StdinPipe()
stdout, _ := sess.StdoutPipe()

if err := sess.Shell(); err != nil {
    return nil, errors.SessionError(s.Session.ID, err)
}
```

### 3. Передать пароль в SSHSession

Сейчас в `Session` нет поля `Password`. Нужно добавить.

**Файл:** `apps/backend/internal/session/hub.go`

**Добавить в struct Session:**
```go
type Session struct {
    ID       string
    Type     SessionType
    Host     string
    Port     int
    User     string
    Password string  // ← добавить
    Cancel   context.CancelFunc
    Context  context.Context
    CreatedAt int64
}
```

**Обновить CreateSession:**
```go
func (h *Hub) CreateSession(ctx context.Context, sessionType SessionType, host string, port int, user string, password string) (*Session, error) {
    // ...
    s := &Session{
        // ...
        Password: password,
    }
}
```

### 4. Обновить handler/websocket.go

Передавать пароль из connect-сообщения в CreateSession.

**Файл:** `apps/backend/internal/handler/websocket.go`

**Изменения в handleConnect:**
```go
// Было:
s, err := h.hub.CreateSession(ctx, session.SessionTypeSSH, host, int(port), user)

// Стало:
s, err := h.hub.CreateSession(ctx, session.SessionTypeSSH, host, int(port), user, password)
```

### 5. Запустить поток проброса данных

Нужно запустить горутины для пересылки данных между WebSocket и SSH сессией:

```go
// Клиент → сервер (терминальный ввод)
go func() {
    for {
        _, msg, err := conn.ReadMessage()
        if err != nil {
            return
        }
        var wm WebSocketMessage
        json.Unmarshal(msg, &wm)
        if wm.Type == "input" {
            ss.Write(wm.Payload["data"].([]byte))
        }
    }
}()

// Сервер → клиент (вывод терминала)
go func() {
    buf := make([]byte, 1024)
    for {
        n, err := ss.Read(buf)
        if err != nil {
            return
        }
        conn.WriteMessage(websocket.BinaryMessage, buf[:n])
    }
}()
```

---

## Чек-лист

- [ ] Добавить `golang.org/x/crypto/ssh` в go.mod
- [ ] Добавить поле `Password` в struct `Session`
- [ ] Обновить `CreateSession` для приёма пароля
- [ ] Переписать `NewSSHSession` на SSH-клиент
- [ ] Реализовать поток ввода (WebSocket → SSH)
- [ ] Реализовать поток вывода (SSH → WebSocket)
- [ ] Добавить обработку resize терминала (SSH PTY)
- [ ] Добавить отключение хоста (host key verification)
- [ ] Добавить таймауты подключения
- [ ] Написать unit-тесты для SSH сессии
- [ ] Протестировать подключение к Linux-серверу
- [ ] Протестировать подключение к Windows (OpenSSH)

---

## Технические детали

### Библиотеки

```bash
cd apps/backend
go get golang.org/x/crypto/ssh
go get github.com/creack/pty  # для запроса PTY
```

### Протокол SSH PTY

1. Клиент подключается к `host:port` (по умолчанию 22)
2. Выполняется SSH handshake
3. Аутентификация (password publickey keyboard-interactive)
4. Открывается сессия (`client.NewSession()`)
5. Запрашивается PTY (`sess.RequestPty`)
6. Запускается shell (`sess.Shell()`)
7. Данные идут через stdin/stdout pipes

### Безопасность

- **Host key verification** — сейчас используем `InsecureIgnoreHostKey()` для удобства. В продакшене нужно сохранять fingerprint и проверять при подключении.
- **Пароли** — передаются по WebSocket. На продакшене обязательно использовать wss:// (WebSocket over TLS).
- **Таймауты** — добавить контекст с таймаутом для подключения.

### Подводные камни

1. **Resize терминала** — нужно передавать размер от клиента на сервер:
   ```go
   err := sess.WindowChange(rows, cols)
   ```

2. **Бинарные данные** — SSH PTY шлёт бинарные данные, нужно корректно передавать через WebSocket BinaryMessage

3. **Ctrl+C и другие спецсимволы** — xterm.js шлёт escape-последовательности, SSH PTY их обрабатывает автоматически

4. **Закрытие сессии** — при disconnect нужно закрывать SSH session, клиент и отменять контекст

---

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `internal/session/hub.go` | Добавить Password в Session и CreateSession |
| `internal/session/ssh.go` | Полностью переписать на SSH-клиент |
| `internal/handler/websocket.go` | Передать пароль в CreateSession |
| `go.mod` | Добавить golang.org/x/crypto |
| `go.sum` | Обновить автоматически |

---

## Оценка сложности

**Средняя.** Нужно разобраться с SSH-протоколом в Go, но библиотека хорошо документирована. Основная работа — перепisać `ssh.go` и настроить потоки данных.

## Зависимые задачи

- Нет (базовая задача)

## Зависят от этой задачи

- #3 — Управление подключениями (нужен рабочий SSH)
- #7 — Тесты (нечего тестировать без SSH)
