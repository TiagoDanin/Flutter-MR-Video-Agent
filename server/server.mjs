// Sprite server: gets a trigger for a pull request, records a demo video of it and comments on it.
//
// The Sprite reads the pull request, uploads the video and posts the comment through Fly
// connectors, so no GitHub credential lives on the VM. Nothing is kept: the code is deleted as
// soon as a job ends, and the video lives on GitHub as an attachment. No dependencies: Node 20+.
//
//   src/    config, store, runtime, github, shell, flutter, prompt, claude, video, pipeline, worker, http
//   status/ the public status page
import { PORT, prepare } from "./src/config.mjs";
import { startHttp } from "./src/http.mjs";
import { recover, startSweeper } from "./src/store.mjs";

prepare();
recover();
startSweeper();
startHttp(PORT);
