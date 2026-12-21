package logger

import (
	"go.uber.org/zap"
	"go.uber.org/zap/zapcore"
	"os"
)

var sugar *zap.SugaredLogger
var logger *zap.Logger

// Init initializes the logger with the given log level.
func Init(level string) error {
	var lvl zapcore.Level
	if err := lvl.UnmarshalText([]byte(level)); err != nil {
		lvl = zapcore.InfoLevel
	}

	encoderConfig := zapcore.EncoderConfig{
		TimeKey:       "ts",
		LevelKey:      "level",
		NameKey:       "logger",
		CallerKey:     "caller",
		MessageKey:    "msg",
		StacktraceKey: "stacktrace",
		LineEnding:    zapcore.DefaultLineEnding,
		EncodeLevel:   zapcore.CapitalColorLevelEncoder,
		EncodeTime:    zapcore.ISO8601TimeEncoder,
		EncodeCaller:  zapcore.ShortCallerEncoder,
	}

	core := zapcore.NewCore(
		zapcore.NewConsoleEncoder(encoderConfig),
		zapcore.AddSync(os.Stdout),
		lvl,
	)

	logger = zap.New(core, zap.AddCaller())
	sugar = logger.Sugar()

	return nil
}

// GetLogger returns the standard zap logger.
func GetLogger() *zap.Logger {
	return logger
}

// GetSugared returns the sugared logger for simple calls.
func GetSugared() *zap.SugaredLogger {
	return sugar
}

// Sync flushes any buffered log entries.
func Sync() {
	if logger != nil {
		logger.Sync()
	}
}
