# RDP/VNC Прокси — Удалённый доступ к рабочему столу

## Описание

Добавить поддержку RDP (Windows) и VNC (Linux/macOS) через веб-интерфейс. Реализуется через интеграцию с noVNC — популярным VNC клиентом на JavaScript.

## Приоритет

🟡 **Высокий** — важная фича, но не критичная для MVP

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Выбрать подход

Есть два варианта:

**Вариант A: noVNC + websockify (рекомендуется)**
- noVNC — готовый JS VNC клиент
- websockify — прокси между WebSocket и TCP
- Минимум кода, проверенное решение

**Вариант B: свой прокси на Go**
- Подключаться к VNC/RDP серверу напрямую из Go
- Пробрасывать данные через WebSocket
- Больше контроля, но больше кода

**Рекомендую Вариант A** — быстрее, надёжнее, меньше багов.

### 2. Интегрировать noVNC в бэкенд

**Структура:**
```
apps/backend/
├── vendor/
│   └── noVNC/           # Скачиваем noVNC как submodule или static files
│       ├── vnc.html
│       ├── core/
│       └── ui.js
└── internal/
    └── rdp/
        ├── proxy.go     # Proxifier для RDP (xrdp)
        └── vnc.go       # Proxifier для VNC
```

**Скачать noVNC:**
```bash
cd apps/backend
git submodule add https://github.com/novnc/noVNC.git vendor/noVNC
# или
wget https://github.com/novnc/noVNC/archive/refs/heads/master.zip
```

### 3. Создать VNC прокси

**Файл:** `apps/backend/internal/rdp/vnc.go`

```go
package rdp

import (
    "io"
    "net"
)

// VNCProxy проксирует соединение между WebSocket и VNC сервером
type VNCProxy struct {
    VNCHost string
    VNCPort int
    Password string
}

func (vp *VNCProxy) Start(wsConn net.Conn) error {
    // Подключиться к VNC серверу
    vncConn, err := net.Dial("tcp", fmt.Sprintf("%s:%d", vp.VNCHost, vp.VNCPort))
    if err != nil {
        return err
    }
    defer vncConn.Close()
    
    // Выполнить VNC handshake
    if err := vp.handshake(vncConn, wsConn); err != nil {
        return err
    }
    
    // Проксировать данные в обе стороны
    go proxy(wsConn, vncConn)
    proxy(vncConn, wsConn)
    
    return nil
}

func (vp *VNCProxy) handshake(vncConn net.Conn, wsConn net.Conn) error {
    // Read VNC server greeting
    buf := make([]byte, 4)
    vncConn.Read(buf) // "RFB 003.008\n"
    
    // Send greeting back to noVNC
    wsConn.Write(buf)
    
    // Negotiate security types
    // ... (упрощённо)
    
    // Send password if required
    if vp.Password != "" {
        return vp.sendVNCPassword(vncConn, vp.Password)
    }
    
    return nil
}

func (vp *VNCProxy) sendVNCPassword(conn net.Conn, password string) error {
    // VNC password is 16-byte DES encrypted
    // ... реализовать шифрование
    return nil
}

func proxy(src, dst net.Conn) {
    io.Copy(dst, src)
}
```

### 4. Создать RDP прокси

Для RDP можно использовать **xrdp** + **websockify**:

```bash
# Установить xrdp на удалённый сервер
sudo apt install xrdp

# websockify проксирует WebSocket → RDP TCP
websockify --web=/path/to/noVNC 6080 localhost:3389
```

**Или свой Go прокси:**

**Файл:** `apps/backend/internal/rdp/rdp.go`

```go
package rdp

import (
    "net"
)

// RDPProxy проксирует соединение между WebSocket и RDP сервером
type RDPProxy struct {
    RDPHost string
    RDPPort int
    Username string
    Password string
    Domain   string
}

func (rp *RDPProxy) Start(wsConn net.Conn) error {
    rdpConn, err := net.Dial("tcp", fmt.Sprintf("%s:%d", rp.RDPHost, rp.RDPPort))
    if err != nil {
        return err
    }
    defer rdpConn.Close()
    
    // RDP handshake (упрощённо)
    // ... реализовать RDP протокол
    
    go proxy(wsConn, rdpConn)
    proxy(rdpConn, wsConn)
    
    return nil
}
```

### 5. Добавить WebSocket endpoint для RDP/VNC

**Файл:** `apps/backend/internal/handler/websocket.go`

