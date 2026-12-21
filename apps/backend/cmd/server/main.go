package main

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"cli-terminal/backend/internal/config"
	"cli-terminal/backend/internal/handler"
	"cli-terminal/backend/internal/logger"
	"cli-terminal/backend/internal/session"

	"go.uber.org/zap"
)

var (
	version    = "dev"
	commitSHA  = "unknown"
	buildDate  = "unknown"
)

func main() {
	// Initialize logger
	if err := logger.Init("info"); err != nil {
		panic(err)
	}
	defer logger.Sync()

	// Load configuration
	cfg, err := config.Load()
	if err != nil {
		logger.GetLogger().Fatal("failed to load config", zap.Error(err))
	}

	logger.GetSugared().Infow("starting server",
		"version", version,
		"commit", commitSHA,
		"buildDate", buildDate,
		"host", cfg.Server.Host,
		"port", cfg.Server.Port,
		"logLevel", cfg.LogLevel,
	)

	// Create session hub
	hub := session.NewHub()
	defer hub.CloseAll()

	// Create WebSocket handler
	wsHandler := handler.NewWebSocketHandler(hub)

	// Setup routes
	mux := http.NewServeMux()
	mux.HandleFunc("/ws", wsHandler.HandleWebSocket)
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("OK"))
	})

	// Create HTTP server
	server := &http.Server{
		Addr:         fmt.Sprintf("%s:%d", cfg.Server.Host, cfg.Server.Port),
		Handler:      mux,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	// Graceful shutdown
	go func() {
		sigint := make(chan os.Signal, 1)
		signal.Notify(sigint, os.Interrupt, syscall.SIGTERM)
		<-sigint

		logger.GetLogger().Info("shutting down server...")

		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		if err := server.Shutdown(ctx); err != nil {
			logger.GetLogger().Error("server shutdown error", zap.Error(err))
		}
	}()

	// Start server
	logger.GetSugared().Infow("server is running",
		"addr", server.Addr,
	)

	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		logger.GetLogger().Fatal("server failed", zap.Error(err))
	}

	logger.GetSugared().Info("server stopped")
}
