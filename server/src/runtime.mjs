// The Sprite's own runtime API, on a Unix socket. No token: only code running on the Sprite can reach it.
import http from "node:http";

function call(method, path, body) {
  return new Promise((resolve) => {
    const req = http.request(
      { socketPath: "/.sprite/api.sock", path, method, headers: { host: "sprite", "content-type": "application/json" } },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      },
    );
    req.on("error", () => resolve(0));
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

// A task keeps the Sprite awake. It expires by itself in 5 minutes if this process dies,
// so the worker renews it every minute while a job runs.
const HOLD = "mrvideo-job";
export const hold = () => call("PUT", `/v1/tasks/${HOLD}`, { expire: "5m" });
export const release = () => call("DELETE", `/v1/tasks/${HOLD}`);

// A snapshot of the disk, taken before any pull-request code lands on it.
export const checkpoint = () => call("POST", "/v1/checkpoint");