```go
func (h *WebSocketHandler) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
    conn, err := upgrader.Upgrade(w, r, nil)
    if err != nil {
        return
    }
    
    // Определить тип подключения из URL параметра
    sessionType := r.URL.Query().Get("type") // "ssh", "rdp", "vnc"
    
    switch sessionType {
    case "ssh":
        h.handleSSH(conn)
    case "vnc":
        h.handleVNC(conn)
    case "rdp":
        h.handleRDP(conn)
    }
}
```

### 6. Обновить фронтенд для RDP/VNC

**Файл:** `apps/web/src/app/page.tsx`

```typescript
{viewMode === 'rdp' && (
  <div className="flex flex-col h-full">
    <div className="flex items-center justify-between px-4 py-2 bg-gray-800 border-b border-gray-700">
      <span className="text-sm text-gray-300">RDP Session</span>
      <button onClick={handleDisconnect} className="px-4 py-1 bg-red-600 text-white rounded">
        Disconnect
      </button>
    </div>
    
    {/* noVNC iframe */}
    <iframe
      src={`http://localhost:8080/vnc?host=${host}&port=${port}&password=${password}`}
      className="flex-1 w-full bg-black"
      title="RDP Session"
    />
  </div>
)}
```

---

## Чек-лист

### VNC
- [ ] Скачать noVNC в vendor/
- [ ] Реализовать VNC handshake
- [ ] Реализовать VNC password authentication
- [ ] Реализовать proxy данных (bidirectional)
- [ ] Добавить WebSocket endpoint `/ws/vnc`
- [ ] Добавить iframe с noVNC в frontend
- [ ] Протестировать подключение к Linux (TigerVNC)
- [ ] Протестировать подключение к macOS (Screen Sharing)

### RDP
- [ ] Выбрать подход (xrdp + websockify или свой прокси)
- [ ] Реализовать RDP handshake
- [ ] Добавить WebSocket endpoint `/ws/rdp`
- [ ] Добавить iframe с noVNC в frontend
- [ ] Протестировать подключение к Windows (RDP)

### Общее
- [ ] Добавить обработку ошибок подключения
- [ ] Добавить таймауты
- [ ] Добавить graceful shutdown
- [ ] Добавить логирование
- [ ] Написать тесты

---

## Технические детали

### VNC протокол

1. **Handshake** — сервер шлёт `RFB 003.008\n` (версия)
2. **Security negotiation** — клиент и сервер выбирают тип аутентификации
3. **Authentication** — клиент шлёт пароль (VNC password, 16-byte DES)
4. **Client init** — клиент шлёт размер экрана и формат пикселей
5. **Main loop** — клиент шлёт events (mouse, keyboard), сервер шлёт framebuffers

### RDP протокол

RDP сложнее — это бинарный протокол с несколькими фазами:
1. Connection sequence (X.220)
2. Security layer negotiation
3. Credentials exchange
4. Connection finalization

Для RDP проще использовать **xrdp** + **websockify** вместо своего прокси.

### noVNC

noVNC — это:
- JavaScript VNC клиент
- Работает в любом современном браузере
- Поддерживает mouse, keyboard, clipboard, file transfer
- Нужно подключить через iframe или embed

**URL для подключения:**
```
http://localhost:6080/vnc.html?host=127.0.0.1&port=5901&password=secret
```

### Подводные камни

1. **VNC password** — VNC использует нестандартное шифрование пароля (16-byte DES). Нужно реализовать или использовать готовую библиотеку.

2. **RDP протокол** — сложный бинарный протокол. Свой прокси писать долго. Лучше использовать xrdp + websockify.

3. **Безопасность** — VNC/RDP трафик не шифруется (кроме TLS). На продакшене нужен HTTPS + WSS.

4. **Производительность** — VNC шлёт полные фреймбуферы. Нужна оптимизация (отправлять только изменённые части экрана).

5. **Clipboard** — нужно пробросить буфер обмена между браузером и удалённым десктопом.

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `internal/rdp/vnc.go` | VNC прокси |
| `internal/rdp/rdp.go` | RDP прокси |
| `internal/handler/vnc.go` | WebSocket handler для VNC |
| `internal/handler/rdp.go` | WebSocket handler для RDP |
| `vendor/noVNC/` | noVNC static files |

---

## Оценка сложности

**Высокая.** VNC — относительно простой протокол, но RDP — очень сложный. Рекомендуется начать с VNC, потом добавить RDP через xrdp.

## Зависимые задачи

- Нет

## Зависят от этой задачи

- Нет
