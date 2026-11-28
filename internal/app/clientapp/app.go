package clientapp

import (
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/client"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/config"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/platform/lifecycle"
	platformlogging "github.com/dimbo1324/ttron-ttr20-time-r/internal/platform/logging"
)

func Run(args []string) int {
	cfg, err := config.LoadClient(args)
	if err != nil {
		return lifecycle.ConfigExitCode("client", err)
	}

	logger := platformlogging.New(cfg.LogFile)
	logger.Printf("starting ft12 client (target=%s:%d adapter=%d crc=%s timeout=%dms retries=%d)",
		cfg.Host, cfg.Port, cfg.AdapterAddr, cfg.CRCMode, cfg.TimeoutMs, cfg.Retries)

	cl, err := client.New(*cfg, logger)
	if err != nil {
		logger.Printf("client start failed: %v", err)
		return 1
	}

	ctx, stop := lifecycle.SignalContext()
	defer stop()
	if err := cl.Run(ctx); err != nil {
		logger.Printf("client failed: %v", err)
		return 1
	}
	logger.Println("client stopped")
	return 0
}
