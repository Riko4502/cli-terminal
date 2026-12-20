# Подключение WebSocket к реальному SSH бэкенду

## Описание

Сейчас WebSocket клиент и бэкенд работают вхолостую — данные не передаются. Нужно настроить реальный поток данных: нажатия клавиш → бэкенд → вывод терминала.

## Приоритет

🔴 **Критический** — без этого терминал не работает

## Статус

⏳ **Не начато** (зависит от задачи backend #1)

---

## Что нужно сделать

### 1. Изменить формат сообщений WebSocket

Сейчас сообщения шлются как TextMessage. Для терминала нужен BinaryMessage для вывода (PTY шлёт бинарные данные).

**Файл:** `apps/web/src/lib/websocket.ts`

**Изменения:**
```typescript
// Поддерживаем бинарные сообщения
this.ws.binaryType = 'arraybuffer';

this.ws.onmessage = (event) => {
  if (event.data instanceof ArrayBuffer) {
    // Это вывод терминала (бинарные данные от PTY)
    const decoder = new TextDecoder('utf-8');
    const text = decoder.decode(event.data);
    onTerminalOutput(text);
  } else {
    // Это управляющее сообщение (JSON)
    const msg: WebSocketMessage = JSON.parse(event.data);
    onMessage(msg.type, msg.payload);
  }
};
```

### 2. Обновить Terminal компонент

Добавить callback для вывода данных от бэкенда.

**Файл:** `apps/web/src/components/Terminal.tsx`

**Добавить prop:**
```typescript
interface TerminalProps {
  onInput?: (data: string) => void;
  onResize?: (cols: number, rows: number) => void;
  onOutput?: (data: string) => void;  // ← новый callback
  className?: string;
}
```

**Внутри компонента:**
```typescript
// Когда приходят данные от бэкенда
if (props.onOutput) {
  terminal.write(data); // xterm.js.write()
}
```

### 3. Обновить главную страницу

Связать WebSocket клиент с Terminal компонентом.

**Файл:** `apps/web/src/app/page.tsx`

**Изменения:**
```typescript
// В state добавить ссылку на terminal instance
const terminalRef = useRef<XTerm | null>(null);

// Callback для вывода
const handleOutput = useCallback((data: string) => {
  terminalRef.current?.write(data);
}, []);

// В рендере
<Terminal 
  ref={terminalRef}
  onInput={handleInput} 
  onResize={handleResize}
  onOutput={handleOutput}
/>
```

### 4. Настроить бэкенд для бинарной передачи

**Файл:** `apps/backend/internal/handler/websocket.go`

**Изменения в handleConnect:**
```go
// После создания SSH сессии запустить горутины:

// Вывод SSH → WebSocket (бинарный)
go func() {
    buf := make([]byte, 4096)
    for {
        n, err := sshSession.Read(buf)
        if err != nil {
            return
        }
        conn.WriteMessage(websocket.BinaryMessage, buf[:n])
    }
}()

// Ввод WebSocket → SSH
go func() {
    for {
        _, message, err := conn.ReadMessage()
        if err != nil {
            return
        }
        
        var msg handler.WebSocketMessage
        json.Unmarshal(message, &msg)
        
        if msg.Type == "input" {
            if data, ok := msg.Payload["data"].(string); ok {
                sshSession.Write([]byte(data))
            }
        }
    }
}()
```

### 5. Обработка resize

Когда пользователь меняет размер окна, xterm.js шлёт событие resize. Нужно передать его на бэкенд и обновить PTY.

**Файл:** `apps/web/src/components/Terminal.tsx`

```typescript
terminal.onResize(({ cols, rows }) => {
  onResize?.(cols, rows);
  // Отправить на бэкенд
  ws.send('resize', { cols, rows });
});
```

**Файл:** `apps/backend/internal/handler/websocket.go`

```go
func (h *WebSocketHandler) handleResize(conn *websocket.Conn, msg *WebSocketMessage) {
    cols := int(msg.Payload["cols"].(float64))
    rows := int(msg.Payload["rows"].(float64))
    
    // Найти активную SSH сессию для этого conn
    // и вызвать WindowChange
    sshSession.WindowChange(rows, cols)
}
```

---

## Чек-лист

- [ ] Добавить поддержку BinaryMessage в WebSocket клиент
- [ ] Добавить onOutput callback в Terminal компонент
- [ ] Обновить main page для связки WebSocket → Terminal
- [ ] Настроить бэкенд для бинарной передачи вывода
- [ ] Реализовать поток ввода (клавиши → SSH)
- [ ] Реализовать поток вывода (SSH → терминал)
- [ ] Реализовать resize терминала
- [ ] Протестировать ввод русских символов
- [ ] Протестировать копирование/вставку
- [ ] Добавить обработку ошибок подключения

---

## Технические детали

### Протокол обмена

```
Клиент → Бэкенд (TextMessage):
{
  "type": "input",
  "payload": { "data": "ls\n" }
}

{
  "type": "resize",
  "payload": { "cols": 120, "rows": 40 }
}

Бэкенд → Клиент (BinaryMessage):
[байты вывода терминала, например "user@server:~$ "]
```

### Кодировки

- xterm.js по умолчанию использует UTF-8
- PTY на Linux/macOS тоже UTF-8
- На Windows OpenSSH может использовать OEM-кодировку (866)
- Нужно тестировать на разных ОС

### Производительность

- Бэкенд должен буферизовать данные (4096 байт)
- Не отправлять каждый символ отдельно — группировать в пакеты
- Использовать BinaryMessage вместо TextMessage для вывода

### Подводные камни

1. **Буферизация** — PTY может слать данные маленькими порциями. На бэкенде нужен буфер.

2. **Русские символы** — на Windows OpenSSH может использовать другую кодировку. Нужно тестировать.

3. **Backspace и стрелки** — xterm.js шлёт escape-последовательности (например `\x1b[A` для стрелки вверх). Это нормально, PTY их обрабатывает.

4. **Медленные серверы** — если сервер долго отвечает, WebSocket может буферизироваться. Нужен flow control.

---

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `apps/web/src/lib/websocket.ts` | BinaryMessage + TextDecoder |
| `apps/web/src/components/Terminal.tsx` | onOutput prop |
| `apps/web/src/app/page.tsx` | Связка компонентов |
| `apps/backend/internal/handler/websocket.go` | Бинарные сообщения + горутины |
| `apps/backend/internal/session/ssh.go` | WindowChange для resize |

---

## Оценка сложности

**Средняя.** Нужно разобраться с бинарными WebSocket сообщениями и настроить потоки данных. Основная сложность — корректная обработка буферизации и кодировок.

## Зависимые задачи

- Нет (но требует работающего SSH на бэкенде)

## Зависят от этой задачи

- #2 (RDP/VNC UI) — нужен рабочий терминал как основа
- #4 (Горячие клавиши) — нужно что-то тестировать
