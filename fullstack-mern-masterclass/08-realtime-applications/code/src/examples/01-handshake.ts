// npm run ex src/examples/01-handshake.ts
// The WebSocket protocol by hand, to show that there is no magic. Use a library in real code.
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const server = createServer((_req, res) => res.end('normal HTTP still works'));

server.on('upgrade', (req, socket) => {
  console.log('request: ', req.method, req.url, '| upgrade:', req.headers.upgrade, '| key:', req.headers['sec-websocket-key']);
  // Proves that the server understood the request. It is not a security feature.
  const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);

  // From here on it is no longer HTTP, but small binary frames on the same TCP connection.
  socket.once('data', (frame: Buffer) => {
    const type = frame[0]! & 0x0f;             // 1 = text
    const length = frame[1]! & 0x7f;           // this example only handles lengths below 126
    const mask = frame.subarray(2, 6);         // browsers always mask
    const text = Buffer.from(frame.subarray(6, 6 + length).map((byte, i) => byte ^ mask[i % 4]!)).toString();
    console.log('frame:   ', frame.toString('hex'), '| type:', type, '| length:', length, '| text:', text);
    const answer = Buffer.from(`you said ${text}`);
    socket.write(Buffer.concat([Buffer.from([0x81, answer.length]), answer])); // 2 bytes of overhead
  });
});

server.listen(0, '127.0.0.1');
await once(server, 'listening');
const client = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/chat`); // built into Node.js
client.onopen = () => client.send('hi');
client.onmessage = ({ data }) => { console.log('client:  ', data); server.closeAllConnections(); server.close(); process.exit(); };
