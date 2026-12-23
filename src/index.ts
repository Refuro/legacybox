import { readEvents } from "./events.ts";

const events = readEvents();
console.log(`Read ${events.length} events from events.json.`);
