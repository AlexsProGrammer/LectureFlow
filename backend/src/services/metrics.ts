/**
 * Counters of this instance in the text format of Prometheus. Labels only hold
 * names of events and error codes, never anything a user has sent.
 */
import { statfs } from "node:fs/promises";
import { config } from "../config.js";
import { redisMemory } from "./capacity.js";

/** Upper bounds in seconds. */
const BUCKETS = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5];

const events = new Map<string, number>();
const errors = new Map<string, number>();
const buckets = BUCKETS.map(() => 0);
let durationSum = 0;
let durationCount = 0;
let failedSaves = 0;

const add = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);

export function recordEvent(event: string, seconds: number, errorCode?: string) {
  add(events, event);
  if (errorCode) add(errors, errorCode);
  BUCKETS.forEach((bound, i) => {
    if (seconds <= bound) buckets[i]++;
  });
  durationSum += seconds;
  durationCount++;
}

export const recordError = (code: string) => add(errors, code);
export const recordFailedSave = () => void failedSaves++;

export interface Gauges {
  connections: () => number;
  activeRooms: () => Promise<number>;
  ready: () => Promise<boolean>;
}

export async function renderMetrics(gauges: Gauges): Promise<string> {
  const lines: string[] = [];
  const metric = (name: string, type: string, samples: [string, number][]) => {
    lines.push(`# TYPE ${name} ${type}`, ...samples.map(([labels, value]) => `${name}${labels} ${value}`));
  };
  const labelled = (label: string, map: Map<string, number>): [string, number][] =>
    [...map].map(([key, value]) => [`{${label}="${key}"}`, value]);

  const ready = await gauges.ready();
  metric("lectureflow_ready", "gauge", [["", Number(ready)]]);
  metric("lectureflow_connections", "gauge", [["", gauges.connections()]]);
  metric("lectureflow_socket_events_total", "counter", labelled("event", events));
  metric("lectureflow_errors_total", "counter", labelled("code", errors));
  lines.push(
    "# TYPE lectureflow_event_duration_seconds histogram",
    ...BUCKETS.map((bound, i) => `lectureflow_event_duration_seconds_bucket{le="${bound}"} ${buckets[i]}`),
    `lectureflow_event_duration_seconds_bucket{le="+Inf"} ${durationCount}`,
    `lectureflow_event_duration_seconds_sum ${durationSum}`,
    `lectureflow_event_duration_seconds_count ${durationCount}`,
  );
  metric("lectureflow_failed_saves_total", "counter", [["", failedSaves]]);

  const disk = await statfs(config.UPLOAD_DIR);
  metric("lectureflow_disk_used_ratio", "gauge", [["", 1 - disk.bavail / disk.blocks]]);
  const cpu = process.cpuUsage();
  metric("process_resident_memory_bytes", "gauge", [["", process.memoryUsage.rss()]]);
  metric("process_cpu_seconds_total", "counter", [["", (cpu.user + cpu.system) / 1e6]]);

  if (ready) {
    const { used, max } = await redisMemory();
    metric("lectureflow_redis_memory_used_bytes", "gauge", [["", used]]);
    metric("lectureflow_redis_memory_max_bytes", "gauge", [["", max]]);
    metric("lectureflow_active_rooms", "gauge", [["", await gauges.activeRooms()]]);
  }
  return `${lines.join("\n")}\n`;
}
