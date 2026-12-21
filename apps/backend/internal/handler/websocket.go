package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"

	"cli-terminal/backend/internal/errors"
	"cli-terminal/backend/internal/logger"
	"cli-terminal/backend/internal/session"

	"github.com/gorilla/websocket"
	"go.uber.org/zap"
)

// Upgrader handles WebSocket upgrades.
var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		return true // Allow all origins for development
	},
}

// WebSocketHandler handles WebSocket connections.
type WebSocketHandler struct {
	hub     *session.Hub
	mu      sync.Mutex
	clients map[*websocket.Conn]string
}

// NewWebSocketHandler creates a new WebSocket handler.
func NewWebSocketHandler(hub *session.Hub) *WebSocketHandler {
	return &WebSocketHandler{
		hub:     hub,
		clients: make(map[*websocket.Conn]string),
	}
}

// HandleWebSocket handles incoming WebSocket connections.
func (h *WebSocketHandler) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		logger.GetLogger().Error("websocket upgrade failed",
			zap.Error(err),
		)
		return
	}

	logger.GetLogger().Info("new websocket connection",
		zap.String("remoteAddr", conn.RemoteAddr().String()),
	)

	// Register client
	h.mu.Lock()
	h.clients[conn] = ""
	h.mu.Unlock()

	// Handle messages in a goroutine
	go h.handleConnection(conn)
}

// handleConnection manages a single WebSocket connection.
func (h *WebSocketHandler) handleConnection(conn *websocket.Conn) {
	defer func() {
		conn.Close()
		h.mu.Lock()
		delete(h.clients, conn)
		h.mu.Unlock()
		logger.GetLogger().Info("websocket connection closed",
			zap.String("remoteAddr", conn.RemoteAddr().String()),
		)
	}()

	for {
		_, message, err := conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err,
				websocket.CloseGoingAway,
				websocket.CloseNormalClosure,
				websocket.CloseAbnormalClosure) {
				logger.GetLogger().Error("websocket read error",
					zap.Error(err),
				)
			}
			break
		}

		var msg WebSocketMessage
		if err := json.Unmarshal(message, &msg); err != nil {
			logger.GetLogger().Error("failed to parse message",
				zap.Error(err),
			)
			continue
		}

		h.handleMessage(conn, &msg)
	}
}

// handleMessage processes incoming WebSocket messages.
func (h *WebSocketHandler) handleMessage(conn *websocket.Conn, msg *WebSocketMessage) {
	switch msg.Type {
	case "connect":
		h.handleConnect(conn, msg)
	case "input":
		h.handleInput(conn, msg)
	case "resize":
		h.handleResize(conn, msg)
	case "disconnect":
		h.handleDisconnect(conn, msg)
	default:
		logger.GetLogger().Warn("unknown message type",
			zap.String("type", msg.Type),
		)
	}
}

// handleConnect processes a connect request.
func (h *WebSocketHandler) handleConnect(conn *websocket.Conn, msg *WebSocketMessage) {
	// Extract connection parameters from payload
	params := make(map[string]interface{})
	if err := json.Unmarshal(msg.Payload, &params); err != nil {
		logger.GetLogger().Error("failed to parse connect params",
			zap.Error(err),
		)
		return
	}

	host, _ := params["host"].(string)
	port, _ := params["port"].(float64)
	user, _ := params["user"].(string)
	password, _ := params["password"].(string)

	if host == "" || user == "" {
		h.sendError(conn, "host and user are required")
		return
	}

	if password == "" {
		h.sendError(conn, "password is required")
		return
	}

	// Create session
	s, err := h.hub.CreateSession(
		context.Background(),
		session.SessionTypeSSH,
		host,
		int(port),
		user,
	)
	if err != nil {
		h.sendError(conn, err.Error())
		return
	}

	// TODO: Start SSH session and link to WebSocket
	logger.GetLogger().Info("connect request processed",
		zap.String("sessionID", s.ID),
		zap.String("host", host),
	)

	// Send success response
	h.sendJSON(conn, WebSocketMessage{
		Type:    "connected",
		Payload: json.RawMessage(`{}`),
	})
}

// handleInput processes terminal input.
func (h *WebSocketHandler) handleInput(conn *websocket.Conn, msg *WebSocketMessage) {
	// TODO: Forward input to active session
	logger.GetLogger().Debug("input received",
		zap.String("payload", string(msg.Payload)),
	)
}

// handleResize processes terminal resize events.
func (h *WebSocketHandler) handleResize(conn *websocket.Conn, msg *WebSocketMessage) {
	// TODO: Send resize to active session
	logger.GetLogger().Debug("resize received",
		zap.String("payload", string(msg.Payload)),
	)
}

// handleDisconnect processes disconnect requests.
func (h *WebSocketHandler) handleDisconnect(conn *websocket.Conn, msg *WebSocketMessage) {
	// TODO: Close active session
	logger.GetLogger().Info("disconnect request received")
}

// sendJSON sends a JSON message to the client.
func (h *WebSocketHandler) sendJSON(conn *websocket.Conn, msg WebSocketMessage) error {
	data, err := json.Marshal(msg)
	if err != nil {
		return errors.WebSocketError("marshal", err)
	}

	conn.WriteMessage(websocket.TextMessage, data)
	return nil
}

// sendError sends an error message to the client.
func (h *WebSocketHandler) sendError(conn *websocket.Conn, errMsg string) {
	h.sendJSON(conn, WebSocketMessage{
		Type:    "error",
		Payload: json.RawMessage(`{}`),
	})
}

// WebSocketMessage represents a message sent over WebSocket.
type WebSocketMessage struct {
	Type    string          `json:"type"`
	Payload json.RawMessage `json:"payload,omitempty"`
}
