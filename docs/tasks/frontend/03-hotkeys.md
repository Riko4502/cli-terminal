# Горячие клавиши — Горячие комбинации для терминала

## Описание

Реализовать поддержку горячих клавиш в веб-терминале: Ctrl+C, Ctrl+V, Ctrl+Shift+C, Ctrl+Shift+V, Tab, Ctrl+D, Ctrl+Z, Ctrl+L. Без этого терминал не ощущается как полноценный — стандартные сочетания не работают.

## Приоритет

🟡 **Высокий** — критично для UX, но терминал работает и без этого

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Обработка горячих клавиш в xterm.js

xterm.js по умолчанию перехватывает некоторые клавиши. Нужно настроить `handleKey` и `addon-clipboard`.

**Файл:** `apps/web/src/components/Terminal.tsx`

```typescript
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { ClipboardAddon } from '@xterm/addon-clipboard';

const clipboardAddon = new ClipboardAddon.ClipboardAddon();
terminal.loadAddon(clipboardAddon);

// Настройка обработки клавиш
terminal.onKey(({ key, domEvent }) => {
  const { ctrlKey, shiftKey, altKey } = domEvent;

  // Ctrl+C — отправляет SIGINT (Ctrl+C в SSH)
  if (ctrlKey && !shiftKey && domEvent.key === 'c') {
    sendInput('\x03');
    domEvent.preventDefault();
    return;
  }

  // Ctrl+Shift+C — копировать в буфер обмена
  if (ctrlKey && shiftKey && domEvent.key === 'C') {
    terminal.getSelection();
    // Использовать API копирования xterm
    domEvent.preventDefault();
    return;
  }

  // Ctrl+Shift+V — вставить из буфера обмена
  if (ctrlKey && shiftKey && domEvent.key === 'V') {
    navigator.clipboard.readText().then((text) => {
      sendInput(text);
    });
    domEvent.preventDefault();
    return;
  }

  // Ctrl+V — тоже вставить (Windows-стандарт)
  if (ctrlKey && !shiftKey && domEvent.key === 'v') {
    navigator.clipboard.readText().then((text) => {
      sendInput(text);
    });
    domEvent.preventDefault();
    return;
  }

  // Tab — отправляет табуляцию
  if (domEvent.key === 'Tab') {
    sendInput('\t');
    domEvent.preventDefault();
    return;
  }

  // Ctrl+D — EOF (закрыть shell)
  if (ctrlKey && domEvent.key === 'd') {
    sendInput('\x04');
    domEvent.preventDefault();
    return;
  }

  // Ctrl+Z — suspend
  if (ctrlKey && domEvent.key === 'z') {
    sendInput('\x1a');
    domEvent.preventDefault();
    return;
  }

  // Ctrl+L — очистить экран
  if (ctrlKey && domEvent.key === 'l') {
    terminal.clear();
    domEvent.preventDefault();
    return;
  }
});
```

### 2. Добавить addon-clipboard для корректного копирования

**Установить зависимости:**
```bash
cd apps/web
pnpm add @xterm/addon-clipboard
```

**Подключить в Terminal компоненте:**
```typescript
import { ClipboardAddon } from '@xterm/addon-clipboard';

const clipboardAddon = new ClipboardAddon();
terminal.loadAddon(clipboardAddon);

// Теперь можно использовать:
terminal.attachCustomKeyEventHandler((event) => {
  if (event.ctrlKey && event.shiftKey && event.code === 'KeyC') {
    // Копировать выделение
    const text = terminal.getSelection();
    navigator.clipboard.writeText(text);
    return false; // Не обрабатывать дальше
  }
  if (event.ctrlKey && event.shiftKey && event.code === 'KeyV') {
    // Вставить
    return false;
  }
  return true;
});
```

### 3. Добавить контекстное меню (правый клик)

По умолчанию xterm.js не показывает контекстное меню. Нужно добавить:

```typescript
terminal.element?.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  // Вставить из буфера по правому клику
  navigator.clipboard.readText().then((text) => {
    sendInput(text);
  });
});
```

### 4. Добавить всплывающие подсказки для горячих клавиш

**Файл:** `apps/web/src/components/HotkeyHints.tsx`

```typescript
interface HotkeyHintsProps {
  className?: string;
}

export function HotkeyHints({ className = '' }: HotkeyHintsProps) {
  return (
    <div className={`flex items-center gap-4 text-xs text-gray-500 ${className}`}>
      <span><kbd className="px-1 py-0.5 bg-gray-700 rounded text-gray-300">Ctrl+Shift+V</kbd> Вставить</span>
      <span><kbd className="px-1 py-0.5 bg-gray-700 rounded text-gray-300">Ctrl+Shift+C</kbd> Копировать</span>
      <span><kbd className="px-1 py-0.5 bg-gray-700 rounded text-gray-300">Ctrl+C</kbd> Stop</span>
      <span><kbd className="px-1 py-0.5 bg-gray-700 rounded text-gray-300">Ctrl+L</kbd> Clear</span>
    </div>
  );
}
```

