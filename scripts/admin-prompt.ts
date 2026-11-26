import { createInterface } from "node:readline";

// Spec 0022. Terminal questions for the admin commands. A password is read without echo.

export function ask(question: string, hidden = false): Promise<string> {
  const stdin = process.stdin;
  if (!hidden || !stdin.isTTY) {
    const rl = createInterface({ input: stdin, output: process.stdout });
    return new Promise((resolve) => rl.question(question, (answer) => (rl.close(), resolve(answer))));
  }
  return new Promise((resolve) => {
    process.stdout.write(question);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n" || char === "\u0004") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u0003") process.exit(1);
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

export async function askPasswordTwice(): Promise<string> {
  const first = await ask("Password (14 to 128 characters): ", true);
  const second = await ask("Type it again: ", true);
  if (first !== second) throw new Error("The two passwords do not match.");
  return first;
}
