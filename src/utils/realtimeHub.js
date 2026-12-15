const { EventEmitter } = require('node:events');

/**
 * Hub Server-Sent Events (SSE) in-memory untuk mendorong pembaruan real-time
 * ke seluruh client Android/Web segera setelah data di PostgreSQL berubah.
 */
class RealtimeHub extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(200);
  }

  publish(type, meta = {}) {
    const payload = {
      type,
      ts: Date.now(),
      ...meta,
    };
    this.emit('sync', payload);
  }

  subscribe(req, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    res.write(`event: connected\ndata: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);

    const onSync = (payload) => {
      res.write(`event: sync\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    this.on('sync', onSync);
    const heartbeat = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      this.off('sync', onSync);
    });
  }
}

module.exports = RealtimeHub;
