package config

import (
	"errors"
	"os"
	"strconv"
)

// Config holds all application configuration.
type Config struct {
	Server   ServerConfig
	SSH      SSHConfig
	LogLevel string
}

// ServerConfig holds HTTP/WebSocket server settings.
type ServerConfig struct {
	Host string
	Port int
}

// SSHConfig holds SSH-related settings.
type SSHConfig struct {
	// Default port for SSH connections
	DefaultPort int
	// Maximum connection timeout in seconds
	Timeout int
}

// Load reads configuration from environment variables.
func Load() (*Config, error) {
	c := &Config{
		Server: ServerConfig{
			Host: getEnv("SERVER_HOST", "0.0.0.0"),
			Port: getEnvAsInt("SERVER_PORT", 8080),
		},
		SSH: SSHConfig{
			DefaultPort: getEnvAsInt("SSH_DEFAULT_PORT", 22),
			Timeout:     getEnvAsInt("SSH_TIMEOUT", 30),
		},
		LogLevel: getEnv("LOG_LEVEL", "info"),
	}

	if err := c.validate(); err != nil {
		return nil, err
	}

	return c, nil
}

// validate checks configuration values for correctness.
func (c *Config) validate() error {
	if c.Server.Host == "" {
		return errors.New("SERVER_HOST is required")
	}
	if c.Server.Port < 1 || c.Server.Port > 65535 {
		return errors.New("SERVER_PORT must be between 1 and 65535")
	}
	if c.SSH.DefaultPort < 1 || c.SSH.DefaultPort > 65535 {
		return errors.New("SSH_DEFAULT_PORT must be between 1 and 65535")
	}
	if c.SSH.Timeout < 1 {
		return errors.New("SSH_TIMEOUT must be greater than 0")
	}
	return nil
}

func getEnv(key, defaultVal string) string {
	if val, exists := os.LookupEnv(key); exists {
		return val
	}
	return defaultVal
}

func getEnvAsInt(key string, defaultVal int) int {
	val := getEnv(key, "")
	if val == "" {
		return defaultVal
	}
	n, err := strconv.Atoi(val)
	if err != nil {
		return defaultVal
	}
	return n
}
