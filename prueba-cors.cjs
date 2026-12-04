const http = require('node:http');
for (const port of [5173, 5174, 5175, 5176]) {
  http
    .createServer((req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end('<h1>Prueba CORS PayFlow</h1>');
    })
    .listen(port, '127.0.0.1');
}
