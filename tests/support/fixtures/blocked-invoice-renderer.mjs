// Test-only stand-in for a renderer blocked in synchronous native work.
process.once("message", () => {
  process.send({ status: "started" }, () => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0)
  })
})
