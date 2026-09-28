export class WebSocketEventBus {
  constructor() {
    this.wss = null;
  }

  attach(wss) {
    this.wss = wss;
  }

  emit(type, data = {}) {
    if (!this.wss) return;
    const message = JSON.stringify({ type, ...data });
    this.wss.clients.forEach((client) => {
      if (client.readyState === 1) client.send(message);
    });
  }
}
