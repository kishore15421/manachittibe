const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const swaggerUi = require('swagger-ui-express');

const env = require('./config/env');
const swaggerDocument = require('../swagger.json');
const { setSocket } = require('./lib/socket');

const authRoutes = require('./routes/auth.routes');
const tenantRoutes = require('./routes/tenant.routes');
const groupRoutes = require('./routes/group.routes');
const memberRoutes = require('./routes/member.routes');
const collectionRoutes = require('./routes/collection.routes');
const auctionRoutes = require('./routes/auction.routes');
const settingsRoutes = require('./routes/settings.routes');

const normalizeOrigins = (origins) => {
  const rawOrigins = origins ? origins.trim() : '';
  if (!rawOrigins || rawOrigins === '*') {
    return '*';
  }
  return rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const corsOrigins = normalizeOrigins(env.CORS_ORIGINS);
const corsOptions = {
  origin: corsOrigins,
};
console.log('CORS origins allowed:', corsOrigins);

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: corsOptions,
});

setSocket(io);

io.use((socket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;
  if (!token) {
    return next(new Error('Unauthorized'));
  }
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    socket.user = {
      id: payload.sub,
      tenantId: payload.tenantId,
      role: payload.role,
    };
    return next();
  } catch (error) {
    return next(new Error('Unauthorized'));
  }
});

io.on('connection', (socket) => {
  socket.on('join_auction', ({ auctionId }) => {
    if (auctionId) {
      socket.join(`auction:${auctionId}`);
    }
  });
});

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(compression());
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/tenants', tenantRoutes);
app.use('/api/v1/groups', groupRoutes);
app.use('/api/v1/members', memberRoutes);
app.use('/api/v1', collectionRoutes);
app.use('/api/v1/collections', collectionRoutes);
app.use('/api/v1', auctionRoutes);
app.use('/api/v1/auctions', auctionRoutes);
app.use('/api/v1/settings', settingsRoutes);

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

const PORT = env.PORT;

server.listen(PORT, () => {
  console.log(`ManaChitti API running on port ${PORT}`);
});
