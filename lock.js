/* For the three workers (engine.js, dwg.js and dwgout.js). Each calls D23Lock() once its program files are loaded and before it is given a file:
   from then on it has no way to use the network. The page's Content-Security-Policy covers what this cannot, such as import(). */
globalThis.D23Lock = () => {
  const off = ['fetch', 'fetchLater', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource', 'RTCPeerConnection', 'importScripts', 'Worker', 'SharedWorker'];
  for (const n of off) for (let o = globalThis; o; o = Object.getPrototypeOf(o)) if (o === globalThis || Object.hasOwn(o, n)) Object.defineProperty(o, n, { value: undefined, writable: false, configurable: false });
};
