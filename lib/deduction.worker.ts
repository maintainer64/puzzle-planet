import { deduce, type Evidence } from "./deduction";

self.onmessage = ({ data }: MessageEvent<Evidence>) => self.postMessage(deduce(data));
