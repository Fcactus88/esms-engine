import { parentPort } from 'node:worker_threads';
import { play, type Task } from './lab.ts';

parentPort!.on('message', (t: Task) => parentPort!.postMessage(play(t)));
