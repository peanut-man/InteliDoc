const formatTimestamp = () => new Date().toISOString();

const log = (level, message) => {
  console.log(`[${formatTimestamp()}] [${level}] ${message}`);
};

module.exports = {
  info: (message) => log("INFO", message),
  warn: (message) => log("WARN", message),
  error: (message) => log("ERROR", message),
  http: (message) => log("HTTP", message)
};