### 5. Добавить страницу с подсказками по горячим клавишам

**Файл:** `apps/web/src/components/HotkeyModal.tsx`

```typescript
export function HotkeyModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-gray-800 rounded-lg p-6 max-w-md w-full" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold mb-4">Горячие клавиши</h2>
        <div className="space-y-2">
          <div className="flex justify-between">
            <span>Вставить</span>
            <kbd>Ctrl+Shift+V</kbd>
          </div>
          <div className="flex justify-between">
            <span>Копировать</span>
            <kbd>Ctrl+Shift+C</kbd>
          </div>
          <div className="flex justify-between">
            <span>Прервать (SIGINT)</span>
            <kbd>Ctrl+C</kbd>
          </div>
          <div className="flex justify-between">
            <span>Очистить экран</span>
            <kbd>Ctrl+L</kbd>
          </div>
          <div className="flex justify-between">
            <span>EOF (закрыть shell)</span>
            <kbd>Ctrl+D</kbd>
          </div>
          <div className="flex justify-between">
            <span>Suspend</span>
            <kbd>Ctrl+Z</kbd>
          </div>
          <div className="flex justify-between">
            <span>Табуляция</span>
            <kbd>Tab</kbd>
          </div>
        </div>
        <button onClick={onClose} className="mt-6 px-4 py-2 bg-blue-600 rounded text-white">
          Закрыть
        </button>
      </div>
    </div>
  );
}
```

### 6. Добавить кнопку-ссылку на горячие клавиши в header

**Файл:** `apps/web/src/app/page.tsx`

```typescript
import { HotkeyHints } from '@/components/HotkeyHints';
import { HotkeyModal } from '@/components/HotkeyModal';

const [showHotkeys, setShowHotkeys] = useState(false);

// В header:
<div className="flex items-center gap-4">
  <HotkeyHints />
  <button onClick={() => setShowHotkeys(true)} className="text-gray-400 hover:text-white">
    <svg>...</svg> {/* иконка клавиатуры */}
  </button>
</div>

<HotkeyModal isOpen={showHotkeys} onClose={() => setShowHotkeys(false)} />
```

---

## Чек-лист

- [ ] Установить `@xterm/addon-clipboard`
- [ ] Реализовать обработку Ctrl+C (SIGINT)
- [ ] Реализовать Ctrl+Shift+C / Ctrl+V для буфера обмена
- [ ] Реализовать Tab → табуляция
- [ ] Реализовать Ctrl+D → EOF
- [ ] Реализовать Ctrl+L → очистка экрана
- [ ] Добавить контекстное меню (правый клик → вставка)
- [ ] Создать компонент HotkeyHints
- [ ] Создать компонент HotkeyModal
- [ ] Добавить кнопку вызова подсказок в header
- [ ] Протестировать на macOS (Cmd вместо Ctrl)
- [ ] Протестировать на Windows
- [ ] Протестировать на Linux

---

## Технические детали

### Коды клавиш xterm.js

xterm.js отправляет escape-последовательности:

| Клавиша | Escape-последовательность |
|---------|--------------------------|
| Ctrl+C  | `\x03` |
| Ctrl+D  | `\x04` |
| Ctrl+Z  | `\x1a` |
| Ctrl+L  | `\x0c` |
| Tab     | `\t` или `\x09` |
| Enter   | `\n` или `\r` |
| Backspace | `\x7f` или `\x08` |
| Delete  | `\x1b[3~` |

### macOS особенности

На macOS стандарты другие:
- Cmd+C / Cmd+V — копировать/вставить
- Cmd+Shift+C — копировать (явно)
- Cmd+Shift+V — вставить (явно)

Нужно адаптировать обработчик:

```typescript
if (domEvent.metaKey && domEvent.shiftKey && domEvent.key === 'V') {
  // macOS paste
}
```

### Подводные камни

1. **Конфликт с браузером** — Ctrl+Shift+V может перехватываться браузером. Нужно вызывать `preventDefault()`.

2. **Copy в xterm.js** — `terminal.getSelection()` возвращает выделенный текст, но нужно скопировать его в буфер обмена через `navigator.clipboard.writeText()`.

3. **Ctrl+C vs SIGINT** — в терминале Ctrl+C означает SIGINT, а не копирование. Это часто путает пользователей. Нужно чётко указать в UI.

4. **Правый клик** — на macOS правый клик = Ctrl+клик. Нужно учитывать.

---

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `src/components/Terminal.tsx` | Обработка горячих клавиш |
| `src/components/HotkeyHints.tsx` | Новый компонент |
| `src/components/HotkeyModal.tsx` | Новый компонент |
| `src/app/page.tsx` | Интеграция в UI |
| `package.json` | Добавить `@xterm/addon-clipboard` |

---

## Оценка сложности

**Низкая.** Основная работа — настроить обработчики клавиш и подключить addon. Код небольшой.

## Зависимые задачи

- Нет

## Зависят от этой задачи

- Нет
