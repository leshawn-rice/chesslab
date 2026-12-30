// Gives a process started by plain Node the parentPort that Electron gives its utility processes.
process.parentPort = {
  postMessage: (m) => process.send(m),
  on: (_event, heard) => process.on('message', (data) => heard({ data }))
}
