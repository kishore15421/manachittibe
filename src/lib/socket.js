let io;

function setSocket(serverInstance) {
  io = serverInstance;
}

function getSocket() {
  if (!io) {
    throw new Error('Socket.io instance not initialized');
  }
  return io;
}

module.exports = {
  setSocket,
  getSocket,
};
