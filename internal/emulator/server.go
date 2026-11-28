package emulator

import (
	"context"
	"log"
	"net"

	"github.com/dimbo1324/ttron-ttr20-time-r/internal/config"
)

// Server runs one emulator Service until stopped. Its context exists from
// construction, so a Stop that races ahead of Start is never lost: Start then
// returns at once instead of serving forever.
type Server struct {
	service *Service
	ctx     context.Context
	cancel  context.CancelFunc
}

func NewServer(cfg *config.EmulatorConfig, logger *log.Logger) (*Server, error) {
	service, err := NewService(cfg, logger)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Server{service: service, ctx: ctx, cancel: cancel}, nil
}

// Start serves until Stop is called.
func (s *Server) Start() error {
	return s.service.Run(s.ctx)
}

func (s *Server) Stop() {
	s.cancel()
}

func (s *Server) Service() *Service {
	return s.service
}

func (s *Server) Addr() net.Addr {
	return s.service.Addr()
}
