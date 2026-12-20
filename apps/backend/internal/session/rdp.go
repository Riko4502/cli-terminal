package session

import (
	"fmt"
	"io"
	"sync"

	"cli-terminal/backend/internal/errors"
	"cli-terminal/backend/internal/logger"

	"go.uber.org/zap"
)

// RDPSession represents an active RDP session.
type RDPSession struct {
	Session *Session
	Proxy   io.ReadWriteCloser
	mu      sync.Mutex
	closed  bool
}

// NewRDPSession creates a new RDP session.
func NewRDPSession(s *Session) (*RDPSession, error) {
	// TODO: Implement actual RDP proxy using websockify or noVNC
	// For now, this is a placeholder
	
	logger.GetLogger().Warn("RDP session not yet implemented",
		zap.String("sessionID", s.ID),
		zap.String("host", s.Host),
		zap.Int("port", s.Port),
	)

	return nil, fmt.Errorf("RDP/VNC sessions are not yet implemented")
}

// Write sends data to the RDP proxy.
func (rs *RDPSession) Write(p []byte) (int, error) {
	rs.mu.Lock()
	defer rs.mu.Unlock()

	if rs.closed {
		return 0, errors.SessionError(rs.Session.ID, io.EOF)
	}

	return rs.Proxy.Write(p)
}

// Read reads data from the RDP proxy.
func (rs *RDPSession) Read(p []byte) (int, error) {
	rs.mu.Lock()
	defer rs.mu.Unlock()

	if rs.closed {
		return 0, io.EOF
	}

	return rs.Proxy.Read(p)
}

// Close gracefully closes the RDP session.
func (rs *RDPSession) Close() error {
	rs.mu.Lock()
	defer rs.mu.Unlock()

	if rs.closed {
		return nil
	}
	rs.closed = true

	logger.GetLogger().Info("RDP session closing",
		zap.String("sessionID", rs.Session.ID),
	)

	if rs.Proxy != nil {
		return rs.Proxy.Close()
	}
	return nil
}
