// 035/FR-016: the program that makes the public pages ends when no request is open, none came for a
// while, and nothing is being made. The socket starts it again at the next request.
module.exports = function idleExit({
  seconds, busy, end, tickMs = 5000, clock = Date.now,
}) {
  let open = 0;
  let last = clock();
  const timer = setInterval(() => {
    if (open > 0 || busy() || clock() - last < seconds * 1000) return;
    clearInterval(timer);
    end();
  }, tickMs);
  timer.unref();
  return (response) => {
    open += 1;
    response.once('close', () => {
      open -= 1;
      last = clock();
    });
  };
};
