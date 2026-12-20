package session

import (
	"io"
	"os"
	"os/exec"
	"sync"

	"cli-terminal/backend/internal/errors"
	"cli-terminal/backend/internal/logger"

	"github.com/creack/pty"
	"go.uber.org/zap"
)

// SSHSession represents an active SSH session with PTY.
type SSHSession struct {
	Session *Session
	Command *exec.Cmd
	PTY     *os.File
	Stdin   io.WriteCloser
	Stdout  io.ReadCloser
	mu      sync.Mutex
	closed  bool
}

// NewSSHSession creates a new SSH session with PTY.
func NewSSHSession(s *Session) (*SSHSession, error) {
	// For now, we create a local PTY session.
	// In production, this would connect to a remote SSH server.
	cmd := exec.Command("bash")
	
	ptmx, err := pty.Start(cmd)
	if err != nil {
		return nil, errors.SessionError(s.ID, err)
	}

	logger.GetLogger().Info("PTY session started",
		zap.String("sessionID", s.ID),
	)

	return &SSHSession{
		Session: s,
		Command: cmd,
		PTY:     ptmx,
		Stdin:   ptmx,
		Stdout:  ptmx,
	}, nil
}

// Write sends data to the PTY stdin.
func (ss *SSHSession) Write(p []byte) (int, error) {
	ss.mu.Lock()
	defer ss.mu.Unlock()

	if ss.closed {
		return 0, errors.SessionError(ss.Session.ID, io.EOF)
	}

	return ss.Stdin.Write(p)
}

// Read reads data from the PTY stdout.
func (ss *SSHSession) Read(p []byte) (int, error) {
	ss.mu.Lock()
	defer ss.mu.Unlock()

	if ss.closed {
		return 0, io.EOF
	}

	return ss.Stdout.Read(p)
}

// Close gracefully closes the SSH session.
func (ss *SSHSession) Close() error {
	ss.mu.Lock()
	defer ss.mu.Unlock()

	if ss.closed {
		return nil
	}
	ss.closed = true

	logger.GetLogger().Info("PTY session closing",
		zap.String("sessionID", ss.Session.ID),
	)

	// Send exit command
	ss.Stdin.Write([]byte("exit\n"))

	// Close PTY
	if err := ss.PTY.Close(); err != nil {
		logger.GetLogger().Error("failed to close PTY",
			zap.String("sessionID", ss.Session.ID),
			zap.Error(err),
		)
		return err
	}

	// Wait for command to finish
	return ss.Command.Wait()
}
