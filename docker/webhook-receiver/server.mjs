// Records the webhooks that Gitea sends, so that tests can read the raw request.
//   POST /hooks/<id>       records a delivery. The query sets the answer:
//                            ?status=500,200  fails the first delivery and accepts all later ones
//                            ?delay=3000      holds the answer back
//                            ?location=<url>  adds a Location header, for a redirect
//   GET  /deliveries/<id>  returns what was recorded for this id. Every test uses its own id.
import { createServer } from 'node:http';

/** @type {Map<string, object[]>} */
const deliveries = new Map();

const server = createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url, 'http://receiver');
  const [, kind, id] = pathname.split('/');

  if (request.method === 'GET' && kind === 'health') {
    response.end('ok');
  } else if (request.method === 'GET' && kind === 'deliveries' && id) {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(deliveries.get(id) ?? []));
  } else if (kind === 'hooks' && id) {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const statuses = (searchParams.get('status') ?? '200').split(',').map(Number);
      // Node throws on an invalid status, which would stop the receiver for every other test.
      if (!statuses.every((status) => status >= 200 && status <= 599)) {
        response.writeHead(400).end('invalid status');
        return;
      }
      const recorded = deliveries.get(id) ?? [];
      const status = statuses[recorded.length] ?? statuses.at(-1);
      const location = searchParams.get('location');
      // The body stays a string: the signature covers the exact bytes.
      const body = Buffer.concat(chunks).toString('utf8');
      deliveries.set(id, [...recorded, { method: request.method, headers: request.headers, body }]);
      const answer = () => {
        response.writeHead(status, location ? { Location: location } : {});
        response.end('recorded');
      };
      const timer = setTimeout(answer, Number(searchParams.get('delay') ?? 0));
      // Gitea gave up waiting. The request itself is closed as soon as its body is read.
      response.on('close', () => clearTimeout(timer));
    });
  } else {
    response.statusCode = 404;
    response.end();
  }
});

server.listen(8080);
// Without a handler, PID 1 ignores the signal and Docker waits ten seconds before killing it.
process.on('SIGTERM', () => process.exit(0));
