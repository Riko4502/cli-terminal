package errors

import "fmt"

// AppError represents a application-level error with a code and message.
type AppError struct {
	Code    string
	Message string
	Err     error
}

// Error implements the error interface.
func (e *AppError) Error() string {
	if e.Err != nil {
		return fmt.Sprintf("[%s] %s: %v", e.Code, e.Message, e.Err)
	}
	return fmt.Sprintf("[%s] %s", e.Code, e.Message)
}

// Unwrap returns the underlying error.
func (e *AppError) Unwrap() error {
	return e.Err
}

// ConnectionError represents an error connecting to a remote host.
func ConnectionError(host string, err error) *AppError {
	return &AppError{
		Code:    "E1001",
		Message: fmt.Sprintf("failed to connect to %s", host),
		Err:     err,
	}
}

// AuthError represents an authentication failure.
func AuthError(host string, err error) *AppError {
	return &AppError{
		Code:    "E1002",
		Message: fmt.Sprintf("authentication failed for %s", host),
		Err:     err,
	}
}

// SessionError represents an error within a session.
func SessionError(sessionID string, err error) *AppError {
	return &AppError{
		Code:    "E2001",
		Message: fmt.Sprintf("session error: %s", sessionID),
		Err:     err,
	}
}

// WebSocketError represents a WebSocket-related error.
func WebSocketError(operation string, err error) *AppError {
	return &AppError{
		Code:    "E3001",
		Message: fmt.Sprintf("websocket error during %s", operation),
		Err:     err,
	}
}

// ConfigError represents a configuration error.
func ConfigError(field string, err error) *AppError {
	return &AppError{
		Code:    "E4001",
		Message: fmt.Sprintf("invalid config field: %s", field),
		Err:     err,
	}
}
