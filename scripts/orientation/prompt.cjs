// scripts/orientation/prompt.cjs — Operator passwords for the orientation scripts are typed at a hidden prompt (or read
// as one line from a pipe), never taken from the command line or the environment.

/** Ask for a secret without echoing it; from a pipe (no terminal), read one line. */
function readHidden(question, input = process.stdin, output = process.stderr) {
  return new Promise((resolve, reject) => {
    if (!input.isTTY) {
      let data = ''
      const onData = chunk => {
        data += chunk
        const end = data.indexOf('\n')
        if (end >= 0) { finish(); resolve(data.slice(0, end).replace(/\r$/, '')) }
      }
      const onEnd = () => { finish(); resolve(data.replace(/\r?\n$/, '')) }
      const finish = () => { input.removeListener('data', onData); input.removeListener('end', onEnd); input.pause() }
      input.setEncoding('utf8'); input.on('data', onData); input.once('end', onEnd); input.resume()
      return
    }
    output.write(question)
    let value = ''
    const done = () => { input.setRawMode(false); input.removeListener('data', onData); input.pause(); output.write('\n') }
    const onData = chunk => {
      for (const character of String(chunk)) {
        if (character === '\r' || character === '\n') { done(); resolve(value); return }
        if (character === '\u0003') { done(); reject(new Error('cancelled')); return }
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1)
        else value += character
      }
    }
    input.setRawMode(true); input.setEncoding('utf8'); input.on('data', onData); input.resume()
  })
}

module.exports = { readHidden }
