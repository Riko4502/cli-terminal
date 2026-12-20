.PHONY: build run test clean docker-build docker-run docker-down

APP_NAME = cli-terminal-backend
APP_DIR = ./cmd/server

build:
	@echo "Building..."
	@cd apps/backend && go build -o $(APP_NAME) $(APP_DIR)

run:
	@echo "Running..."
	@cd apps/backend && go run $(APP_DIR)

test:
	@echo "Running tests..."
	@cd apps/backend && go test ./... -v

clean:
	@echo "Cleaning..."
	@rm -f $(APP_NAME)
	@cd apps/backend && go clean

docker-build:
	@echo "Building Docker image..."
	@docker build -t $(APP_NAME) ./apps/backend

docker-run:
	@echo "Running in Docker..."
	@docker run -p 8080:8080 $(APP_NAME)

docker-down:
	@echo "Stopping Docker container..."
	@docker stop $(APP_NAME) || true
	@docker rm $(APP_NAME) || true
